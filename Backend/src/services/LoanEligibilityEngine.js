import { sequelize, Member, SavingsAccount, Loan } from '../models/index.js';
import { getDbSchema, safeQuery } from '../utils/schemaHelper.js';
import { NotFoundError } from '../utils/errors.js';

export class LoanEligibilityEngine {
  /**
   * Evaluate a member's loan eligibility based on core SACCO metrics
   * Works cleanly against both snake_case sacco_db and Sequelize models.
   */
  static async evaluateEligibility({ memberId, organizationId, requestedAmount = 0, loanProductId, monthlyIncome = 0 }) {
    if (!memberId) {
      throw new NotFoundError('Member ID is required.');
    }

    const schema = await getDbSchema();
    let memberData = null;
    let savingsAccounts = [];
    let loans = [];
    let shareCapital = 0;
    let productMultiplier = 3;
    let productInfo = null;

    if (schema.isSnakeCase) {
      const [mRow] = await safeQuery(
        `SELECT m.id, m.member_number, m.first_name, m.last_name, m.status, m.joined_date, m.created_at,
                me.employer_name, me.job_title, me.gross_monthly_income
         FROM members m
         LEFT JOIN member_employment me ON me.member_id = m.id
         WHERE m.id = ? ${organizationId ? 'AND m.organization_id = ?' : ''}
         LIMIT 1`,
        organizationId ? [memberId, organizationId] : [memberId]
      );
      if (!mRow) throw new NotFoundError('Member not found');

      memberData = {
        id: mRow.id,
        name: `${mRow.first_name || ''} ${mRow.last_name || ''}`.trim(),
        memberNumber: mRow.member_number,
        status: String(mRow.status || 'ACTIVE').toUpperCase(),
        joinDate: mRow.joined_date || mRow.created_at,
        employer: mRow.employer_name || null,
        employmentStatus: mRow.employer_name ? 'EMPLOYED' : 'SELF_EMPLOYED',
        monthlyIncome: parseFloat(mRow.gross_monthly_income || 0),
      };

      savingsAccounts = await safeQuery(
        `SELECT id, balance, locked_balance, status FROM savings_accounts WHERE member_id = ? AND UPPER(status) = 'ACTIVE'`,
        [memberId]
      );

      loans = await safeQuery(
        `SELECT id, principal_amount, balance_amount, status FROM loans WHERE member_id = ?`,
        [memberId]
      );

      const [shareRow] = await safeQuery(
        `SELECT COALESCE(SUM(total_amount), 0) AS total_shares FROM share_accounts WHERE member_id = ? AND UPPER(status) = 'ACTIVE'`,
        [memberId]
      );
      shareCapital = parseFloat(shareRow?.total_shares || 0);

      if (loanProductId) {
        const [prodRow] = await safeQuery(
          `SELECT id, name, code, interest_rate, min_amount, max_amount, max_multiplier_of_savings
           FROM loan_products
           WHERE id = ? ${organizationId ? 'AND organization_id = ?' : ''}
           LIMIT 1`,
          organizationId ? [loanProductId, organizationId] : [loanProductId]
        );
        if (prodRow) {
          productInfo = prodRow;
          if (prodRow.max_multiplier_of_savings !== null && prodRow.max_multiplier_of_savings !== undefined) {
            productMultiplier = parseFloat(prodRow.max_multiplier_of_savings);
          }
        }
      }
    } else {
      const member = await Member.findByPk(memberId, {
        include: [
          { model: SavingsAccount, as: 'savingsAccounts' },
          { model: Loan, as: 'loans' },
        ],
      });
      if (!member) throw new NotFoundError('Member not found');

      memberData = {
        id: member.id,
        name: `${member.firstName} ${member.lastName}`,
        memberNumber: member.memberNumber,
        status: String(member.status || 'ACTIVE').toUpperCase(),
        joinDate: member.joinedDate || member.createdAt,
        employer: member.employer || null,
        employmentStatus: member.employmentStatus,
        monthlyIncome: parseFloat(member.monthlyIncome || 0),
      };
      savingsAccounts = member.savingsAccounts || [];
      loans = member.loans || [];
      shareCapital = parseFloat(member.shareCapital || member.shares || 0);
    }

    const reasons = [];
    let score = 100;

    if (memberData.status !== 'ACTIVE') {
      reasons.push({
        pass: false,
        text: `Member account status is ${memberData.status} (must be ACTIVE to apply for a loan)`,
      });
      score -= 40;
    }

    // 1. Membership Duration check
    const joinDate = new Date(memberData.joinDate || Date.now());
    const membershipMonths = Math.max(
      0,
      Math.floor((Date.now() - joinDate.getTime()) / (1000 * 60 * 60 * 24 * 30.44))
    );

    if (membershipMonths >= 24) {
      reasons.push({ pass: true, text: `Membership exceeds 24 months (${membershipMonths} months)` });
    } else if (membershipMonths >= 6) {
      reasons.push({ pass: true, text: `Membership meets minimum 6-month policy requirement (${membershipMonths} months)` });
      score -= 10;
    } else {
      reasons.push({ pass: false, text: `Membership duration of ${membershipMonths} months is below 6-month minimum threshold` });
      score -= 25;
    }

    // 2. Savings & Multiplier check
    const totalSavings = savingsAccounts.reduce((sum, acc) => sum + parseFloat(acc.balance || 0), 0);
    const hasMultiplierCap = productMultiplier > 0;
    const maxMultiplierAmount = hasMultiplierCap
      ? totalSavings * productMultiplier
      : parseFloat(productInfo?.max_amount || 1500000);

    if (!hasMultiplierCap) {
      reasons.push({
        pass: true,
        text: `${productInfo?.name || 'Loan product'} has open-access eligibility (active savings: KES ${totalSavings.toLocaleString()})`,
      });
    } else if (totalSavings <= 0) {
      reasons.push({ pass: false, text: 'Member has KES 0 active savings balance' });
      score -= 35;
    } else {
      reasons.push({
        pass: true,
        text: `Active savings KES ${totalSavings.toLocaleString()} (${productMultiplier}x multiplier limit: KES ${maxMultiplierAmount.toLocaleString()})`,
      });
    }

    // 3. Share Capital check
    if (shareCapital >= 10000) {
      reasons.push({ pass: true, text: `Share capital meets SACCO statutory minimum (KES ${shareCapital.toLocaleString()})` });
    } else {
      reasons.push({ pass: false, text: `Share capital KES ${shareCapital.toLocaleString()} is below KES 10,000 minimum threshold` });
      score -= 15;
    }

    // 4. Default History & Existing Exposure
    const defaultedLoans = loans.filter((l) => ['DEFAULTED', 'WRITTEN_OFF', 'defaulted'].includes(l.status));
    const activeLoans = loans.filter((l) => ['DISBURSED', 'ACTIVE', 'disbursed', 'RESTRUCTURED'].includes(l.status));
    const existingLoanBalance = activeLoans.reduce(
      (sum, l) => sum + parseFloat(l.balance_amount ?? l.principalBalance ?? l.balance ?? 0),
      0
    );

    if (defaultedLoans.length === 0) {
      reasons.push({ pass: true, text: 'Clean repayment history with zero loan defaults' });
    } else {
      reasons.push({ pass: false, text: `Found ${defaultedLoans.length} previous loan default(s)` });
      score -= 45;
    }

    // 5. Debt-to-Income (DTI) ratio check
    const incomeInput = monthlyIncome !== undefined && monthlyIncome !== null ? monthlyIncome : memberData.monthlyIncome;
    const declaredIncome = Number.isFinite(parseFloat(incomeInput)) ? parseFloat(incomeInput) : 0;
    const rawRequested = parseFloat(requestedAmount || 0);
    const amtRequested = Number.isFinite(rawRequested) ? Math.max(0, rawRequested) : 0;
    const annualRatePct = parseFloat(productInfo?.interest_rate || 12);
    const estimatedNewRepayment = (amtRequested * (1 + annualRatePct / 100)) / 12;
    const totalMonthlyDebt = estimatedNewRepayment + existingLoanBalance * 0.08;
    const dtiRatio = declaredIncome > 0 ? (totalMonthlyDebt / declaredIncome) * 100 : 0;

    if (declaredIncome <= 0) {
      reasons.push({ pass: false, text: 'Monthly income is not documented — enter declared income for affordability check' });
      score -= 15;
    } else if (dtiRatio <= 50) {
      reasons.push({ pass: true, text: `Debt-to-Income ratio (${dtiRatio.toFixed(1)}%) is within 50% policy ceiling` });
    } else {
      reasons.push({ pass: false, text: `Debt-to-Income ratio (${dtiRatio.toFixed(1)}%) exceeds maximum allowed 50% ceiling` });
      score -= 25;
    }

    // 6. Employer / Income source verification
    if (memberData.employer) {
      reasons.push({ pass: true, text: `Employer check-off verified (${memberData.employer})` });
    } else {
      reasons.push({ pass: true, text: 'Individual / business member profile (requires guarantor or collateral coverage)' });
    }

    let calculatedEligibleAmount = Math.max(0, maxMultiplierAmount - existingLoanBalance);
    if (productInfo?.max_amount) {
      calculatedEligibleAmount = Math.min(calculatedEligibleAmount, parseFloat(productInfo.max_amount));
    }

    if (productInfo && amtRequested > 0) {
      const prodMin = parseFloat(productInfo.min_amount || 0);
      const prodMax = parseFloat(productInfo.max_amount || Number.MAX_SAFE_INTEGER);
      if (amtRequested < prodMin || amtRequested > prodMax) {
        reasons.push({
          pass: false,
          text: `Requested amount KES ${amtRequested.toLocaleString()} is outside ${productInfo.name} range (KES ${prodMin.toLocaleString()} - KES ${prodMax.toLocaleString()})`,
        });
      }
    }

    const failedReasons = reasons.filter((r) => !r.pass);
    const isEligible =
      failedReasons.length === 0 &&
      score >= 60 &&
      (amtRequested <= 0 || amtRequested <= calculatedEligibleAmount);

    if (amtRequested > calculatedEligibleAmount && (totalSavings > 0 || !hasMultiplierCap)) {
      reasons.push({
        pass: false,
        text: `Requested KES ${amtRequested.toLocaleString()} exceeds available limit of KES ${Math.round(calculatedEligibleAmount).toLocaleString()}`,
      });
    }

    return {
      memberId: memberData.id,
      memberName: memberData.name,
      memberNumber: memberData.memberNumber,
      productName: productInfo?.name || 'Standard Policy (3x Savings)',
      productMultiplier,
      isEligible,
      score: Math.max(0, Math.round(score)),
      eligibleAmount: Math.round(calculatedEligibleAmount),
      requestedAmount: amtRequested,
      existingLoanBalance: Math.round(existingLoanBalance),
      totalSavings: Math.round(totalSavings),
      shareCapital: Math.round(shareCapital),
      declaredIncome: Math.round(declaredIncome),
      estimatedMonthlyRepayment: Math.round(estimatedNewRepayment),
      dtiRatio: parseFloat(dtiRatio.toFixed(1)),
      reasons,
      recommendation: isEligible
        ? `Eligible for up to KES ${Math.round(calculatedEligibleAmount).toLocaleString()}`
        : `Requires manual Loan Officer assessment & guarantor/collateral backing`,
    };
  }
}

export default LoanEligibilityEngine;
