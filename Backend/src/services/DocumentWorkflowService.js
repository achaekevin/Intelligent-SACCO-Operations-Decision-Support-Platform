import crypto from 'crypto';

// Digital Document Workflow Service (starts empty until real member documents are registered)
export class DocumentWorkflowService {
  static documents = [];

  static getMemberDocuments(memberId, organizationId = null) {
    return this.documents.filter((d) => {
      if (organizationId && d.organizationId && String(d.organizationId) !== String(organizationId)) {
        return false;
      }
      if (memberId && String(d.memberId) !== String(memberId)) {
        return false;
      }
      return true;
    });
  }

  static signDocument(docId, signerName, signerId, organizationId = null) {
    const doc = this.documents.find(
      (d) => d.id === docId && (!organizationId || !d.organizationId || String(d.organizationId) === String(organizationId))
    );
    if (!doc) throw new Error('Document not found');

    const payload = `${doc.id}:${signerId}:${signerName}:${new Date().toISOString()}`;
    const hash = 'sha256_' + crypto.createHash('sha256').update(payload).digest('hex').slice(0, 32);
    doc.digitalSignature = {
      signedBy: signerName,
      signerId,
      timestamp: new Date().toISOString(),
      signatureHash: hash,
      verified: true,
    };

    doc.approvalStatus = 'APPROVED';
    doc.reviewHistory.push({
      reviewer: signerName,
      status: 'DIGITALLY_SIGNED',
      date: new Date().toISOString().split('T')[0],
      comment: 'Digital cryptographic signature applied successfully',
    });

    return doc;
  }

  static addVersion(docId, note, fileUrl) {
    const doc = this.documents.find((d) => d.id === docId);
    if (!doc) throw new Error('Document not found');

    const currentMajor = parseInt(doc.version.replace('v', '').split('.')[0]) || 1;
    const nextVersion = `v${currentMajor + 1}.0`;

    doc.version = nextVersion;
    if (fileUrl) doc.fileUrl = fileUrl;
    doc.versions.push({
      version: nextVersion,
      updatedAt: new Date().toISOString().split('T')[0],
      note,
    });

    return doc;
  }
}

export default DocumentWorkflowService;
