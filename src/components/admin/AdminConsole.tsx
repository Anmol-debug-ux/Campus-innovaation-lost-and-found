'use client';

import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui';

type QueueTab = 'items' | 'claims' | 'registrations' | 'users' | 'abuse';

interface ApiListResponse {
  ok: boolean;
  data?: Array<Record<string, unknown>>;
  error?: { message?: string };
}

export function AdminConsole() {
  const [tab, setTab] = useState<QueueTab>('items');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadTab(nextTab: QueueTab) {
    setLoading(true);
    setError(null);
    setMessage(null);
    const endpointMap: Record<QueueTab, string> = {
      items: '/api/admin/items/queue',
      claims: '/api/admin/claims/queue',
      registrations: '/api/admin/registration-requests',
      users: '/api/admin/users',
      abuse: '/api/admin/abuse-reports',
    };
    try {
      const res = await fetch(endpointMap[nextTab]);
      const body = (await res.json()) as ApiListResponse;
      if (!res.ok || !body.ok) {
        setRows([]);
        setError(body.error?.message || 'Unable to load queue.');
        return;
      }
      setRows(body.data ?? []);
    } catch {
      setError('Network error while loading admin queue.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadTab(tab);
  }, [tab]);

  async function postAction(url: string, payload: Record<string, unknown>, label: string) {
    setError(null);
    setMessage(null);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = (await res.json()) as { ok: boolean; error?: { message?: string } };
    if (!res.ok || !body.ok) {
      setError(body.error?.message || `${label} failed.`);
      return;
    }
    setMessage(`${label} succeeded.`);
    void loadTab(tab);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(['items', 'claims', 'registrations', 'users', 'abuse'] as QueueTab[]).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={tab === t ? 'btn capitalize' : 'btn-secondary capitalize'}
          >
            {t}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {message}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-navy/70">Loading {tab}…</p>
      ) : rows.length === 0 ? (
        <p className="tag text-sm text-navy/70">No records in this queue.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-navy/15 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/15 bg-paper">
              <tr>
                <th className="p-3 font-semibold">Record</th>
                <th className="p-3 font-semibold">Status</th>
                <th className="p-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {rows.map((row, idx) => {
                const itemObj = (row.item as Record<string, unknown> | undefined) ?? row;
                const id = String(itemObj.id ?? itemObj.uid ?? idx);
                const label = String(
                  itemObj.name ??
                    itemObj.displayName ??
                    itemObj.rollNumberMasked ??
                    itemObj.reason ??
                    id
                );
                const status = String(itemObj.status ?? itemObj.accountStatus ?? 'pending');
                return (
                  <tr key={id}>
                    <td className="p-3 font-medium">{label}</td>
                    <td className="p-3">
                      <Badge text={status} />
                    </td>
                    <td className="p-3">
                      {tab === 'items' && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="text-blue underline"
                            onClick={() =>
                              postAction(`/api/admin/items/${id}/moderate`, { decision: 'approve' }, 'Approve item')
                            }
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="text-red-700 underline"
                            onClick={() =>
                              postAction(`/api/admin/items/${id}/moderate`, { decision: 'reject' }, 'Reject item')
                            }
                          >
                            Reject
                          </button>
                        </div>
                      )}
                      {tab === 'registrations' && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="text-blue underline"
                            onClick={() =>
                              postAction(
                                `/api/admin/registration-requests/${id}/review`,
                                { decision: 'approve' },
                                'Approve registration'
                              )
                            }
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="text-red-700 underline"
                            onClick={() =>
                              postAction(
                                `/api/admin/registration-requests/${id}/review`,
                                { decision: 'reject' },
                                'Reject registration'
                              )
                            }
                          >
                            Reject
                          </button>
                        </div>
                      )}
                      {tab === 'claims' && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="text-blue underline"
                            onClick={() =>
                              postAction(`/api/admin/claims/${id}/decision`, { decision: 'approve' }, 'Approve claim')
                            }
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="text-red-700 underline"
                            onClick={() =>
                              postAction(`/api/admin/claims/${id}/decision`, { decision: 'reject' }, 'Reject claim')
                            }
                          >
                            Reject
                          </button>
                        </div>
                      )}
                      {tab === 'abuse' && (
                        <button
                          type="button"
                          className="text-blue underline"
                          onClick={() =>
                            postAction(`/api/admin/abuse-reports/${id}/resolve`, { status: 'resolved' }, 'Resolve report')
                          }
                        >
                          Resolve
                        </button>
                      )}
                      {tab === 'users' && <span className="text-xs text-navy/60">{String(itemObj.role ?? '')}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
