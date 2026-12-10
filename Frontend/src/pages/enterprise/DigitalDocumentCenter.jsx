import React, { useState, useEffect, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { toast } from 'react-toastify';
import { Shield, Clock, FileText, Key } from 'lucide-react';
import { fetchMemberDocuments, signDocument } from '../../services/enterpriseApi';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { formatErrorMessage, parseApiError } from '../../utils/apiError';

export default function DigitalDocumentCenter() {
  const { user } = useSelector((state) => state.auth || {});
  const [documents, setDocuments] = useState([]);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [signing, setSigning] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const loadDocs = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await fetchMemberDocuments(user?.memberId || user?.id);
      setDocuments(data || []);
      if (data && data.length > 0) setSelectedDoc(data[0]);
    } catch (err) {
      setLoadError(parseApiError(err));
    }
  }, [user?.memberId, user?.id]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  const handleSign = async () => {
    if (!selectedDoc || signing) return;
    setSigning(true);
    try {
      const signerName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.email || 'Authenticated User';
      const updated = await signDocument(selectedDoc.id, signerName);
      setSelectedDoc(updated);
      toast.success('Document digitally signed');
      loadDocs();
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to sign document'));
    } finally {
      setSigning(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadDocs} />}
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center border border-[#3A271C]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Digital Document Workflow Hub</h1>
          <p className="text-[#FAF7F1] text-sm mt-1">
            Document lifecycle management with versioning, audit trail, and digital signatures.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Document List */}
        <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
          <h2 className="text-lg font-bold text-[#292521] dark:text-ivory border-b border-[#E8E1D8] dark:border-ink-700 pb-3 flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#493326] dark:text-[#D7BE9D]" /> Member Documents
          </h2>

          <div className="space-y-3">
            {documents.length === 0 ? (
              <p className="text-xs text-[#746C64] dark:text-ink-300 py-4 text-center">No documents uploaded yet.</p>
            ) : (
              documents.map((doc) => (
                <button
                  key={doc.id}
                  onClick={() => setSelectedDoc(doc)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors ${
                    selectedDoc?.id === doc.id
                      ? 'border-[#493326] dark:border-[#D7BE9D] bg-[#FAF7F1] dark:bg-ink-900/60'
                      : 'border-[#E8E1D8] dark:border-ink-700 hover:bg-[#FAF7F1] dark:hover:bg-ink-700/40'
                  }`}
                >
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[#F1ECE4] dark:bg-ink-700 text-[#493326] dark:text-[#D7BE9D]">
                      {doc.version}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-success-light text-success">
                      {doc.approvalStatus}
                    </span>
                  </div>
                  <p className="font-bold text-[#292521] dark:text-ivory mt-2 text-sm">{doc.title}</p>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Selected Document Details & Version/Signature Inspection */}
        {selectedDoc && (
          <div className="lg:col-span-2 space-y-6">
            {/* Metadata Card */}
            <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
              <div className="flex flex-wrap justify-between items-start gap-3 border-b border-[#E8E1D8] dark:border-ink-700 pb-4">
                <div>
                  <h3 className="text-2xl font-bold text-[#292521] dark:text-ivory">{selectedDoc.title}</h3>
                  <p className="text-xs text-[#746C64] dark:text-ink-300 mt-1">Category: {selectedDoc.category}</p>
                </div>
                <button
                  onClick={handleSign}
                  disabled={signing || selectedDoc.digitalSignature?.verified}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold text-white flex items-center gap-2 transition-colors ${
                    selectedDoc.digitalSignature?.verified
                      ? 'bg-[#287A52] cursor-default'
                      : 'bg-[#493326] hover:bg-[#5E4232]'
                  }`}
                >
                  <Key className="w-4 h-4" />
                  {selectedDoc.digitalSignature?.verified ? 'Digitally Signed & Sealed' : 'Sign Digitally Now'}
                </button>
              </div>

              {/* Digital Signature Audit Box */}
              {selectedDoc.digitalSignature && (
                <div className="p-4 rounded-xl bg-[#292521] text-white space-y-2 font-mono text-xs border border-[#3F3832]">
                  <div className="flex justify-between items-center">
                    <span className="text-[#D7BE9D] font-bold uppercase flex items-center gap-1.5">
                      <Shield className="w-4 h-4" /> SHA-256 Digital Signature Audit
                    </span>
                    <span className="text-[#6EE7B7] font-bold">VERIFIED HASH</span>
                  </div>
                  <p className="text-[#FAF7F1]">Signed By: {selectedDoc.digitalSignature.signedBy}</p>
                  <p className="text-[#FAF7F1]">Timestamp: {new Date(selectedDoc.digitalSignature.timestamp).toLocaleString()}</p>
                  <p className="text-[#D7BE9D] break-all">Hash: {selectedDoc.digitalSignature.signatureHash}</p>
                </div>
              )}

              {/* Version History */}
              <div className="space-y-3">
                <h4 className="text-base font-bold text-[#292521] dark:text-ivory border-b border-[#E8E1D8] dark:border-ink-700 pb-2 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#746C64] dark:text-ink-300" /> Version History Log
                </h4>
                <div className="space-y-2">
                  {selectedDoc.versions?.map((v, idx) => (
                    <div key={idx} className="p-3 rounded-lg bg-[#FAF7F1] dark:bg-ink-900/60 border border-[#E8E1D8] dark:border-ink-700 flex justify-between items-center text-xs">
                      <div>
                        <span className="font-bold text-[#493326] dark:text-[#D7BE9D] mr-2">{v.version}</span>
                        <span className="text-[#292521] dark:text-ivory font-medium">{v.note}</span>
                      </div>
                      <span className="text-[#746C64] dark:text-ink-300 tabular-nums">{v.updatedAt}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
