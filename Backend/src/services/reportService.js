import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { Op } from 'sequelize';
import { Member, SavingsAccount, SavingsTransaction, Loan, LoanRepayment } from '../models/index.js';
import { getDbSchema, safeQuery, safeScalar } from '../utils/schemaHelper.js';
import memberSnakeService from './memberSnakeService.js';
import savingsSnakeService from './savingsSnakeService.js';
import loanSnakeService from './loanSnakeService.js';
import logger from '../utils/logger.js';
import { NotFoundError } from '../utils/errors.js';

class ReportService {
  // ─── Helpers ─────────────────────────────────────────────────────
  _dateRange(query) {
    const where = {};
    if (query.startDate) where[Op.gte] = new Date(query.startDate);
    if (query.endDate)   where[Op.lte] = new Date(query.endDate);
    return Object.keys(where).length ? { createdAt: where } : {};
  }

  _formatKES(amount) {
    return `KES ${parseFloat(amount || 0).toLocaleString('en-KE', { minimumFractionDigits: 2 })}`;
  }

  // ─── Members Report ───────────────────────────────────────────────
  async getMembersData(organizationId, query = {}) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const { members } = await memberSnakeService.list(organizationId, {
        limit: 1000,
        status: query.status,
        branchId: query.branchId,
      });
      return members;
    }
    const where = { organizationId, ...this._dateRange(query) };
    if (query.status)   where.status   = query.status;
    if (query.branchId) where.branchId = query.branchId;

    return Member.findAll({
      where,
      order: [['memberNumber', 'ASC']],
      attributes: ['memberNumber', 'firstName', 'lastName', 'phone', 'email', 'nationalId', 'status', 'loyaltyTier', 'joiningDate', 'county', 'occupation'],
    });
  }

  // ─── Savings Report ────────────────────────────────────────────────
  async getSavingsData(organizationId, query = {}) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const { accounts } = await savingsSnakeService.getAccounts(organizationId, {
        limit: 1000,
        status: query.status,
        branchId: query.branchId,
      });
      return accounts.map((a) => ({
        ...a,
        interestRate: a.interestRate ?? 5,
      }));
    }
    const where = { organizationId };
    if (query.accountType) where.accountType = query.accountType;
    if (query.status)      where.status      = query.status;
    if (query.branchId)    where.branchId    = query.branchId;

    return SavingsAccount.findAll({
      where,
      include: [{ model: Member, as: 'member', attributes: ['memberNumber', 'firstName', 'lastName', 'phone'] }],
      order: [['accountNumber', 'ASC']],
    });
  }

  // ─── Loans Report ──────────────────────────────────────────────────
  async getLoansData(organizationId, query = {}) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const { loans } = await loanSnakeService.list(organizationId, {
        limit: 1000,
        status: query.status,
        branchId: query.branchId,
      });
      return loans;
    }
    const where = { organizationId, ...this._dateRange(query) };
    if (query.status)   where.status   = query.status;
    if (query.branchId) where.branchId = query.branchId;

    return Loan.findAll({
      where,
      include: [{ model: Member, as: 'member', attributes: ['memberNumber', 'firstName', 'lastName', 'phone'] }],
      order: [['applicationDate', 'DESC']],
    });
  }

  // ─── CSV Export ───────────────────────────────────────────────────
  async generateCSV(rows, columns) {
    const header = columns.map((c) => c.label).join(',');
    const dataRows = rows.map((row) =>
      columns.map((c) => {
        const val = typeof c.key === 'function' ? c.key(row) : (row[c.key] ?? '');
        const str = String(val).replace(/"/g, '""');
        return str.includes(',') || str.includes('"') || str.includes('\n') ? `"${str}"` : str;
      }).join(',')
    );
    return [header, ...dataRows].join('\n');
  }

  async membersCSV(organizationId, query) {
    const members = await this.getMembersData(organizationId, query);
    return this.generateCSV(members, [
      { label: 'Member No',    key: 'memberNumber' },
      { label: 'First Name',   key: 'firstName' },
      { label: 'Last Name',    key: 'lastName' },
      { label: 'Phone',        key: 'phone' },
      { label: 'Email',        key: (r) => r.email || '' },
      { label: 'National ID',  key: 'nationalId' },
      { label: 'Status',       key: 'status' },
      { label: 'Loyalty Tier', key: 'loyaltyTier' },
      { label: 'Joined',       key: (r) => r.joiningDate || '' },
    ]);
  }

  async savingsCSV(organizationId, query) {
    const accounts = await this.getSavingsData(organizationId, query);
    return this.generateCSV(accounts, [
      { label: 'Account No',   key: 'accountNumber' },
      { label: 'Member No',    key: (r) => r.member?.memberNumber || '' },
      { label: 'Member Name',  key: (r) => `${r.member?.firstName || ''} ${r.member?.lastName || ''}`.trim() },
      { label: 'Phone',        key: (r) => r.member?.phone || '' },
      { label: 'Type',         key: 'accountType' },
      { label: 'Balance',      key: (r) => parseFloat(r.balance || 0).toFixed(2) },
      { label: 'Interest Rate',key: (r) => `${r.interestRate}%` },
      { label: 'Status',       key: 'status' },
    ]);
  }

  async loansCSV(organizationId, query) {
    const loans = await this.getLoansData(organizationId, query);
    return this.generateCSV(loans, [
      { label: 'Loan No',       key: 'loanNumber' },
      { label: 'Member No',     key: (r) => r.member?.memberNumber || '' },
      { label: 'Member Name',   key: (r) => `${r.member?.firstName || ''} ${r.member?.lastName || ''}`.trim() },
      { label: 'Type',          key: 'type' },
      { label: 'Principal',     key: (r) => parseFloat(r.principalAmount || 0).toFixed(2) },
      { label: 'Balance',       key: (r) => parseFloat(r.principalBalance || 0).toFixed(2) },
      { label: 'Rate %',        key: (r) => `${r.interestRate}%` },
      { label: 'Term (months)', key: 'termMonths' },
      { label: 'Status',        key: 'status' },
      { label: 'Applied',       key: 'applicationDate' },
    ]);
  }

  // ─── Excel Export ─────────────────────────────────────────────────
  async membersExcel(organizationId, query) {
    const members = await this.getMembersData(organizationId, query);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'SACCO Management System';
    const ws = wb.addWorksheet('Members');

    ws.columns = [
      { header: 'Member No',   key: 'memberNumber', width: 16 },
      { header: 'First Name',  key: 'firstName',    width: 18 },
      { header: 'Last Name',   key: 'lastName',     width: 18 },
      { header: 'Phone',       key: 'phone',        width: 18 },
      { header: 'Email',       key: 'email',        width: 28 },
      { header: 'National ID', key: 'nationalId',   width: 16 },
      { header: 'Status',      key: 'status',       width: 12 },
      { header: 'Loyalty',     key: 'loyaltyTier',  width: 12 },
      { header: 'County',      key: 'county',       width: 16 },
      { header: 'Occupation',  key: 'occupation',   width: 20 },
      { header: 'Joined',      key: 'joiningDate',  width: 14 },
    ];

    // Style header
    ws.getRow(1).eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16A34A' } };
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });
    ws.getRow(1).height = 22;

    members.forEach((m) => ws.addRow(typeof m.toJSON === 'function' ? m.toJSON() : m));

    // Alternate row colors
    ws.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      row.eachCell((cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowNumber % 2 === 0 ? 'FFF0FDF4' : 'FFFFFFFF' } };
      });
    });

    return wb.xlsx.writeBuffer();
  }

  async savingsExcel(organizationId, query) {
    const accounts = await this.getSavingsData(organizationId, query);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'SACCO Management System';
    const ws = wb.addWorksheet('Savings Accounts');

    ws.columns = [
      { header: 'Account No', key: 'accountNumber', width: 18 },
      { header: 'Member No', key: 'memberNumber', width: 16 },
      { header: 'Member Name', key: 'memberName', width: 24 },
      { header: 'Type', key: 'accountType', width: 16 },
      { header: 'Balance', key: 'balance', width: 16, style: { numFmt: '#,##0.00' } },
      { header: 'Interest Rate %', key: 'interestRate', width: 14 },
      { header: 'Status', key: 'status', width: 12 },
    ];

    ws.getRow(1).eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF493326' } };
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    });

    accounts.forEach((a) => ws.addRow({
      accountNumber: a.accountNumber,
      memberNumber: a.member?.memberNumber || '',
      memberName: `${a.member?.firstName || ''} ${a.member?.lastName || ''}`.trim(),
      accountType: a.accountType,
      balance: parseFloat(a.balance || 0),
      interestRate: parseFloat(a.interestRate || 0),
      status: a.status,
    }));

    return wb.xlsx.writeBuffer();
  }

  async loansExcel(organizationId, query) {
    const loans = await this.getLoansData(organizationId, query);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Loans');

    ws.columns = [
      { header: 'Loan No',       key: 'loanNumber',      width: 18 },
      { header: 'Member No',     key: 'memberNumber',     width: 16 },
      { header: 'Member Name',   key: 'memberName',       width: 24 },
      { header: 'Type',          key: 'type',             width: 18 },
      { header: 'Principal',     key: 'principalAmount',  width: 16, style: { numFmt: '#,##0.00' } },
      { header: 'Balance',       key: 'principalBalance', width: 16, style: { numFmt: '#,##0.00' } },
      { header: 'Rate %',        key: 'interestRate',     width: 10 },
      { header: 'Term (mo)',     key: 'termMonths',       width: 12 },
      { header: 'Monthly EMI',   key: 'monthlyInstallment', width: 16, style: { numFmt: '#,##0.00' } },
      { header: 'Status',        key: 'status',           width: 14 },
      { header: 'Applied',       key: 'applicationDate',  width: 14 },
    ];

    ws.getRow(1).eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } };
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    });

    loans.forEach((l) => ws.addRow({
      loanNumber: l.loanNumber,
      memberNumber: l.member?.memberNumber,
      memberName: `${l.member?.firstName || ''} ${l.member?.lastName || ''}`.trim(),
      type: l.type,
      principalAmount: parseFloat(l.principalAmount),
      principalBalance: parseFloat(l.principalBalance),
      interestRate: l.interestRate,
      termMonths: l.termMonths,
      monthlyInstallment: parseFloat(l.monthlyInstallment),
      status: l.status,
      applicationDate: l.applicationDate,
    }));

    return wb.xlsx.writeBuffer();
  }

  // ─── PDF Export ───────────────────────────────────────────────────
  async membersPDF(organizationId, query) {
    return new Promise(async (resolve, reject) => {
      try {
        const members = await this.getMembersData(organizationId, query);
        const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
        const buffers = [];
        doc.on('data', (chunk) => buffers.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', reject);

        // Title
        doc.fontSize(16).fillColor('#16a34a').text('SACCO Members Report', { align: 'center' });
        doc.fontSize(10).fillColor('#6b7280').text(`Generated: ${new Date().toLocaleString('en-KE')}`, { align: 'center' });
        doc.moveDown();

        // Table header
        const colX = [40, 120, 200, 280, 380, 460, 540, 620];
        const headers = ['Member No', 'First Name', 'Last Name', 'Phone', 'Email', 'Status', 'Tier', 'Joined'];

        doc.rect(40, doc.y, 760, 20).fill('#16a34a');
        doc.fillColor('#ffffff').fontSize(9);
        headers.forEach((h, i) => doc.text(h, colX[i], doc.y - 16, { width: colX[i + 1] ? colX[i + 1] - colX[i] - 5 : 100 }));
        doc.moveDown(0.5);

        // Table rows
        members.forEach((m, idx) => {
          const y = doc.y;
          if (idx % 2 === 0) doc.rect(40, y, 760, 18).fill('#f0fdf4');
          doc.fillColor('#1f2937').fontSize(8);
          const row = [m.memberNumber, m.firstName, m.lastName, m.phone, m.email || '', m.status, m.loyaltyTier, m.joiningDate];
          row.forEach((val, i) => doc.text(String(val || ''), colX[i], y + 4, { width: colX[i + 1] ? colX[i + 1] - colX[i] - 5 : 100 }));
          doc.moveDown(0.8);

          if (doc.y > 540) {
            doc.addPage({ layout: 'landscape' });
            doc.rect(40, doc.y, 760, 20).fill('#16a34a');
            doc.fillColor('#ffffff').fontSize(9);
            headers.forEach((h, i) => doc.text(h, colX[i], doc.y - 16, { width: 90 }));
            doc.moveDown(0.5);
          }
        });

        doc.fontSize(8).fillColor('#9ca3af').text(`Total: ${members.length} members`, 40, doc.y + 10);
        doc.end();
      } catch (err) { reject(err); }
    });
  }

  async loansPDF(organizationId, query) {
    return new Promise(async (resolve, reject) => {
      try {
        const loans = await this.getLoansData(organizationId, query);
        const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
        const buffers = [];
        doc.on('data', (c) => buffers.push(c));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', reject);

        doc.fontSize(16).fillColor('#1e40af').text('Loans Report', { align: 'center' });
        doc.fontSize(10).fillColor('#6b7280').text(`Generated: ${new Date().toLocaleString('en-KE')}`, { align: 'center' });
        doc.moveDown();

        const colX = [40, 120, 220, 320, 400, 490, 570, 650];
        const headers = ['Loan No', 'Member No', 'Member Name', 'Type', 'Principal', 'Balance', 'Rate', 'Status'];

        doc.rect(40, doc.y, 760, 20).fill('#1e40af');
        doc.fillColor('#ffffff').fontSize(9);
        headers.forEach((h, i) => doc.text(h, colX[i], doc.y - 16, { width: 90 }));
        doc.moveDown(0.5);

        loans.forEach((l, idx) => {
          const y = doc.y;
          if (idx % 2 === 0) doc.rect(40, y, 760, 18).fill('#eff6ff');
          doc.fillColor('#1f2937').fontSize(8);
          const row = [
            l.loanNumber,
            l.member?.memberNumber || '',
            `${l.member?.firstName || ''} ${l.member?.lastName || ''}`.trim(),
            l.type,
            this._formatKES(l.principalAmount),
            this._formatKES(l.principalBalance),
            `${l.interestRate}%`,
            l.status,
          ];
          row.forEach((val, i) => doc.text(String(val || ''), colX[i], y + 4, { width: 80 }));
          doc.moveDown(0.8);
        });

        doc.fontSize(8).fillColor('#9ca3af').text(`Total: ${loans.length} loans`, 40, doc.y + 10);
        doc.end();
      } catch (err) { reject(err); }
    });
  }

  // ─── Member Statement ─────────────────────────────────────────────
  async getMemberStatement(memberId, organizationId, query = {}) {
    const schema = await getDbSchema();
    const startDate = query.startDate ? String(query.startDate).slice(0, 10) : null;
    const endDate = query.endDate ? String(query.endDate).slice(0, 10) : null;
    const category = String(query.category || 'all').toLowerCase();

    if (schema.isSnakeCase) {
      const profile = await memberSnakeService.getFullProfile(memberId, organizationId);
      const [depRows, wdrRows, repRows, shareAccRows, shareTxRows, divRows] = await Promise.all([
        safeQuery(
          `SELECT d.id, d.transaction_reference AS reference, 'deposit' AS type, 'savings' AS category,
                  d.amount, d.payment_method, COALESCE(NULLIF(d.status, ''), 'COMPLETED') AS status,
                  COALESCE(d.narrative, 'Savings Deposit') AS description, sa.account_number, d.created_at AS createdAt
           FROM deposits d
           JOIN savings_accounts sa ON sa.id = d.savings_account_id
           WHERE sa.member_id = ?
           ORDER BY d.created_at ASC`,
          [memberId]
        ),
        safeQuery(
          `SELECT w.id, w.transaction_reference AS reference, 'withdrawal' AS type, 'savings' AS category,
                  w.amount, w.payment_method, COALESCE(NULLIF(w.status, ''), 'COMPLETED') AS status,
                  COALESCE(w.narrative, 'Savings Withdrawal') AS description, sa.account_number, w.created_at AS createdAt
           FROM withdrawals w
           JOIN savings_accounts sa ON sa.id = w.savings_account_id
           WHERE sa.member_id = ?
           ORDER BY w.created_at ASC`,
          [memberId]
        ),
        safeQuery(
          `SELECT lr.id, lr.receipt_number AS reference,
                  IF(lr.amount_paid < 0, 'repayment_reversal', 'loan_repayment') AS type,
                  'repayments' AS category,
                  lr.amount_paid AS amount, lr.principal_paid, lr.interest_paid, lr.penalty_paid,
                  lr.payment_method, 'COMPLETED' AS status,
                  CONCAT('Loan Repayment (', l.loan_number, ')') AS description,
                  l.loan_number, lr.payment_date AS createdAt
           FROM loan_repayments lr
           JOIN loans l ON l.id = lr.loan_id
           WHERE l.member_id = ?
           ORDER BY lr.payment_date ASC`,
          [memberId]
        ),
        safeQuery(
          `SELECT id, account_number AS accountNumber, total_shares AS totalShares,
                  share_value AS shareValue, total_amount AS totalAmount, status, created_at AS createdAt
           FROM share_accounts WHERE member_id = ?`,
          [memberId]
        ),
        safeQuery(
          `SELECT st.id, st.reference, LOWER(st.transaction_type) AS type, 'shares' AS category,
                  st.total_amount AS amount, st.shares_count, st.price_per_share,
                  CONCAT('Share ', LOWER(st.transaction_type), ' (', st.shares_count, ' shares)') AS description,
                  'COMPLETED' AS status, sh.account_number, st.created_at AS createdAt
           FROM share_transactions st
           JOIN share_accounts sh ON sh.id = st.share_account_id
           WHERE sh.member_id = ?
           ORDER BY st.created_at ASC`,
          [memberId]
        ),
        safeQuery(
          `SELECT dv.id, CONCAT('DIV-', dv.financial_year) AS reference, 'dividend' AS type, 'dividends' AS category,
                  dv.net_dividend AS amount, dv.gross_dividend AS grossDividend, dv.withholding_tax AS withholdingTax,
                  dv.dividend_rate AS dividendRate, dv.financial_year AS financialYear,
                  dv.status, COALESCE(dv.paid_at, dv.created_at) AS createdAt,
                  CONCAT('FY ', dv.financial_year, ' Dividend @ ', dv.dividend_rate, '% (Net)') AS description
           FROM dividends dv
           JOIN share_accounts sh ON sh.id = dv.share_account_id
           WHERE sh.member_id = ?
           ORDER BY COALESCE(dv.paid_at, dv.created_at) ASC`,
          [memberId]
        ),
      ]);

      const savingsAccounts = profile.accounts.map((a) => ({
        ...a,
        accountType: a.product?.name || a.accountType || 'Savings',
      }));
      const loans = profile.loans.map((l) => ({
        ...l,
        principalBalance: l.outstandingBalance,
      }));
      const shareAccounts = shareAccRows.map((s) => ({
        ...s,
        totalShares: parseFloat(s.totalShares || 0),
        shareValue: parseFloat(s.shareValue || 0),
        totalAmount: parseFloat(s.totalAmount || 0),
      }));

      const currentSavingsTotal = savingsAccounts.reduce((s, a) => s + parseFloat(a.balance || 0), 0);
      const savingsEvents = [...depRows, ...wdrRows].map((t) => {
        const amt = parseFloat(t.amount || 0);
        const signed = t.type === 'deposit' ? amt : -amt;
        return { ...t, signedSavingsDelta: String(t.status).toUpperCase() === 'REVERSED' ? 0 : signed };
      });

      const inRange = (dVal) => {
        if (!dVal) return true;
        const iso = new Date(dVal).toISOString().slice(0, 10);
        if (startDate && iso < startDate) return false;
        if (endDate && iso > endDate) return false;
        return true;
      };

      const afterEndSavingsDelta = endDate
        ? savingsEvents
            .filter((t) => new Date(t.createdAt).toISOString().slice(0, 10) > endDate)
            .reduce((s, t) => s + t.signedSavingsDelta, 0)
        : 0;
      const inPeriodSavingsDelta = savingsEvents
        .filter((t) => inRange(t.createdAt))
        .reduce((s, t) => s + t.signedSavingsDelta, 0);

      const closingSavingsBalance = Number((currentSavingsTotal - afterEndSavingsDelta).toFixed(2));
      const openingSavingsBalance = Number((closingSavingsBalance - inPeriodSavingsDelta).toFixed(2));

      const loanDisbEvents = loans
        .filter((l) => l.disbursedAt)
        .map((l) => ({
          id: `disb-${l.id}`,
          reference: l.loanNumber,
          type: 'loan_disbursement',
          category: 'loans',
          amount: parseFloat(l.principalAmount || 0),
          status: l.status,
          description: `Loan Disbursed (${l.loanNumber})`,
          createdAt: l.disbursedAt,
        }));

      let allEvents = [
        ...depRows.map((d) => ({ ...d, debit: 0, credit: parseFloat(d.amount || 0) })),
        ...wdrRows.map((w) => ({ ...w, debit: parseFloat(w.amount || 0), credit: 0 })),
        ...loanDisbEvents.map((l) => ({ ...l, debit: l.amount, credit: 0 })),
        ...repRows.map((r) => ({
          ...r,
          debit: parseFloat(r.amount) < 0 ? Math.abs(parseFloat(r.amount)) : 0,
          credit: parseFloat(r.amount) >= 0 ? parseFloat(r.amount) : 0,
        })),
        ...shareTxRows.map((st) => ({
          ...st,
          debit: st.type === 'redemption' ? parseFloat(st.amount || 0) : 0,
          credit: st.type !== 'redemption' ? parseFloat(st.amount || 0) : 0,
        })),
        ...divRows.map((dv) => ({
          ...dv,
          debit: 0,
          credit: parseFloat(dv.amount || 0),
        })),
      ].filter((e) => inRange(e.createdAt));

      if (category && category !== 'all' && category !== 'transactions') {
        allEvents = allEvents.filter((e) => e.category === category);
      }
      allEvents.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

      let runningBal = openingSavingsBalance;
      const ledger = allEvents.map((ev) => {
        if (ev.category === 'savings' && String(ev.status).toUpperCase() !== 'REVERSED') {
          runningBal = Number((runningBal + ev.credit - ev.debit).toFixed(2));
        }
        return {
          ...ev,
          amount: parseFloat(ev.amount || 0),
          debit: Number(parseFloat(ev.debit || 0).toFixed(2)),
          credit: Number(parseFloat(ev.credit || 0).toFixed(2)),
          runningSavingsBalance: ev.category === 'savings' ? runningBal : null,
        };
      });

      const totalCredits = Number(ledger.reduce((s, r) => s + r.credit, 0).toFixed(2));
      const totalDebits = Number(ledger.reduce((s, r) => s + r.debit, 0).toFixed(2));
      const totalShareCapital = Number(shareAccounts.reduce((s, sa) => s + sa.totalAmount, 0).toFixed(2));
      const totalLoansOutstanding = Number(loans.reduce((s, l) => s + parseFloat(l.principalBalance || 0), 0).toFixed(2));
      const totalDividendsNet = Number(divRows.reduce((s, d) => s + parseFloat(d.amount || 0), 0).toFixed(2));

      return {
        member: profile.member,
        savingsAccounts,
        shareAccounts,
        loans,
        repayments: repRows.filter((r) => inRange(r.createdAt)),
        shareTransactions: shareTxRows.filter((s) => inRange(s.createdAt)),
        dividends: divRows.filter((d) => inRange(d.createdAt)),
        transactions: ledger.slice().reverse(),
        ledger,
        summary: {
          period: { startDate, endDate },
          category,
          openingSavingsBalance,
          closingSavingsBalance,
          totalCredits,
          totalDebits,
          totalSavings: Number(currentSavingsTotal.toFixed(2)),
          totalShareCapital,
          totalLoansOutstanding,
          totalDividendsNet,
        },
      };
    }
    const member = await Member.findOne({ where: { id: memberId, organizationId } });
    if (!member) throw new NotFoundError('Member not found.');

    const dateWhere = {};
    if (query.startDate) dateWhere.createdAt = { [Op.gte]: new Date(query.startDate) };
    if (query.endDate) dateWhere.createdAt = { ...dateWhere.createdAt, [Op.lte]: new Date(query.endDate) };

    const [savingsAccounts, transactions, loans] = await Promise.all([
      SavingsAccount.findAll({ where: { memberId, organizationId } }),
      SavingsTransaction.findAll({
        where: { memberId, organizationId, ...dateWhere },
        order: [['createdAt', 'ASC']],
        limit: 200,
      }),
      Loan.findAll({
        where: { memberId, organizationId },
        include: [{ model: LoanRepayment, as: 'repayments', limit: 10, order: [['dueDate', 'DESC']] }],
      }),
    ]);

    return {
      member,
      savingsAccounts,
      shareAccounts: [],
      transactions,
      ledger: transactions,
      loans,
      repayments: [],
      shareTransactions: [],
      dividends: [],
      summary: {
        period: { startDate, endDate },
        category,
        openingSavingsBalance: 0,
        closingSavingsBalance: savingsAccounts.reduce((s, a) => s + parseFloat(a.balance || 0), 0),
        totalCredits: 0,
        totalDebits: 0,
        totalSavings: savingsAccounts.reduce((s, a) => s + parseFloat(a.balance || 0), 0),
        totalShareCapital: 0,
        totalLoansOutstanding: loans.reduce((s, l) => s + parseFloat(l.principalBalance || 0), 0),
        totalDividendsNet: 0,
      },
    };
  }

  async memberStatementPDF(memberId, organizationId, query = {}) {
    return new Promise(async (resolve, reject) => {
      try {
        const statement = await this.getMemberStatement(memberId, organizationId, query);
        const { member, savingsAccounts, shareAccounts = [], loans, ledger = [], summary = {} } = statement;
        const doc = new PDFDocument({ margin: 40, size: 'A4' });
        const buffers = [];
        doc.on('data', (c) => buffers.push(c));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', reject);

        // Header
        doc.fontSize(18).fillColor('#493326').text('Imara SACCO Management Platform', { align: 'center' });
        doc.fontSize(13).fillColor('#79563F').text('Official Member Financial Statement', { align: 'center' });
        doc.moveDown(0.8);

        // Member & Period Info
        const periodLabel = summary.period?.startDate || summary.period?.endDate
          ? `${summary.period.startDate || 'Inception'} to ${summary.period.endDate || new Date().toISOString().slice(0, 10)}`
          : 'All Historical Periods';
        doc.fontSize(9.5).fillColor('#292521');
        doc.text(`Member: ${member.firstName} ${member.lastName} (${member.memberNumber})`, 40);
        doc.text(`Phone: ${member.phone || 'N/A'} | Email: ${member.email || 'N/A'}`);
        doc.text(`Statement Period: ${periodLabel} | Generated: ${new Date().toLocaleDateString('en-KE')}`);
        doc.moveDown(0.8);

        // Balances Box
        doc.fontSize(11).fillColor('#493326').text('Account Balances Summary', { underline: true });
        doc.moveDown(0.3);
        doc.fontSize(9).fillColor('#292521');
        doc.text(`Opening Savings Balance: ${this._formatKES(summary.openingSavingsBalance || 0)} | Closing Savings Balance: ${this._formatKES(summary.closingSavingsBalance || 0)}`);
        doc.text(`Share Capital Holdings: ${this._formatKES(summary.totalShareCapital || 0)} | Outstanding Loans: ${this._formatKES(summary.totalLoansOutstanding || 0)}`);
        doc.text(`Period Credits: ${this._formatKES(summary.totalCredits || 0)} | Period Debits: ${this._formatKES(summary.totalDebits || 0)}`);
        doc.moveDown(0.8);

        // Savings Accounts
        doc.fontSize(11).fillColor('#493326').text('Savings Accounts', { underline: true });
        doc.moveDown(0.3);
        if (savingsAccounts.length > 0) {
          savingsAccounts.forEach((acc) => {
            doc.fontSize(9).fillColor('#292521').text(`${acc.accountNumber || ''} (${acc.accountType}): ${this._formatKES(acc.balance)}`, { indent: 12 });
          });
        } else {
          doc.fontSize(9).fillColor('#746C64').text('No savings accounts found.', { indent: 12 });
        }
        doc.moveDown(0.6);

        // Share Capital
        if (shareAccounts.length > 0) {
          doc.fontSize(11).fillColor('#493326').text('Share Capital Accounts', { underline: true });
          doc.moveDown(0.3);
          shareAccounts.forEach((sa) => {
            doc.fontSize(9).fillColor('#292521').text(`${sa.accountNumber}: ${sa.totalShares} shares @ ${this._formatKES(sa.shareValue)} = ${this._formatKES(sa.totalAmount)}`, { indent: 12 });
          });
          doc.moveDown(0.6);
        }

        // Loans Summary
        doc.fontSize(11).fillColor('#493326').text('Loans Summary', { underline: true });
        doc.moveDown(0.3);
        if (loans.length > 0) {
          loans.forEach((loan) => {
            doc.fontSize(9).fillColor('#292521').text(
              `${loan.loanNumber}: Principal ${this._formatKES(loan.principalAmount)} | Balance ${this._formatKES(loan.principalBalance)} | Status: ${loan.status}`,
              { indent: 12 }
            );
          });
        } else {
          doc.fontSize(9).fillColor('#746C64').text('No loan facilities recorded.', { indent: 12 });
        }
        doc.moveDown(0.8);

        // Chronological Statement Ledger
        doc.fontSize(11).fillColor('#493326').text('Statement Transactions Ledger', { underline: true });
        doc.moveDown(0.4);
        if (ledger.length > 0) {
          ledger.slice(0, 60).forEach((entry) => {
            const dt = entry.createdAt ? new Date(entry.createdAt).toISOString().slice(0, 10) : '';
            const cr = entry.credit > 0 ? `+${this._formatKES(entry.credit)}` : '';
            const dr = entry.debit > 0 ? `-${this._formatKES(entry.debit)}` : '';
            doc.fontSize(8.5).fillColor('#292521').text(
              `${dt} | ${entry.reference || 'TXN'} | ${entry.description || entry.type} | ${cr || dr || this._formatKES(entry.amount)}`,
              { indent: 10 }
            );
          });
        } else {
          doc.fontSize(9).fillColor('#746C64').text('No transactions matched the selected period/category.', { indent: 12 });
        }

        doc.end();
      } catch (err) { reject(err); }
    });
  }

  // ─── Transaction Reports ──────────────────────────────────────────
  async getTransactionsData(organizationId, query = {}) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const { transactions } = await savingsSnakeService.getTransactions(organizationId, {
        limit: query.limit || 1000,
        type: query.type,
      });
      return transactions;
    }
    const where = { organizationId };
    if (query.type) where.type = query.type;
    if (query.startDate) where.createdAt = { [Op.gte]: new Date(query.startDate) };
    if (query.endDate) where.createdAt = { ...where.createdAt, [Op.lte]: new Date(query.endDate) };

    return SavingsTransaction.findAll({
      where,
      include: [
        { model: Member, as: 'member', attributes: ['memberNumber', 'firstName', 'lastName', 'phone'] },
        { model: SavingsAccount, as: 'account', attributes: ['accountNumber', 'accountType'] }
      ],
      order: [['createdAt', 'DESC']],
      limit: query.limit || 1000
    });
  }

  async transactionsCSV(organizationId, query) {
    const transactions = await this.getTransactionsData(organizationId, query);
    return this.generateCSV(transactions, [
      { label: 'Reference',     key: 'reference' },
      { label: 'Date',          key: (r) => new Date(r.createdAt).toLocaleDateString('en-KE') },
      { label: 'Member No',     key: (r) => r.member?.memberNumber || '' },
      { label: 'Member Name',   key: (r) => `${r.member?.firstName || ''} ${r.member?.lastName || ''}`.trim() },
      { label: 'Account No',    key: (r) => r.account?.accountNumber || '' },
      { label: 'Type',          key: 'type' },
      { label: 'Amount',        key: (r) => parseFloat(r.amount || 0).toFixed(2) },
      { label: 'Balance After', key: (r) => parseFloat(r.balanceAfter || 0).toFixed(2) },
      { label: 'Method',        key: 'paymentMethod' },
      { label: 'Status',        key: 'status' },
    ]);
  }

  // ─── Financial Reports ─────────────────────────────────────────────
  async getFinancialReport(organizationId, query = {}) {
    const startDate = query.startDate ? new Date(query.startDate) : new Date(new Date().getFullYear(), 0, 1);
    const endDate = query.endDate ? new Date(query.endDate) : new Date();
    const schema = await getDbSchema();

    if (schema.isSnakeCase) {
      const [depositsTotal, withdrawalsTotal, loansDisbTotal, loansDisbCount, repaymentsTotal, activeMembersCount, savingsBalTotal, outstandingTotal, outstandingCount] = await Promise.all([
        safeScalar(`SELECT COALESCE(SUM(d.amount), 0) AS total FROM deposits d JOIN savings_accounts sa ON sa.id = d.savings_account_id JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ? AND d.status = 'COMPLETED' AND d.created_at BETWEEN ? AND ?`, [organizationId, startDate, endDate]),
        safeScalar(`SELECT COALESCE(SUM(w.amount), 0) AS total FROM withdrawals w JOIN savings_accounts sa ON sa.id = w.savings_account_id JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ? AND w.status = 'COMPLETED' AND w.created_at BETWEEN ? AND ?`, [organizationId, startDate, endDate]),
        safeScalar(`SELECT COALESCE(SUM(l.principal_amount), 0) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND l.disbursed_at BETWEEN ? AND ?`, [organizationId, startDate, endDate]),
        safeScalar(`SELECT COUNT(*) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND l.disbursed_at BETWEEN ? AND ?`, [organizationId, startDate, endDate]),
        safeScalar(`SELECT COALESCE(SUM(lr.amount_paid), 0) AS total FROM loan_repayments lr JOIN loans l ON l.id = lr.loan_id JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND lr.payment_date BETWEEN ? AND ?`, [organizationId, startDate, endDate]),
        safeScalar(`SELECT COUNT(*) AS total FROM members WHERE organization_id = ? AND status = 'ACTIVE'`, [organizationId]),
        safeScalar(`SELECT COALESCE(SUM(sa.balance), 0) AS total FROM savings_accounts sa JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ? AND sa.status = 'ACTIVE'`, [organizationId]),
        safeScalar(`SELECT COALESCE(SUM(l.balance_amount), 0) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND l.status IN ('ACTIVE','DEFAULTED','RESTRUCTURED')`, [organizationId]),
        safeScalar(`SELECT COUNT(*) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND l.status IN ('ACTIVE','DEFAULTED','RESTRUCTURED')`, [organizationId]),
      ]);
      return {
        period: { startDate, endDate },
        deposits: { total: depositsTotal, description: 'Total deposits received' },
        withdrawals: { total: withdrawalsTotal, description: 'Total withdrawals processed' },
        netSavingsFlow: { total: depositsTotal - withdrawalsTotal, description: 'Net savings flow (deposits - withdrawals)' },
        loansDisbursed: { total: loansDisbTotal, count: loansDisbCount, description: 'Loans disbursed in period' },
        loanRepayments: { total: repaymentsTotal, description: 'Loan repayments received' },
        activeMembersCount,
        totalSavingsBalance: savingsBalTotal,
        outstandingLoans: { total: outstandingTotal, count: outstandingCount, description: 'Total outstanding loan principal' },
        generatedAt: new Date(),
      };
    }

    const dateFilter = { createdAt: { [Op.between]: [startDate, endDate] } };

    // Total Deposits
    const [[depositsResult]] = await SavingsTransaction.sequelize.query(
      `SELECT SUM(amount) as total FROM savings_transactions 
       WHERE organizationId = ? AND type = 'deposit' AND status = 'completed' 
       AND createdAt BETWEEN ? AND ? AND deletedAt IS NULL`,
      { replacements: [organizationId, startDate, endDate] }
    );

    // Total Withdrawals
    const [[withdrawalsResult]] = await SavingsTransaction.sequelize.query(
      `SELECT SUM(amount) as total FROM savings_transactions 
       WHERE organizationId = ? AND type = 'withdrawal' AND status = 'completed' 
       AND createdAt BETWEEN ? AND ? AND deletedAt IS NULL`,
      { replacements: [organizationId, startDate, endDate] }
    );

    // Loans Disbursed
    const [[loansDisbursedResult]] = await Loan.sequelize.query(
      `SELECT SUM(principalAmount) as total, COUNT(*) as count FROM loans 
       WHERE organizationId = ? AND status = 'disbursed' 
       AND disbursedAt BETWEEN ? AND ? AND deletedAt IS NULL`,
      { replacements: [organizationId, startDate, endDate] }
    );

    // Loan Repayments
    const [[repaymentsResult]] = await LoanRepayment.sequelize.query(
      `SELECT SUM(amountPaid) as total FROM loan_repayments 
       WHERE organizationId = ? AND status IN ('paid', 'partial') 
       AND paymentDate BETWEEN ? AND ? AND deletedAt IS NULL`,
      { replacements: [organizationId, startDate, endDate] }
    );

    // Active Members
    const activeMembersCount = await Member.count({ 
      where: { organizationId, status: 'active' } 
    });

    // Total Savings Balance
    const [[savingsBalanceResult]] = await SavingsAccount.sequelize.query(
      `SELECT SUM(balance) as total FROM savings_accounts 
       WHERE organizationId = ? AND status = 'active' AND deletedAt IS NULL`,
      { replacements: [organizationId] }
    );

    // Outstanding Loans
    const [[outstandingLoansResult]] = await Loan.sequelize.query(
      `SELECT SUM(principalBalance) as total, COUNT(*) as count FROM loans 
       WHERE organizationId = ? AND status = 'disbursed' AND deletedAt IS NULL`,
      { replacements: [organizationId] }
    );

    return {
      period: { startDate, endDate },
      deposits: {
        total: parseFloat(depositsResult?.total || 0),
        description: 'Total deposits received'
      },
      withdrawals: {
        total: parseFloat(withdrawalsResult?.total || 0),
        description: 'Total withdrawals processed'
      },
      netSavingsFlow: {
        total: parseFloat(depositsResult?.total || 0) - parseFloat(withdrawalsResult?.total || 0),
        description: 'Net savings flow (deposits - withdrawals)'
      },
      loansDisbursed: {
        total: parseFloat(loansDisbursedResult?.total || 0),
        count: parseInt(loansDisbursedResult?.count || 0),
        description: 'Loans disbursed in period'
      },
      loanRepayments: {
        total: parseFloat(repaymentsResult?.total || 0),
        description: 'Loan repayments received'
      },
      activeMembersCount,
      totalSavingsBalance: parseFloat(savingsBalanceResult?.total || 0),
      outstandingLoans: {
        total: parseFloat(outstandingLoansResult?.total || 0),
        count: parseInt(outstandingLoansResult?.count || 0),
        description: 'Total outstanding loan principal'
      },
      generatedAt: new Date()
    };
  }

  // ─── SASRA Regulatory & PAR Aging Compliance Report ────────────────
  async getSasraComplianceReport(organizationId) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) {
      return {
        asOfDate: new Date().toISOString().slice(0, 10),
        portfolio: { totalOutstanding: 0, totalLoans: 0, par30Amount: 0, par30RatioPercent: 0, totalProvisionRequired: 0 },
        agingBuckets: [],
        liquidity: { liquidAssets: 0, withdrawableDeposits: 0, liquidityRatioPercent: 0, statutoryMinLiquidityPercent: 15 },
        capitalAdequacy: { coreCapital: 0, totalAssets: 0, coreCapitalToAssetsPercent: 0, statutoryMinPercent: 10 },
        classifiedLoans: [],
      };
    }

    const { safeQuery } = await import('../utils/schemaHelper.js');
    const loanRows = await safeQuery(
      `SELECT l.id, l.loan_number, l.principal_amount, l.balance_amount, l.status, l.disbursed_at,
              m.member_number, m.first_name, m.last_name,
              COALESCE((
                SELECT DATEDIFF(CURDATE(), MIN(ls.due_date))
                FROM loan_schedules ls
                WHERE ls.loan_id = l.id AND ls.status IN ('PENDING','PARTIAL','OVERDUE') AND ls.due_date < CURDATE()
              ), 0) AS days_past_due
       FROM loans l
       JOIN members m ON m.id = l.member_id
       WHERE m.organization_id = ? AND l.status IN ('ACTIVE','DEFAULTED','RESTRUCTURED') AND l.balance_amount > 0
       ORDER BY days_past_due DESC, l.balance_amount DESC`,
      [organizationId]
    );

    const buckets = [
      { key: 'PERFORMING', label: 'Normal / Performing (0 days)', minDays: 0, maxDays: 0, ratePercent: 1, count: 0, outstanding: 0, provision: 0 },
      { key: 'WATCH', label: 'Watch (1 - 30 days)', minDays: 1, maxDays: 30, ratePercent: 5, count: 0, outstanding: 0, provision: 0 },
      { key: 'SUBSTANDARD', label: 'Substandard (31 - 90 days)', minDays: 31, maxDays: 90, ratePercent: 25, count: 0, outstanding: 0, provision: 0 },
      { key: 'DOUBTFUL', label: 'Doubtful (91 - 180 days)', minDays: 91, maxDays: 180, ratePercent: 50, count: 0, outstanding: 0, provision: 0 },
      { key: 'LOSS', label: 'Loss (> 180 days)', minDays: 181, maxDays: 999999, ratePercent: 100, count: 0, outstanding: 0, provision: 0 },
    ];

    let totalOutstanding = 0;
    let par30Amount = 0;
    let totalProvisionRequired = 0;
    const classifiedLoans = [];

    for (const r of loanRows) {
      const bal = parseFloat(r.balance_amount || 0);
      const dpd = Math.max(0, parseInt(r.days_past_due || 0, 10));
      const bucket = buckets.find((b) => dpd >= b.minDays && dpd <= b.maxDays) || buckets[0];
      const prov = parseFloat((bal * (bucket.ratePercent / 100)).toFixed(2));

      bucket.count += 1;
      bucket.outstanding = parseFloat((bucket.outstanding + bal).toFixed(2));
      bucket.provision = parseFloat((bucket.provision + prov).toFixed(2));

      totalOutstanding += bal;
      if (dpd > 30) par30Amount += bal;
      totalProvisionRequired += prov;

      classifiedLoans.push({
        id: r.id,
        loanNumber: r.loan_number,
        memberNumber: r.member_number,
        memberName: `${r.first_name || ''} ${r.last_name || ''}`.trim(),
        outstandingBalance: bal,
        daysPastDue: dpd,
        classification: bucket.key,
        provisionRatePercent: bucket.ratePercent,
        provisionRequired: prov,
      });
    }

    // Derive Liquidity & Capital Adequacy from live savings, share capital, and general ledger
    const [totalSavings, totalShares, liquidGlBal, totalAssetsGl] = await Promise.all([
      safeScalar(`SELECT COALESCE(SUM(sa.balance), 0) AS total FROM savings_accounts sa JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ? AND sa.status = 'ACTIVE'`, [organizationId]),
      safeScalar(`SELECT COALESCE(SUM(sh.total_amount), 0) AS total FROM share_accounts sh JOIN members m ON m.id = sh.member_id WHERE m.organization_id = ? AND sh.status = 'ACTIVE'`, [organizationId]),
      safeScalar(
        `SELECT COALESCE(SUM(
          COALESCE((SELECT gl.balance FROM general_ledger gl WHERE gl.account_id = coa.id ORDER BY gl.created_at DESC LIMIT 1), 0)
         ), 0) AS total
         FROM chart_of_accounts coa
         WHERE coa.organization_id = ? AND coa.account_code IN ('1001','1002') AND coa.is_active = 1`,
        [organizationId]
      ),
      safeScalar(
        `SELECT COALESCE(SUM(
          COALESCE((SELECT gl.balance FROM general_ledger gl WHERE gl.account_id = coa.id ORDER BY gl.created_at DESC LIMIT 1), 0)
         ), 0) AS total
         FROM chart_of_accounts coa
         WHERE coa.organization_id = ? AND coa.account_type = 'ASSET' AND coa.is_active = 1`,
        [organizationId]
      ),
    ]);

    const savNum = parseFloat(totalSavings || 0);
    const shareNum = parseFloat(totalShares || 0);
    const liquidAssets = parseFloat(liquidGlBal || 0);
    const effectiveAssets = Math.max(parseFloat(totalAssetsGl || 0), totalOutstanding + liquidAssets, 0);

    return {
      asOfDate: new Date().toISOString().slice(0, 10),
      portfolio: {
        totalLoans: loanRows.length,
        totalOutstanding: parseFloat(totalOutstanding.toFixed(2)),
        par30Amount: parseFloat(par30Amount.toFixed(2)),
        par30RatioPercent: totalOutstanding > 0 ? parseFloat(((par30Amount / totalOutstanding) * 100).toFixed(2)) : 0,
        totalProvisionRequired: parseFloat(totalProvisionRequired.toFixed(2)),
      },
      agingBuckets: buckets,
      liquidity: {
        liquidAssets: parseFloat(liquidAssets.toFixed(2)),
        withdrawableDeposits: savNum,
        liquidityRatioPercent: savNum > 0 ? parseFloat(((liquidAssets / savNum) * 100).toFixed(2)) : 0,
        statutoryMinLiquidityPercent: 15,
      },
      capitalAdequacy: {
        coreCapital: shareNum,
        totalAssets: parseFloat(effectiveAssets.toFixed(2)),
        coreCapitalToAssetsPercent: effectiveAssets > 0 ? parseFloat(((shareNum / effectiveAssets) * 100).toFixed(2)) : 0,
        statutoryMinPercent: 10,
      },
      classifiedLoans,
      generatedAt: new Date().toISOString(),
    };
  }

  async sasraCSV(organizationId) {
    const report = await this.getSasraComplianceReport(organizationId);
    return this.generateCSV(report.classifiedLoans, [
      { label: 'Loan No', key: 'loanNumber' },
      { label: 'Member No', key: 'memberNumber' },
      { label: 'Member Name', key: 'memberName' },
      { label: 'Outstanding (KES)', key: (r) => r.outstandingBalance.toFixed(2) },
      { label: 'Days Past Due', key: 'daysPastDue' },
      { label: 'SASRA Classification', key: 'classification' },
      { label: 'Provision Rate (%)', key: 'provisionRatePercent' },
      { label: 'Provision Required (KES)', key: (r) => r.provisionRequired.toFixed(2) },
    ]);
  }
}

export default new ReportService();
