import React, { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { FileCheck, Shield, Clock, CheckCircle2, FileText, Lock, Key, Eye } from 'lucide-react';
import { fetchMemberDocuments, signDocument } from '../../services/enterpriseApi';

export default function DigitalDocumentCenter() {
  const { user } = useSelector((state) => state.auth || {});
  const [documents, setDocuments] = useState([]);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [signing, setSigning] = useState(false);

  const loadDocs = () => {
    fetchMemberDocuments(user?.memberId || user?.id).then((data) => {
      setDocuments(data || []);
      if (data && data.length > 0) setSelectedDoc(data[0]);
    });
  };

  useEffect(() => {
    loadDocs();
  }, []);

  const handleSign = async () => {
    if (!selectedDoc) return;
    setSigning(true);
    try {
      const signerName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.email || 'Authenticated User';
      const updated = await signDocument(selectedDoc.id, signerName);
      setSelectedDoc(updated);
      loadDocs();
    } catch (err) {
      window.console.error(err);
    } finally {
      setSigning(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center">
        <div>
          <div className="flex items-center gap-2 text-[#D7BE9D] font-semibold mb-1 text-sm uppercase">
            <FileCheck className="w-4 h-4" /> Cryptographic Vault & Workflow
          </div>
          <h1 className="text-3xl font-extrabold">Digital Document Workflow Hub</h1>
          <p className="text-[#FAF7F1]/85 text-sm mt-1">
            Complete document lifecycle management with versioning, audit trail, and digital signatures.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Document List */}
        <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
          <h2 className="text-lg font-bold text-[#292521] border-b border-[#E8E1D8] pb-3 flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#493326]" /> Member Documents
          </h2>

          <div className="space-y-3">
            {documents.length === 0 ? (
              <p className="text-xs text-[#746C64] py-4 text-center">No documents uploaded yet.</p>
            ) : (
              documents.map((doc) => (
                <button
                  key={doc.id}
                  onClick={() => setSelectedDoc(doc)}
                  className={`w-full text-left p-4 rounded-xl border transition duration-150 ${
                    selectedDoc?.id === doc.id
                      ? 'border-[#493326] bg-[#FAF7F1] shadow-sm'
                      : 'border-[#E8E1D8] hover:bg-[#FAF7F1]/60'
                  }`}
                >
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-[#F1ECE4] text-[#493326]">
                      {doc.version}
                    </span>
                    <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-success-light text-success">
                      {doc.approvalStatus}
                    </span>
                  </div>
                  <p className="font-bold text-[#292521] mt-2 text-sm">{doc.title}</p>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Selected Document Details & Version/Signature Inspection */}
        {selectedDoc && (
          <div className="lg:col-span-2 space-y-6">
            {/* Metadata Card */}
            <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
              <div className="flex justify-between items-start border-b pb-4">
                <div>
                  <h3 className="text-2xl font-black text-[#292521]">{selectedDoc.title}</h3>
                  <p className="text-xs text-[#746C64] mt-1">Category: {selectedDoc.category}</p>
                </div>
                <button
                  onClick={handleSign}
                  disabled={signing || selectedDoc.digitalSignature?.verified}
                  className={`px-4 py-2 rounded-xl text-sm font-bold text-white flex items-center gap-2 ${
                    selectedDoc.digitalSignature?.verified
                      ? 'bg-[#287A52] cursor-default'
                      : 'bg-[#493326] hover:bg-[#3A281E] shadow-card'
                  }`}
                >
                  <Key className="w-4 h-4" />
                  {selectedDoc.digitalSignature?.verified ? 'Digitally Signed & Sealed' : 'Sign Digitally Now'}
                </button>
              </div>

              {/* Digital Signature Audit Box */}
              {selectedDoc.digitalSignature && (
                <div className="p-4 rounded-xl bg-[#292521] text-white space-y-2 font-mono text-xs">
                  <div className="flex justify-between items-center">
                    <span className="text-[#D7BE9D] font-bold uppercase flex items-center gap-1.5">
                      <Shield className="w-4 h-4" /> SHA-256 Digital Signature Audit
                    </span>
                    <span className="text-[#6EE7B7] font-bold">VERIFIED HASH</span>
                  </div>
                  <p className="text-[#FAF7F1]/85">Signed By: {selectedDoc.digitalSignature.signedBy}</p>
                  <p className="text-[#FAF7F1]/85">Timestamp: {new Date(selectedDoc.digitalSignature.timestamp).toLocaleString()}</p>
                  <p className="text-[#D7BE9D]/80 break-all">Hash: {selectedDoc.digitalSignature.signatureHash}</p>
                </div>
              )}

              {/* Version History */}
              <div className="space-y-3">
                <h4 className="text-md font-bold text-[#292521] border-b border-[#E8E1D8] pb-2 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#746C64]" /> Version History Log
                </h4>
                <div className="space-y-2">
                  {selectedDoc.versions?.map((v, idx) => (
                    <div key={idx} className="p-3 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8] flex justify-between items-center text-xs">
                      <div>
                        <span className="font-extrabold text-[#493326] mr-2">{v.version}</span>
                        <span className="text-[#292521] font-medium">{v.note}</span>
                      </div>
                      <span className="text-[#746C64]">{v.updatedAt}</span>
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
