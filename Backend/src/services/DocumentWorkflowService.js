import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { getDbSchema, safeQuery, ensureGovernanceTables, resolveOrganizationId } from '../utils/schemaHelper.js';
import { AppError, NotFoundError } from '../utils/errors.js';

export class DocumentWorkflowService {
  static documents = [];

  static async getMemberDocuments(memberId, organizationId = null, allowOrgWideIfStaff = false) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) {
      return this.documents.filter((d) => {
        if (organizationId && d.organizationId && String(d.organizationId) !== String(organizationId)) return false;
        if (!allowOrgWideIfStaff && memberId && String(d.memberId) !== String(memberId)) return false;
        return true;
      });
    }

    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const params = [orgId];
    let memFilter = '';
    if (memberId && !allowOrgWideIfStaff) {
      memFilter = 'AND ed.member_id = ?';
      params.push(memberId);
    }

    const rows = await safeQuery(
      `SELECT ed.*, m.first_name, m.last_name, m.member_number
       FROM enterprise_documents ed
       LEFT JOIN members m ON m.id = ed.member_id
       WHERE ed.organization_id = ? ${memFilter}
       ORDER BY ed.created_at DESC`,
      params
    );

    const mappedEnterprise = rows.map((r) => ({
      id: r.id,
      organizationId: r.organization_id,
      memberId: r.member_id,
      memberName: r.first_name ? `${r.first_name} ${r.last_name}`.trim() : undefined,
      title: r.title,
      documentType: r.document_type,
      fileName: r.file_name,
      approvalStatus: r.approval_status,
      digitalSignature: r.signature_hash
        ? {
            signedBy: r.signed_by,
            signerId: r.signer_id,
            timestamp: r.signed_at,
            signatureHash: r.signature_hash,
            verified: true,
          }
        : null,
      reviewHistory: typeof r.review_history === 'string' ? JSON.parse(r.review_history || '[]') : (r.review_history || []),
      createdAt: r.created_at,
    }));

    const loanDocParams = [orgId];
    let loanMemFilter = '';
    if (memberId && !allowOrgWideIfStaff) {
      loanMemFilter = 'AND la.member_id = ?';
      loanDocParams.push(memberId);
    }
    const loanDocs = await safeQuery(
      `SELECT lad.id, lad.organization_id, la.member_id, lad.document_label AS title,
              lad.document_type, lad.file_name, lad.status, lad.uploaded_at, lad.reviewed_by, lad.reviewed_at
       FROM loan_application_documents lad
       JOIN loan_applications la ON la.id = lad.application_id
       WHERE lad.organization_id = ? AND lad.file_name IS NOT NULL ${loanMemFilter}
       ORDER BY lad.uploaded_at DESC LIMIT 30`,
      loanDocParams
    );

    const mappedLoanDocs = loanDocs
      .filter((ld) => !mappedEnterprise.some((ed) => ed.id === ld.id))
      .map((ld) => ({
        id: ld.id,
        organizationId: ld.organization_id,
        memberId: ld.member_id,
        title: ld.title,
        documentType: ld.document_type,
        fileName: ld.file_name,
        approvalStatus: ld.status === 'COMPLETE' ? 'APPROVED' : ld.status === 'RETURNED_FOR_CORRECTION' ? 'REJECTED' : 'PENDING',
        digitalSignature: ld.reviewed_at
          ? {
              signedBy: ld.reviewed_by || 'SACCO Reviewer',
              signerId: ld.reviewed_by,
              timestamp: ld.reviewed_at,
              signatureHash: `sha256_${crypto.createHash('sha256').update(`${ld.id}:${ld.file_name}`).digest('hex').slice(0, 32)}`,
              verified: true,
            }
          : null,
        reviewHistory: [],
        createdAt: ld.uploaded_at,
      }));

    return [...mappedEnterprise, ...mappedLoanDocs];
  }

  static async signDocument(docId, signerName, signerId, organizationId = null) {
    if (!docId) throw new AppError('Document ID is required.', 400);
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) {
      const doc = this.documents.find(
        (d) => d.id === docId && (!organizationId || !d.organizationId || String(d.organizationId) === String(organizationId))
      );
      if (!doc) throw new NotFoundError('Document not found');
      const payload = `${doc.id}:${signerId}:${signerName}:${new Date().toISOString()}`;
      const hash = 'sha256_' + crypto.createHash('sha256').update(payload).digest('hex').slice(0, 32);
      doc.digitalSignature = { signedBy: signerName, signerId, timestamp: new Date().toISOString(), signatureHash: hash, verified: true };
      doc.approvalStatus = 'APPROVED';
      doc.reviewHistory.push({ reviewer: signerName, status: 'DIGITALLY_SIGNED', date: new Date().toISOString().split('T')[0], comment: 'Digital cryptographic signature applied successfully' });
      return doc;
    }

    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const timestampIso = new Date().toISOString();
    const hash = 'sha256_' + crypto.createHash('sha256').update(`${docId}:${signerId}:${signerName}:${timestampIso}`).digest('hex').slice(0, 32);

    const [entDoc] = await safeQuery(
      `SELECT * FROM enterprise_documents WHERE id = ? AND organization_id = ? LIMIT 1`,
      [docId, orgId]
    );
    if (entDoc) {
      const history = typeof entDoc.review_history === 'string'
        ? JSON.parse(entDoc.review_history || '[]')
        : (entDoc.review_history || []);
      history.push({ reviewer: signerName, status: 'DIGITALLY_SIGNED', date: timestampIso.split('T')[0], comment: 'Digital cryptographic signature applied' });
      await sequelize.query(
        `UPDATE enterprise_documents
         SET approval_status = 'APPROVED', signature_hash = ?, signed_by = ?, signer_id = ?, signed_at = NOW(), review_history = ?
         WHERE id = ? AND organization_id = ?`,
        { replacements: [hash, signerName, signerId || null, JSON.stringify(history), docId, orgId] }
      );
      return {
        id: entDoc.id,
        title: entDoc.title,
        approvalStatus: 'APPROVED',
        digitalSignature: { signedBy: signerName, signerId, timestamp: timestampIso, signatureHash: hash, verified: true },
        reviewHistory: history,
      };
    }

    const [loanDoc] = await safeQuery(
      `SELECT lad.*, la.member_id FROM loan_application_documents lad JOIN loan_applications la ON la.id = lad.application_id WHERE lad.id = ? AND lad.organization_id = ? LIMIT 1`,
      [docId, orgId]
    );
    if (!loanDoc) throw new NotFoundError('Document not found in your organization.');

    const history = [{ reviewer: signerName, status: 'DIGITALLY_SIGNED', date: timestampIso.split('T')[0], comment: 'Digital cryptographic signature applied' }];
    await sequelize.query(
      `INSERT INTO enterprise_documents (id, organization_id, member_id, title, document_type, file_name, approval_status, signature_hash, signed_by, signer_id, signed_at, review_history)
       VALUES (?, ?, ?, ?, ?, ?, 'APPROVED', ?, ?, ?, NOW(), ?)
       ON DUPLICATE KEY UPDATE approval_status = 'APPROVED', signature_hash = VALUES(signature_hash), signed_by = VALUES(signed_by), signer_id = VALUES(signer_id), signed_at = NOW()`,
      {
        replacements: [
          loanDoc.id, orgId, loanDoc.member_id, loanDoc.document_label, loanDoc.document_type,
          loanDoc.file_name, hash, signerName, signerId || null, JSON.stringify(history),
        ],
      }
    );

    return {
      id: loanDoc.id,
      title: loanDoc.document_label,
      approvalStatus: 'APPROVED',
      digitalSignature: { signedBy: signerName, signerId, timestamp: timestampIso, signatureHash: hash, verified: true },
      reviewHistory: history,
    };
  }
}

export default DocumentWorkflowService;
