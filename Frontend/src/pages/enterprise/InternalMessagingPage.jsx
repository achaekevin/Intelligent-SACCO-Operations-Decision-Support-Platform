import React, { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { MessageSquare, Send, Paperclip, User, ShieldCheck } from 'lucide-react';
import { fetchInternalMessages, sendInternalMessage } from '../../services/enterpriseApi';

export default function InternalMessagingPage({ entityType = 'GENERAL', entityId = 'WORKSPACE' }) {
  const { user } = useSelector((state) => state.auth || {});
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');

  const loadMessages = () => {
    fetchInternalMessages(entityType, entityId).then((data) => setMessages(data || []));
  };

  useEffect(() => {
    loadMessages();
  }, [entityType, entityId]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const senderName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.email || 'Staff User';
    await sendInternalMessage({
      entityType,
      entityId,
      senderRole: String(user?.role || 'STAFF').toUpperCase(),
      senderName,
      text,
    });
    setText('');
    loadMessages();
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex justify-between items-center">
        <div>
          <div className="flex items-center gap-2 text-[#D7BE9D] font-semibold mb-1 text-sm uppercase">
            <MessageSquare className="w-4 h-4" /> Transaction-Linked Messaging
          </div>
          <h1 className="text-3xl font-extrabold">Internal Secure Messaging Desk</h1>
          <p className="text-[#FAF7F1]/85 text-sm mt-1">
            Contextual conversation threads linked to active loan applications, withdrawals, and member files.
          </p>
        </div>
        <div className="bg-[#3A281E] border border-[#D7BE9D]/30 px-4 py-2 rounded-xl text-right">
          <p className="text-xs text-[#D7BE9D] uppercase font-semibold">Active Context Thread</p>
          <p className="text-md font-bold text-[#FAF7F1]">{entityType}: {entityId}</p>
        </div>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-[#E8E1D8] shadow-card space-y-4">
        {/* Chat Feed */}
        <div className="space-y-4 min-h-[350px] max-h-[500px] overflow-y-auto p-4 bg-[#FAF7F1] rounded-xl border border-[#E8E1D8]">
          {messages.length === 0 ? (
            <p className="text-xs text-[#746C64] text-center py-8">No messages recorded in this thread yet.</p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className="p-4 rounded-xl bg-white border border-[#E8E1D8] shadow-xs space-y-1">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-extrabold text-[#493326]">{m.senderName}</span>
                  <span className="text-[#746C64]">{new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <p className="text-sm font-medium text-[#292521]">{m.text}</p>
              </div>
            ))
          )}
        </div>

        {/* Input */}
        <form onSubmit={handleSend} className="flex gap-2">
          <input
            type="text"
            placeholder="Type contextual internal note or message..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="flex-1 px-4 py-3 border border-[#E8E1D8] rounded-xl text-sm text-[#292521] outline-none focus:ring-2 focus:ring-[#79563F]"
          />
          <button
            type="submit"
            className="px-6 py-3 bg-[#493326] hover:bg-[#3A281E] text-white font-bold rounded-xl shadow flex items-center gap-2 text-sm"
          >
            <Send className="w-4 h-4" /> Send Note
          </button>
        </form>
      </div>
    </div>
  );
}
