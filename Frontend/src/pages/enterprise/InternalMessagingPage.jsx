import React, { useState, useEffect, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { toast } from 'react-toastify';
import { Send } from 'lucide-react';
import { fetchInternalMessages, sendInternalMessage } from '../../services/enterpriseApi';
import InlineErrorAlert from '../../components/errors/InlineErrorAlert';
import { formatErrorMessage, parseApiError } from '../../utils/apiError';

export default function InternalMessagingPage({ entityType = 'GENERAL', entityId = 'WORKSPACE' }) {
  const { user } = useSelector((state) => state.auth || {});
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const loadMessages = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await fetchInternalMessages(entityType, entityId);
      setMessages(data || []);
    } catch (err) {
      setLoadError(parseApiError(err));
    }
  }, [entityType, entityId]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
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
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to send message'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadMessages} />}
      {/* Header */}
      <div className="bg-[#493326] p-6 rounded-2xl text-white shadow-card flex flex-col sm:flex-row justify-between sm:items-center gap-4 border border-[#3A271C]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Internal Secure Messaging Desk</h1>
          <p className="text-[#FAF7F1] text-sm mt-1">
            Contextual conversation threads linked to loan applications, withdrawals, and member files.
          </p>
        </div>
        <div className="bg-[#3A281E] border border-[#D7BE9D]/30 px-4 py-2 rounded-xl text-right shrink-0">
          <p className="text-xs text-[#D7BE9D] uppercase font-semibold">Active Context Thread</p>
          <p className="text-base font-bold text-[#FAF7F1]">{entityType}: {entityId}</p>
        </div>
      </div>

      <div className="bg-white dark:bg-ink-800 p-6 rounded-2xl border border-[#E8E1D8] dark:border-ink-700 shadow-card space-y-4">
        {/* Chat Feed */}
        <div className="space-y-4 min-h-[350px] max-h-[500px] overflow-y-auto p-4 bg-[#FAF7F1] dark:bg-ink-900/60 rounded-xl border border-[#E8E1D8] dark:border-ink-700">
          {messages.length === 0 ? (
            <p className="text-xs text-[#746C64] dark:text-ink-300 text-center py-8">No messages recorded in this thread yet.</p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className="p-4 rounded-xl bg-white dark:bg-ink-800 border border-[#E8E1D8] dark:border-ink-700 space-y-1">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-bold text-[#493326] dark:text-[#D7BE9D]">{m.senderName}</span>
                  <span className="text-[#746C64] dark:text-ink-300 tabular-nums">{new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <p className="text-sm font-medium text-[#292521] dark:text-ivory">{m.text}</p>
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
            className="flex-1 px-4 py-3 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 rounded-xl text-sm text-[#292521] dark:text-ivory placeholder:text-[#746C64] dark:placeholder:text-ink-300 outline-none focus:ring-2 focus:ring-[#79563F]"
          />
          <button
            type="submit"
            className="px-6 py-3 bg-[#493326] hover:bg-[#5E4232] text-white font-semibold rounded-xl flex items-center gap-2 text-sm transition-colors"
          >
            <Send className="w-4 h-4" /> Send Note
          </button>
        </form>
      </div>
    </div>
  );
}
