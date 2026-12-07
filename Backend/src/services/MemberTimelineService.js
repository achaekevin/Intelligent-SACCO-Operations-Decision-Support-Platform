import { Member, SavingsTransaction, Loan, LoanRepayment } from '../models/index.js';
import { getDbSchema, safeQuery } from '../utils/schemaHelper.js';

export class MemberTimelineService {
  static async getMemberTimeline(memberId, organizationId = null) {
    const schema = await getDbSchema();
    const events = [];

    if (schema.isSnakeCase) {
      const mRows = organizationId
        ? await safeQuery(`SELECT * FROM members WHERE id = ? AND organization_id = ? LIMIT 1`, [memberId, organizationId])
        : await safeQuery(`SELECT * FROM members WHERE id = ? LIMIT 1`, [memberId]);
      const member = mRows[0];
      if (!member) {
        return {
          memberId,
          memberName: 'Member Record Not Found',
          memberNo: '—',
          eventsCount: 0,
          events: [],
        };
      }

      if (member.joined_date || member.created_at) {
        const dt = new Date(member.joined_date || member.created_at);
        events.push({
          year: dt.getFullYear(),
          date: dt.toISOString().split('T')[0],
          title: 'Joined SACCO',
          category: 'MEMBERSHIP',
          icon: 'UserCheck',
          description: `Registered as member (${member.member_number || member.id}).`,
        });
      }

      const [shares, loans, deposits] = await Promise.all([
        schema.tables.has('share_accounts')
          ? safeQuery(`SELECT * FROM share_accounts WHERE member_id = ? ORDER BY created_at ASC`, [member.id])
          : [],
        safeQuery(`SELECT * FROM loans WHERE member_id = ? ORDER BY created_at ASC`, [member.id]),
        safeQuery(
          `SELECT d.* FROM deposits d
           INNER JOIN savings_accounts sa ON sa.id = d.savings_account_id
           WHERE sa.member_id = ?
           ORDER BY d.created_at ASC
           LIMIT 25`,
          [member.id]
        ),
      ]);

      shares.forEach((sh) => {
        const dt = new Date(sh.created_at || Date.now());
        events.push({
          year: dt.getFullYear(),
          date: dt.toISOString().split('T')[0],
          title: 'Share Capital Account Opened',
          category: 'SHARES',
          icon: 'Award',
          description: `Share holding recorded: KES ${parseFloat(sh.total_amount || 0).toLocaleString()}.`,
        });
      });

      deposits.forEach((dep) => {
        const dt = new Date(dep.created_at || Date.now());
        events.push({
          year: dt.getFullYear(),
          date: dt.toISOString().split('T')[0],
          title: `Savings Deposit (${dep.transaction_reference})`,
          category: 'SAVINGS',
          icon: 'Wallet',
          description: `Deposited KES ${parseFloat(dep.amount || 0).toLocaleString()} (${dep.status}).`,
        });
      });

      loans.forEach((loan) => {
        const dt = new Date(loan.disbursed_at || loan.created_at || Date.now());
        events.push({
          year: dt.getFullYear(),
          date: dt.toISOString().split('T')[0],
          title: `Loan Facility (${loan.loan_number || loan.id})`,
          category: 'LOAN',
          icon: 'FileText',
          description: `Principal KES ${parseFloat(loan.principal_amount || 0).toLocaleString()} · Status: ${loan.status}`,
        });
      });

      events.sort((a, b) => new Date(a.date) - new Date(b.date));
      return {
        memberId: member.id,
        memberName: `${member.first_name || ''} ${member.last_name || ''}`.trim() || 'Member',
        memberNo: member.member_number || '—',
        eventsCount: events.length,
        events,
      };
    }

    const member = await Member.findOne({
      where: organizationId ? { id: memberId, organizationId } : { id: memberId },
      include: [
        { model: Loan, as: 'loans', include: [{ model: LoanRepayment, as: 'repayments' }] },
        { model: SavingsTransaction, as: 'transactions' },
      ],
    });

    if (!member) {
      return {
        memberId,
        memberName: 'Member Record Not Found',
        memberNo: '—',
        eventsCount: 0,
        events: [],
      };
    }

    if (member.createdAt) {
      const dt = new Date(member.createdAt);
      events.push({
        year: dt.getFullYear(),
        date: dt.toISOString().split('T')[0],
        title: 'Joined SACCO',
        category: 'MEMBERSHIP',
        icon: 'UserCheck',
        description: `Registered as member (${member.memberNumber || member.id}).`,
      });
    }

    if (member.loans && member.loans.length > 0) {
      member.loans.forEach((loan) => {
        const dt = new Date(loan.createdAt || Date.now());
        events.push({
          year: dt.getFullYear(),
          date: dt.toISOString().split('T')[0],
          title: `Loan (${loan.loanNumber || loan.id})`,
          category: 'LOAN',
          icon: 'FileText',
          description: `Principal KES ${parseFloat(loan.principalAmount || 0).toLocaleString()}. Status: ${loan.status}`,
        });
      });
    }

    events.sort((a, b) => new Date(a.date) - new Date(b.date));

    return {
      memberId: member.id,
      memberName: `${member.firstName || ''} ${member.lastName || ''}`.trim() || 'Member',
      memberNo: member.memberNumber || '—',
      eventsCount: events.length,
      events,
    };
  }
}

export default MemberTimelineService;
