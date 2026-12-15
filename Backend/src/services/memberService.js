import { sequelize, Member, User, NextOfKin, MemberDocument, SavingsAccount, Loan, Role, Organization, Branch } from '../models/index.js';
import { memberRepository, savingsAccountRepository } from '../repositories/index.js';
import { NotFoundError, ConflictError, AppError } from '../utils/errors.js';
import { generateMemberNumber, generateAccountNumber, getPagination, getOrderClause } from '../utils/helpers.js';
import { SAVINGS_ACCOUNT_TYPES, MEMBER_STATUSES, ROLES } from '../constants/index.js';
import { getDbSchema } from '../utils/schemaHelper.js';
import { generateSecureTempPassword } from '../utils/security.js';
import memberSnakeService from './memberSnakeService.js';
import emailService from './emailService.js';
import logger from '../utils/logger.js';

class MemberService {
  async selfRegister(data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.selfRegister(data);
    const { firstName, lastName, email, phone, nationalId, dateOfBirth, address, password } = data;

    // Check if email already exists
    const existingUser = await User.findOne({ where: { email: email.toLowerCase() } });
    if (existingUser) {
      throw new ConflictError('A user with this email already exists.');
    }

    // For self-registration, we need to assign them to the first active organization
    // In a real-world scenario, you might want to have a way to select the organization
    const organization = await Organization.findOne({ where: { status: 'active' } });
    if (!organization) {
      throw new AppError('No active SACCO found. Please contact support.', 400);
    }

    // Get the main branch or first active branch
    const branch = await Branch.findOne({ 
      where: { organizationId: organization.id, status: 'active' },
      order: [['isHeadquarters', 'DESC']]
    });
    if (!branch) {
      throw new AppError('No active branch found. Please contact support.', 400);
    }

    const t = await sequelize.transaction();
    try {
      // Check for duplicate phone/nationalId in this organization
      const phoneExists = await Member.findOne({ 
        where: { phone, organizationId: organization.id } 
      });
      if (phoneExists) {
        throw new ConflictError('A member with this phone number already exists.');
      }

      const idExists = await Member.findOne({ 
        where: { nationalId, organizationId: organization.id } 
      });
      if (idExists) {
        throw new ConflictError('A member with this national ID already exists.');
      }

      // Generate unique member number
      let sequence = await memberRepository.getNextSequence(organization.id);
      let memberNumber = generateMemberNumber(sequence);
      for (let attempt = 0; attempt < 50; attempt += 1) {
        const taken = await Member.findOne({
          where: { organizationId: organization.id, memberNumber },
          paranoid: false,
          transaction: t,
        });
        if (!taken) break;
        sequence += 1;
        memberNumber = generateMemberNumber(sequence);
      }

      // 1. Create active member record ready for portal sign-in
      const member = await Member.create({
        organizationId: organization.id,
        branchId: branch.id,
        firstName,
        lastName,
        email: email.toLowerCase(),
        phone,
        nationalId,
        dateOfBirth,
        address,
        memberNumber,
        status: MEMBER_STATUSES.ACTIVE,
        joiningDate: new Date(),
        activatedAt: new Date(),
      }, { transaction: t });

      // 2. Find or create Member role
      const [memberRole] = await Role.findOrCreate({
        where: { slug: ROLES.MEMBER, organizationId: organization.id },
        defaults: { 
          name: 'Member', 
          slug: ROLES.MEMBER, 
          description: 'Member self-service portal',
          isSystem: true 
        },
        transaction: t
      });

      // 3. Create active user account linked to member
      await User.create({
        organizationId: organization.id,
        branchId: branch.id,
        roleId: memberRole.id,
        memberId: member.id,
        firstName,
        lastName,
        email: email.toLowerCase(),
        phone,
        password,
        role: ROLES.MEMBER,
        status: 'active',
        isEmailVerified: true,
        mustChangePassword: false,
      }, { transaction: t });

      // 4. Provision initial ordinary savings & share capital accounts
      await SavingsAccount.create({
        organizationId: organization.id,
        branchId: branch.id,
        memberId: member.id,
        accountNumber: generateAccountNumber('SAV'),
        accountType: SAVINGS_ACCOUNT_TYPES.ORDINARY,
        interestRate: 6.0,
        minimumBalance: 0,
        status: 'active',
      }, { transaction: t });

      await SavingsAccount.create({
        organizationId: organization.id,
        branchId: branch.id,
        memberId: member.id,
        accountNumber: generateAccountNumber('SHR'),
        accountType: SAVINGS_ACCOUNT_TYPES.SHARE_CAPITAL,
        interestRate: 0,
        minimumBalance: 500,
        status: 'active',
      }, { transaction: t });

      await t.commit();

      // Send welcome email (non-blocking)
      try {
        await emailService.sendWelcomeEmail(member);
      } catch (error) {
        logger.error('Application email failed:', error);
      }

      logger.info(`New member self-registration: ${memberNumber} - ${email}`);

      return {
        id: member.id,
        memberNumber,
        firstName,
        lastName,
        email: email.toLowerCase(),
        role: ROLES.MEMBER,
        status: 'active',
        message: 'Membership application approved and account activated',
      };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async register(organizationId, branchId, data, createdBy) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.register(organizationId, branchId, data, createdBy);
    const t = await sequelize.transaction();
    try {
      // Uniqueness checks
      const phoneExists = await memberRepository.findByPhone(data.phone, organizationId);
      if (phoneExists) throw new ConflictError('A member with this phone number already exists.');

      const idExists = await memberRepository.findByNationalId(data.nationalId, organizationId);
      if (idExists) throw new ConflictError('A member with this national ID already exists.');

      // Check if email is already used by another user
      if (data.email) {
        const emailExists = await User.findOne({ 
          where: { 
            email: data.email.toLowerCase(), 
            organizationId 
          } 
        });
        if (emailExists) throw new ConflictError('A user with this email already exists.');
      }

      // Generate member number
      const sequence = await memberRepository.getNextSequence(organizationId);
      const memberNumber = generateMemberNumber(sequence);

      // 1. Create member
      const member = await Member.create({
        ...data,
        organizationId,
        branchId,
        memberNumber,
        status: MEMBER_STATUSES.PENDING,
        joiningDate: data.joiningDate || new Date(),
      }, { transaction: t });

      // 2. Create user account for login if email is provided
      let tempPassword = null;
      if (data.email) {
        // Find Member role
        const [memberRole] = await Role.findOrCreate({
          where: { slug: ROLES.MEMBER, organizationId },
          defaults: { 
            name: 'Member', 
            slug: ROLES.MEMBER, 
            description: 'Member self-service portal',
            isSystem: true 
          },
          transaction: t
        });

        // Generate cryptographically strong temporary password
        tempPassword = generateSecureTempPassword(12);

        // Create user account (inactive until member is activated)
        await User.create({
          organizationId,
          branchId,
          roleId: memberRole.id,
          memberId: member.id,
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email.toLowerCase(),
          phone: data.phone,
          password: tempPassword,
          role: ROLES.MEMBER,
          status: 'inactive',
          isEmailVerified: false,
          mustChangePassword: true,
        }, { transaction: t });
      }

      // 3. Auto-create ordinary savings account
      await SavingsAccount.create({
        organizationId,
        branchId,
        memberId: member.id,
        accountNumber: generateAccountNumber('SAV'),
        accountType: SAVINGS_ACCOUNT_TYPES.ORDINARY,
        interestRate: 6.0,
        minimumBalance: 0,
        status: 'active',
      }, { transaction: t });

      // 4. Auto-create share capital account
      await SavingsAccount.create({
        organizationId,
        branchId,
        memberId: member.id,
        accountNumber: generateAccountNumber('SHR'),
        accountType: SAVINGS_ACCOUNT_TYPES.SHARE_CAPITAL,
        interestRate: 0,
        minimumBalance: 500,
        status: 'active',
      }, { transaction: t });

      await t.commit();

      // 5. Send welcome emails (don't wait for them)
      if (member.email && tempPassword) {
        // Get organization name
        const organization = await Organization.findByPk(organizationId);
        const orgName = organization?.name || process.env.APP_NAME;

        // Send registration confirmation email (Email #1)
        logger.info(`Attempting to send registration email to ${member.email}`);
        emailService.sendMemberRegistrationEmail({
          firstName: member.firstName,
          lastName: member.lastName,
          email: member.email,
          memberNumber: member.memberNumber,
        }, orgName).then(() => {
          logger.info(`Registration email sent successfully to ${member.email}`);
        }).catch((e) => {
          logger.error(`Registration email failed for ${member.email}:`, e.message);
        });

        // Send login credentials email 2 seconds later (Email #2)
        setTimeout(() => {
          logger.info(`Attempting to send login credentials to ${member.email}`);
          emailService.sendMemberLoginCredentials({
            firstName: member.firstName,
            lastName: member.lastName,
            email: member.email,
            memberNumber: member.memberNumber,
          }, data.email.toLowerCase(), tempPassword, orgName).then(() => {
            logger.info(`Login credentials sent successfully to ${member.email}`);
          }).catch((e) => {
            logger.error(`Login credentials email failed for ${member.email}:`, e.message);
          });
        }, 2000);

        // Send admin notification email (Email #3)
        setTimeout(() => {
          logger.info(`Attempting to send admin notification about ${member.memberNumber}`);
          // Send to SMTP_USER (admin email)
          emailService.sendAdminNotificationEmail(
            process.env.SMTP_USER,
            {
              id: member.id,
              firstName: member.firstName,
              lastName: member.lastName,
              email: member.email,
              phone: member.phone,
              memberNumber: member.memberNumber,
            },
            orgName
          ).then(() => {
            logger.info(`Admin notification sent successfully`);
          }).catch((e) => {
            logger.error(`Admin notification email failed:`, e.message);
          });
        }, 4000);
      } else {
        logger.warn(`Member ${member.memberNumber} registered but no email/password to send: email=${member.email}, hasPassword=${!!tempPassword}`);
      }

      logger.info(`New member registered: ${memberNumber} in org ${organizationId}`);
      return this.getById(member.id, organizationId);
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async list(organizationId, query = {}) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.list(organizationId, query);
    const { page, limit, offset } = getPagination(query);
    const { rows: members, count: total } = await memberRepository.findByOrganizationPaginated(
      organizationId, { limit, offset, search: query.search, status: query.status, branchId: query.branchId }
    );
    return { members, total, page, limit };
  }

  async getById(id, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.getById(id, organizationId);
    const member = await memberRepository.findWithDetails(id);
    if (!member || member.organizationId !== organizationId) throw new NotFoundError('Member not found.');
    return member;
  }

  async updatePermittedProfile(id, organizationId, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.updatePermittedProfile(id, organizationId, data);
    const allowed = {};
    for (const k of ['phone', 'address', 'city', 'county', 'occupation']) {
      if (data[k] !== undefined) allowed[k] = data[k];
    }
    return this.update(id, organizationId, allowed);
  }

  async update(id, organizationId, data, updatedBy) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.update(id, organizationId, data, updatedBy);
    const member = await memberRepository.findOne({ where: { id, organizationId } });
    if (!member) throw new NotFoundError('Member not found.');

    // Strict allowlist to prevent mass assignment of status, balance, or tenant ownership
    const allowedFields = [
      'firstName', 'lastName', 'otherNames', 'email', 'phone', 'alternativePhone',
      'occupation', 'employer', 'monthlyIncome', 'address', 'county', 'subCounty',
      'town', 'postalAddress', 'notes',
    ];
    const filteredData = {};
    for (const field of allowedFields) {
      if (data[field] !== undefined) filteredData[field] = data[field];
    }

    // Prevent changing to a phone that belongs to another member
    if (filteredData.phone && filteredData.phone !== member.phone) {
      const exists = await memberRepository.findByPhone(filteredData.phone, organizationId);
      if (exists && exists.id !== id) throw new ConflictError('Phone number already used by another member.');
    }

    await member.update(filteredData);
    return this.getById(id, organizationId);
  }

  async activate(id, organizationId, activatedBy) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.activate(id, organizationId, activatedBy);
    const t = await sequelize.transaction();
    try {
      const member = await memberRepository.findOne({ where: { id, organizationId } });
      if (!member) throw new NotFoundError('Member not found.');
      if (member.status === MEMBER_STATUSES.ACTIVE) throw new AppError('Member is already active.', 400);

      // 1. Activate member
      await member.update({
        status: MEMBER_STATUSES.ACTIVE,
        activatedAt: new Date(),
        activatedBy,
      }, { transaction: t });

      // 2. Find and activate the user account
      const userAccount = await User.findOne({ 
        where: { memberId: id, organizationId } 
      });

      if (userAccount) {
        await userAccount.update({ status: 'active' }, { transaction: t });
        
        // 3. Create savings accounts if they don't exist
        const existingAccounts = await SavingsAccount.count({ 
          where: { memberId: id, organizationId } 
        });

        if (existingAccounts === 0) {
          // Auto-create ordinary savings account
          await SavingsAccount.create({
            organizationId,
            branchId: member.branchId,
            memberId: member.id,
            accountNumber: generateAccountNumber('SAV'),
            accountType: SAVINGS_ACCOUNT_TYPES.ORDINARY,
            interestRate: 6.0,
            minimumBalance: 0,
            status: 'active',
          }, { transaction: t });

          // Auto-create share capital account
          await SavingsAccount.create({
            organizationId,
            branchId: member.branchId,
            memberId: member.id,
            accountNumber: generateAccountNumber('SHR'),
            accountType: SAVINGS_ACCOUNT_TYPES.SHARE_CAPITAL,
            interestRate: 0,
            minimumBalance: 500,
            status: 'active',
          }, { transaction: t });
        }

        await t.commit();

        // 4. Send activation email with login credentials
        if (member.email) {
          try {
            // Get the user to check if temporary password exists
            const emailData = {
              firstName: member.firstName,
              lastName: member.lastName,
              email: member.email,
              memberNumber: member.memberNumber,
              loginEmail: userAccount.email,
              // Note: For security, consider sending a password reset link instead
              portalUrl: process.env.FRONTEND_URL || 'http://localhost:5174',
            };
            await emailService.sendMemberActivationEmail(emailData);
            logger.info(`Activation email sent to member: ${member.email}`);
          } catch (emailError) {
            logger.error(`Failed to send activation email to ${member.email}:`, emailError.message);
          }
        }
      } else {
        await t.commit();
        logger.warn(`No user account found for member ${id}`);
      }

      return member;
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async suspend(id, organizationId, suspendedBy, reason) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.suspend(id, organizationId, suspendedBy, reason);
    const member = await memberRepository.findOne({ where: { id, organizationId } });
    if (!member) throw new NotFoundError('Member not found.');

    // Cannot suspend a member with active loans
    const activeLoans = await Loan.count({ where: { memberId: id, status: 'disbursed', organizationId } });
    if (activeLoans > 0) throw new AppError('Cannot suspend member with active loans.', 400);

    await member.update({
      status: MEMBER_STATUSES.SUSPENDED,
      suspendedAt: new Date(),
      suspendedBy,
      suspensionReason: reason,
    });
    return member;
  }

  async addNextOfKin(memberId, organizationId, data, addedBy) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.addNextOfKin(memberId, organizationId, data, addedBy);
    const member = await memberRepository.findOne({ where: { id: memberId, organizationId } });
    if (!member) throw new NotFoundError('Member not found.');

    // Only one primary next of kin allowed
    if (data.isPrimary) {
      await NextOfKin.update({ isPrimary: false }, { where: { memberId, organizationId } });
    }

    return NextOfKin.create({ ...data, memberId, organizationId });
  }

  async uploadDocument(memberId, organizationId, fileInfo, uploadedBy) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.uploadDocument(memberId, organizationId, fileInfo, uploadedBy);
    const member = await memberRepository.findOne({ where: { id: memberId, organizationId } });
    if (!member) throw new NotFoundError('Member not found.');

    return MemberDocument.create({
      memberId,
      organizationId,
      type: fileInfo.type,
      fileName: fileInfo.filename,
      filePath: fileInfo.path,
      mimeType: fileInfo.mimetype,
      fileSize: fileInfo.size,
      uploadedBy,
    });
  }

  async getStatement(memberId, organizationId, query = {}) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.getStatement(memberId, organizationId, query);
    const { startDate, endDate } = query;
    const member = await this.getById(memberId, organizationId);
    const accounts = await savingsAccountRepository.findByMember(memberId, organizationId);

    const { SavingsTransaction } = await import('../models/index.js');
    const { Op } = await import('sequelize');

    const accountIds = accounts.map((a) => a.id);
    const where = { savingsAccountId: { [Op.in]: accountIds } };
    if (startDate) where.createdAt = { [Op.gte]: new Date(startDate) };
    if (endDate) where.createdAt = { ...(where.createdAt || {}), [Op.lte]: new Date(endDate) };

    const transactions = await SavingsTransaction.findAll({
      where,
      order: [['createdAt', 'ASC']],
      include: [{ model: SavingsAccount, as: 'account', attributes: ['accountNumber', 'accountType'] }],
    });

    return { member, accounts, transactions };
  }

  async getStats(organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.getStats(organizationId);
    return memberRepository.getStats(organizationId);
  }

  async search(organizationId, query) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.search(organizationId, query);
    if (!query || query.trim().length === 0) {
      return [];
    }

    const { Op } = await import('sequelize');
    const searchTerm = query.trim();

    // Search across multiple fields
    const members = await Member.findAll({
      where: {
        organizationId,
        [Op.or]: [
          { memberNumber: { [Op.like]: `%${searchTerm}%` } },
          { nationalId: { [Op.like]: `%${searchTerm}%` } },
          { phone: { [Op.like]: `%${searchTerm}%` } },
          { firstName: { [Op.like]: `%${searchTerm}%` } },
          { lastName: { [Op.like]: `%${searchTerm}%` } },
          { email: { [Op.like]: `%${searchTerm}%` } },
          sequelize.where(
            sequelize.fn('CONCAT', sequelize.col('firstName'), ' ', sequelize.col('lastName')),
            { [Op.like]: `%${searchTerm}%` }
          ),
        ],
      },
      include: [
        {
          model: Branch,
          as: 'branch',
          attributes: ['id', 'name'],
        },
      ],
      attributes: [
        'id',
        'memberNumber',
        'firstName',
        'lastName',
        'email',
        'phone',
        'nationalId',
        'status',
        'profilePicture',
      ],
      limit: 20,
      order: [
        ['status', 'DESC'], // Active members first
        ['firstName', 'ASC'],
      ],
    });

    // Also search in savings accounts by account number
    const accountMatches = await SavingsAccount.findAll({
      where: {
        organizationId,
        accountNumber: { [Op.like]: `%${searchTerm}%` },
      },
      include: [
        {
          model: Member,
          as: 'member',
          attributes: [
            'id',
            'memberNumber',
            'firstName',
            'lastName',
            'email',
            'phone',
            'nationalId',
            'status',
            'profilePicture',
          ],
          include: [
            {
              model: Branch,
              as: 'branch',
              attributes: ['id', 'name'],
            },
          ],
        },
      ],
      limit: 10,
    });

    // Combine results and remove duplicates
    const memberMap = new Map();
    
    members.forEach((m) => {
      memberMap.set(m.id, {
        id: m.id,
        memberNumber: m.memberNumber,
        firstName: m.firstName,
        lastName: m.lastName,
        fullName: `${m.firstName} ${m.lastName}`,
        email: m.email,
        phone: m.phone,
        nationalId: m.nationalId,
        status: m.status,
        profilePicture: m.profilePicture,
        branch: m.branch,
      });
    });

    accountMatches.forEach((a) => {
      if (a.member && !memberMap.has(a.member.id)) {
        memberMap.set(a.member.id, {
          id: a.member.id,
          memberNumber: a.member.memberNumber,
          firstName: a.member.firstName,
          lastName: a.member.lastName,
          fullName: `${a.member.firstName} ${a.member.lastName}`,
          email: a.member.email,
          phone: a.member.phone,
          nationalId: a.member.nationalId,
          status: a.member.status,
          profilePicture: a.member.profilePicture,
          branch: a.member.branch,
          matchedAccount: a.accountNumber,
        });
      }
    });

    return Array.from(memberMap.values());
  }

  async getFullProfile(memberId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return memberSnakeService.getFullProfile(memberId, organizationId);
    const { SavingsTransaction } = await import('../models/index.js');
    const { Op } = await import('sequelize');

    // Get member with all details
    const member = await Member.findOne({
      where: { id: memberId, organizationId },
      include: [
        {
          model: Branch,
          as: 'branch',
          attributes: ['id', 'name', 'code'],
        },
        {
          model: NextOfKin,
          as: 'nextOfKin',
        },
      ],
    });

    if (!member) {
      throw new NotFoundError('Member not found.');
    }

    // Get all savings accounts with balances
    const accounts = await SavingsAccount.findAll({
      where: { memberId, organizationId },
      attributes: [
        'id',
        'accountNumber',
        'accountType',
        'balance',
        'status',
        'interestRate',
        'minimumBalance',
      ],
      order: [['accountType', 'ASC']],
    });

    // Calculate total savings and share capital
    const ordinaryAccount = accounts.find((a) => a.accountType === SAVINGS_ACCOUNT_TYPES.ORDINARY);
    const shareCapitalAccount = accounts.find((a) => a.accountType === SAVINGS_ACCOUNT_TYPES.SHARE_CAPITAL);
    
    const savingsBalance = ordinaryAccount ? parseFloat(ordinaryAccount.balance) : 0;
    const shareCapital = shareCapitalAccount ? parseFloat(shareCapitalAccount.balance) : 0;

    // Get loans with arrears
    const loans = await Loan.findAll({
      where: { memberId, organizationId },
      attributes: [
        'id',
        'loanNumber',
        'loanType',
        'principalAmount',
        'outstandingBalance',
        'status',
        'disbursementDate',
        'maturityDate',
        'interestRate',
      ],
      order: [['createdAt', 'DESC']],
    });

    // Calculate active loans and arrears
    const activeLoans = loans.filter((l) => l.status === 'disbursed');
    const totalLoanBalance = activeLoans.reduce(
      (sum, l) => sum + parseFloat(l.outstandingBalance),
      0
    );

    // Calculate arrears (simplified - loans past maturity date)
    const now = new Date();
    const loanArrears = activeLoans
      .filter((l) => l.maturityDate && new Date(l.maturityDate) < now)
      .reduce((sum, l) => sum + parseFloat(l.outstandingBalance), 0);

    // Get recent transactions (last 10)
    const accountIds = accounts.map((a) => a.id);
    const recentTransactions = await SavingsTransaction.findAll({
      where: {
        savingsAccountId: { [Op.in]: accountIds },
      },
      include: [
        {
          model: SavingsAccount,
          as: 'account',
          attributes: ['accountNumber', 'accountType'],
        },
      ],
      order: [['createdAt', 'DESC']],
      limit: 10,
    });

    return {
      member: {
        id: member.id,
        memberNumber: member.memberNumber,
        firstName: member.firstName,
        lastName: member.lastName,
        fullName: `${member.firstName} ${member.lastName}`,
        email: member.email,
        phone: member.phone,
        nationalId: member.nationalId,
        dateOfBirth: member.dateOfBirth,
        gender: member.gender,
        maritalStatus: member.maritalStatus,
        occupation: member.occupation,
        employer: member.employer,
        address: member.address,
        city: member.city,
        county: member.county,
        status: member.status,
        profilePicture: member.profilePicture,
        joiningDate: member.joiningDate,
        branch: member.branch,
        nextOfKin: member.nextOfKin,
      },
      accounts,
      summary: {
        savingsBalance,
        shareCapital,
        totalSavings: savingsBalance + shareCapital,
        activeLoanCount: activeLoans.length,
        totalLoanBalance,
        loanArrears,
      },
      loans: loans.map((l) => ({
        id: l.id,
        loanNumber: l.loanNumber,
        loanType: l.loanType,
        principalAmount: parseFloat(l.principalAmount),
        outstandingBalance: parseFloat(l.outstandingBalance),
        status: l.status,
        disbursementDate: l.disbursementDate,
        maturityDate: l.maturityDate,
        interestRate: l.interestRate,
        isOverdue: l.maturityDate && new Date(l.maturityDate) < now,
      })),
      recentTransactions: recentTransactions.map((t) => ({
        id: t.id,
        reference: t.reference,
        type: t.type,
        amount: parseFloat(t.amount),
        balance: parseFloat(t.balance),
        status: t.status,
        paymentMethod: t.paymentMethod,
        description: t.description,
        createdAt: t.createdAt,
        account: t.account,
      })),
    };
  }
}

export default new MemberService();
