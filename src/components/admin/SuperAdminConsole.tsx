'use client';

import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui';
import type { AuditLogEntry } from '@/types';

interface AdminSummary {
  uid: string;
  displayName?: string;
  email?: string;
  role: string;
  accountStatus: string;
}

export function SuperAdminConsole() {
  const [tab, setTab] = useState<'audit' | 'admins'>('audit');
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [admins, setAdmins] = useState<AdminSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const url =
          tab === 'audit' ? '/api/superadmin/audit-logs?limit=25' : '/api/superadmin/admins';
        const res = await fetch(url);
        const body = (await res.json()) as {
          ok: boolean;
          data?: unknown[];
          error?: { message?: string };
        };
        if (!active) return;
        if (!res.ok || !body.ok) {
          setError(body.error?.message || 'Unable to load Super Admin data.');
          return;
        }
        if (tab === 'audit') setLogs((body.data ?? []) as AuditLogEntry[]);
        else setAdmins((body.data ?? []) as AdminSummary[]);
      } catch {
        if (active) setError('Network error while loading data.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [tab]);

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button
          type="button"
          aria-pressed={tab === 'audit'}
          onClick={() => setTab('audit')}
          className={tab === 'audit' ? 'btn bg-red-900 hover:bg-red-800' : 'btn-secondary'}
        >
          Immutable Audit Logs
        </button>
        <button
          type="button"
          aria-pressed={tab === 'admins'}
          onClick={() => setTab('admins')}
          className={tab === 'admins' ? 'btn bg-red-900 hover:bg-red-800' : 'btn-secondary'}
        >
          Admin Accounts
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-navy/70">Loading…</p>
      ) : tab === 'audit' ? (
        logs.length === 0 ? (
          <p className="tag text-sm text-navy/70">No audit entries recorded yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-navy/15 bg-white">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-navy/15 bg-paper">
                <tr>
                  <th className="p-3">Time</th>
                  <th className="p-3">Action</th>
                  <th className="p-3">Actor Role</th>
                  <th className="p-3">Severity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy/10">
                {logs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="p-3 whitespace-nowrap">{entry.createdAt}</td>
                    <td className="p-3 font-mono text-xs">{entry.action}</td>
                    <td className="p-3">{entry.actorRole}</td>
                    <td className="p-3">
                      <Badge
                        text={entry.severity}
                        tone={
                          entry.severity === 'critical'
                            ? 'danger'
                            : entry.severity === 'warning'
                              ? 'warning'
                              : 'neutral'
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : admins.length === 0 ? (
        <p className="tag text-sm text-navy/70">No admin accounts returned.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {admins.map((a) => (
            <div key={a.uid} className="tag">
              <Badge text={a.role} tone={a.role === 'super_admin' ? 'danger' : 'found'} />
              <h3 className="mt-2 font-semibold">{a.displayName || a.email || a.uid}</h3>
              <p className="text-xs text-navy/70">{a.accountStatus}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
