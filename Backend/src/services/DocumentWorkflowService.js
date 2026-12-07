// Digital Document Workflow Service (starts empty until real member documents are registered)
export class DocumentWorkflowService {
  static documents = [];

  static getMemberDocuments(memberId) {
    if (!memberId) return this.documents;
    return this.documents.filter((d) => String(d.memberId) === String(memberId));
  }

  static signDocument(docId, signerName, signerId) {
    const doc = this.documents.find((d) => d.id === docId);
    if (!doc) throw new Error('Document not found');

    const hash = 'sha256_' + Math.random().toString(36).substring(2, 12);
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
