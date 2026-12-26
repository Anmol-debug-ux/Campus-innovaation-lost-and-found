'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ClaimMessage, ClaimStatus } from '@/types';
import { fetchClaimMessages, sendClaimMessage, WorkflowApiError } from '@/lib/workflows/client';
import { CLAIM_PRE_APPROVAL_STATUSES } from '@/lib/workflows/status';

interface ClaimChatProps {
  claimId: string;
  claimStatus: ClaimStatus;
}

export function ClaimChat({ claimId, claimStatus }: ClaimChatProps) {
  const [messages, setMessages] = useState<ClaimMessage[]>([]);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isClosed = claimStatus === 'rejected' || claimStatus === 'withdrawn';
  const preApproval = CLAIM_PRE_APPROVAL_STATUSES.has(claimStatus);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchClaimMessages(claimId);
      setMessages(data);
    } catch (err) {
      setError(err instanceof WorkflowApiError ? err.message : 'Unable to load messages.');
    } finally {
      setLoading(false);
    }
  }, [claimId]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  async function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) return;
    setSending(true);
    setError(null);
    try {
      const created = await sendClaimMessage(claimId, trimmed);
      setMessages((prev) => [...prev, created]);
      setBody('');
    } catch (err) {
      setError(err instanceof WorkflowApiError ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      aria-label="Moderated claim conversation"
      className="rounded-2xl border border-[#0B1730]/15 bg-white p-5 shadow-sm"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-[#0B1730]">Claim Messages</h2>
        {preApproval && (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
            Phone/email auto-redacted until approval
          </span>
        )}
      </div>

      {error && (
        <div role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="max-h-72 space-y-2.5 overflow-y-auto rounded-xl border border-[#0B1730]/10 bg-[#F7F5EF]/60 p-3">
        {loading ? (
          <p className="text-xs text-[#0B1730]/60">Loading conversation…</p>
        ) : messages.length === 0 ? (
          <p className="text-xs text-[#0B1730]/60">No messages yet.</p>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className="rounded-lg border border-[#0B1730]/10 bg-white p-3 text-xs">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wide text-[#2457D6]">
                  {msg.senderRoleLabel}
                </span>
                <span className="font-mono text-[10px] text-[#0B1730]/50">
                  {msg.createdAt.slice(0, 16).replace('T', ' ')}
                </span>
              </div>
              <p className="whitespace-pre-wrap text-[#0B1730]">{msg.body}</p>
              {msg.redacted && (
                <p className="mt-1 text-[10px] font-medium text-amber-800">
                  Contact information was redacted prior to claim approval.
                </p>
              )}
            </div>
          ))
        )}
      </div>

      {!isClosed && (
        <form onSubmit={(e) => void handleSend(e)} className="mt-3 flex gap-2">
          <input
            type="text"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={1000}
            placeholder="Write a message to coordinate safely…"
            className="flex-1 rounded-lg border border-[#0B1730]/20 px-3 py-2 text-sm text-[#0B1730]"
          />
          <button
            type="submit"
            disabled={sending || body.trim().length === 0}
            className="rounded-lg bg-[#0B1730] px-4 py-2 text-sm font-semibold text-[#F7F5EF] disabled:opacity-50"
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
        </form>
      )}
    </section>
  );
}
