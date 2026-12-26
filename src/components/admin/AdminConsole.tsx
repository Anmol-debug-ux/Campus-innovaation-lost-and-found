'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { UserPlus, ShieldCheck, ShieldOff, KeyRound } from 'lucide-react';
import { AdminAnalyticsPanel, type AnalyticsApiData } from '@/components/admin/AdminAnalyticsPanel';
import { Badge } from '@/components/ui';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { DEFAULT_CAMPUS_LOCATIONS } from '@/config/campus';
import { ALL_ADMIN_PERMISSIONS } from '@/config/constants';
import type { AdminPermission, AuditLogEntry } from '@/types';

type ConsoleTab =
  | 'items'
  | 'claims'
  | 'matches'
  | 'analytics'
  | 'registrations'
  | 'users'
  | 'abuse'
  | 'audit';

interface ApiListResponse {
  ok: boolean;
  data?: Array<Record<string, unknown>>;
  error?: { message?: string; details?: Record<string, string[]> };
}

function formatApiError(
  error?: { message?: string; details?: Record<string, string[]> },
  fallback = 'Request failed.'
): string {
  if (error?.details) {
    const joined = Object.entries(error.details)
      .flatMap(([field, msgs]) => msgs.map((m) => `${field}: ${m}`))
      .join(' ');
    if (joined) return joined;
  }
  return error?.message || fallback;
}

function normalizePhoneInput(raw: string): string {
  const cleaned = raw.trim().replace(/[\s-]/g, '');
  if (!cleaned) return '';
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^0\d{10}$/.test(cleaned)) return `+91${cleaned.slice(1)}`;
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`;
  return cleaned;
}

export function AdminConsole({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const [tab, setTab] = useState<ConsoleTab>('users');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsApiData | null>(null);
  const [remindersBusy, setRemindersBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add Member (Student) form state — available to BOTH Admin and Super Admin
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberBusy, setMemberBusy] = useState(false);

  // Assign / Edit Admin permissions modal state — Super Admin ONLY
  const [permTarget, setPermTarget] = useState<{
    uid: string;
    name: string;
    isExistingAdmin: boolean;
    selected: AdminPermission[];
  } | null>(null);

  // Handover scheduler modal state on claim approval
  const [handoverTarget, setHandoverTarget] = useState<{
    claimId: string;
    deskId: string;
    note: string;
  } | null>(null);
  const [issuedCodeBanner, setIssuedCodeBanner] = useState<string | null>(null);

  // Moderation/review note input map
  const [notes, setNotes] = useState<Record<string, string>>({});

  const loadTab = useCallback(async (nextTab: ConsoleTab, status: string) => {
    setLoading(true);
    setError(null);
    const endpointMap: Record<Exclude<ConsoleTab, 'audit' | 'analytics'>, string> = {
      items: `/api/admin/items/queue?status=${encodeURIComponent(status || 'pending_review')}`,
      claims: status ? `/api/admin/claims/queue?status=${encodeURIComponent(status)}` : '/api/admin/claims/queue',
      matches: '/api/admin/matches',
      registrations: `/api/admin/registration-requests?status=${encodeURIComponent(status || 'pending')}`,
      users: status ? `/api/admin/users?role=${encodeURIComponent(status)}` : '/api/admin/users',
      abuse: `/api/admin/abuse-reports?status=${encodeURIComponent(status || 'open')}`,
    };

    try {
      if (nextTab === 'analytics') {
        const res = await fetch('/api/admin/analytics');
        const body = (await res.json()) as {
          ok: boolean;
          data?: AnalyticsApiData;
          error?: { message?: string; details?: Record<string, string[]> };
        };
        if (!res.ok || !body.ok || !body.data) {
          setAnalytics(null);
          setError(formatApiError(body.error, 'Unable to load analytics.'));
          return;
        }
        setAnalytics(body.data);
        return;
      }

      if (nextTab === 'audit') {
        const res = await fetch('/api/superadmin/audit-logs?limit=50');
        const body = (await res.json()) as {
          ok: boolean;
          data?: AuditLogEntry[];
          error?: { message?: string };
        };
        if (!res.ok || !body.ok) {
          setAuditLogs([]);
          setError(formatApiError(body.error, 'Unable to load audit logs.'));
          return;
        }
        setAuditLogs(body.data ?? []);
        return;
      }

      const res = await fetch(endpointMap[nextTab]);
      const body = (await res.json()) as ApiListResponse;
      if (!res.ok || !body.ok) {
        setRows([]);
        setError(formatApiError(body.error, 'Unable to load queue.'));
        return;
      }
      setRows(body.data ?? []);
    } catch {
      setError('Network error while loading admin panel.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTab(tab, statusFilter);
  }, [tab, statusFilter, loadTab]);

  async function runRequest(
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    payload: Record<string, unknown> | undefined,
    label: string
  ): Promise<Record<string, unknown> | null> {
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(url, {
        method,
        headers: payload ? { 'Content-Type': 'application/json' } : undefined,
        body: payload ? JSON.stringify(payload) : undefined,
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: Record<string, unknown>;
        error?: { message?: string; details?: Record<string, string[]> };
      };
      if (!res.ok || !body.ok) {
        setError(formatApiError(body.error, `${label} failed.`));
        return null;
      }
      setMessage(`${label} succeeded.`);
      void loadTab(tab, statusFilter);
      return body.data ?? {};
    } catch {
      setError(`Network error during ${label}.`);
      return null;
    }
  }

  async function handleAddMember(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMemberBusy(true);
    setError(null);
    setMessage(null);
    const formEl = e.currentTarget;
    const fd = new FormData(formEl);
    const phone = normalizePhoneInput(String(fd.get('phoneE164') ?? ''));
    const pwd = String(fd.get('temporaryPassword') ?? '').trim();

    const payload: Record<string, unknown> = {
      rollNumber: String(fd.get('rollNumber') ?? '').trim(),
      fullName: String(fd.get('fullName') ?? '').trim(),
      department: String(fd.get('department') ?? '').trim(),
      batchYear: Number(fd.get('batchYear') ?? 2026),
      markVerified: fd.get('markVerified') === 'on',
      ...(phone ? { phoneE164: phone } : {}),
      ...(pwd ? { temporaryPassword: pwd } : {}),
    };

    const result = await runRequest('/api/admin/students', 'POST', payload, 'Add member');
    if (result) {
      formEl.reset();
      setShowAddMember(false);
    }
    setMemberBusy(false);
  }

  async function handleSaveAdminPerms() {
    if (!permTarget) return;
    if (permTarget.selected.length === 0) {
      setError('Select at least one permission for the Admin account.');
      return;
    }
    const url = permTarget.isExistingAdmin
      ? `/api/superadmin/admins/${permTarget.uid}`
      : '/api/superadmin/admins';
    const method = permTarget.isExistingAdmin ? 'PATCH' : 'POST';
    const payload = permTarget.isExistingAdmin
      ? { permissions: permTarget.selected }
      : { uid: permTarget.uid, permissions: permTarget.selected };

    const res = await runRequest(
      url,
      method,
      payload,
      permTarget.isExistingAdmin ? 'Update admin permissions' : 'Assign Admin role'
    );
    if (res) setPermTarget(null);
  }

  async function handleApproveClaimWithHandover() {
    if (!handoverTarget) return;
    const desk =
      DEFAULT_CAMPUS_LOCATIONS.find((l) => l.id === handoverTarget.deskId) ??
      DEFAULT_CAMPUS_LOCATIONS[0]!;
    const start = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const end = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

    const data = await runRequest(
      `/api/admin/claims/${handoverTarget.claimId}/decision`,
      'POST',
      {
        decision: 'approve',
        note: handoverTarget.note || undefined,
        handover: {
          meetingSpotLabel: desk.name,
          meetingGeo: desk.center,
          scheduledWindowStart: start,
          scheduledWindowEnd: end,
        },
      },
      'Approve claim & schedule handover'
    );
    if (data && typeof data.handoverCode === 'string') {
      setIssuedCodeBanner(
        `One-time 6-digit handover code for claim ${handoverTarget.claimId}: ${data.handoverCode} (share safely with claimant & custodian — shown once).`
      );
    }
    setHandoverTarget(null);
  }

  const tabs: Array<{ id: ConsoleTab; label: string }> = [
    { id: 'users', label: 'Members & Users' },
    { id: 'registrations', label: 'Registration Requests' },
    { id: 'items', label: 'Item Reports' },
    { id: 'claims', label: 'Claims' },
    { id: 'matches', label: 'Matches' },
    { id: 'analytics', label: 'Analytics' },
    { id: 'abuse', label: 'Abuse Reports' },
    ...(isSuperAdmin ? [{ id: 'audit' as const, label: 'Audit Logs' }] : []),
  ];

  const filterOptions: Record<ConsoleTab, string[]> = {
    users: ['', 'student', 'visitor', 'admin', 'super_admin'],
    registrations: ['pending', 'approved', 'rejected'],
    items: ['pending_review', 'flagged', 'approved', 'rejected', 'archived'],
    claims: ['', 'submitted', 'flagged', 'under_review', 'needs_info', 'handover_pending', 'completed', 'rejected'],
    matches: [],
    analytics: [],
    abuse: ['open', 'triaging', 'resolved', 'dismissed'],
    audit: [],
  };

  async function handleRunReminders() {
    setRemindersBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/reminders/run', { method: 'POST' });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { claimsPending24h: number; foundUnclaimed7d: number; foundUnclaimed15d: number; lostInactive30d: number };
        error?: { message?: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setError(body.error?.message || 'Unable to run reminders.');
        return;
      }
      setMessage(
        `Reminders sent — Claims >24h: ${body.data.claimsPending24h}, Found >7d: ${body.data.foundUnclaimed7d}, Found >15d: ${body.data.foundUnclaimed15d}, Lost >30d: ${body.data.lostInactive30d}.`
      );
    } finally {
      setRemindersBusy(false);
    }
  }

  const staffedDesks = DEFAULT_CAMPUS_LOCATIONS.filter((l) => l.isStaffedHandoverSpot);

  return (
    <div className="space-y-5">
      {/* Unified navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Admin sections">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => {
                setTab(t.id);
                setStatusFilter('');
                setError(null);
                setMessage(null);
              }}
              className={tab === t.id ? 'btn text-xs sm:text-sm' : 'btn-secondary text-xs sm:text-sm'}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Add Member button visible from any tab for BOTH Admin & Super Admin */}
        <button
          type="button"
          onClick={() => {
            setTab('users');
            setShowAddMember((v) => !v);
          }}
          className="btn-accent text-xs sm:text-sm"
        >
          <UserPlus size={15} />
          Add Member
        </button>
      </div>

      {/* Add Member (Student) Card */}
      {showAddMember && (
        <form
          onSubmit={handleAddMember}
          className="space-y-3 rounded-3xl border border-amber-400/40 bg-white p-5 shadow-bento"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-extrabold text-navy">
                Add new member (Student)
              </h2>
              <p className="text-xs text-navy/65">
                Pre-authorizes the roll number and optionally provisions a ready-to-login account immediately.
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary py-1 text-xs"
              onClick={() => setShowAddMember(false)}
            >
              Close
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            <label className="block text-xs font-semibold">
              Roll number *
              <input name="rollNumber" required className="field mt-1" placeholder="e.g., 2024021001" />
            </label>
            <label className="block text-xs font-semibold">
              Full name *
              <input name="fullName" required minLength={2} className="field mt-1" />
            </label>
            <label className="block text-xs font-semibold">
              Department *
              <input name="department" required className="field mt-1" placeholder="CSE" />
            </label>
            <label className="block text-xs font-semibold">
              Batch year *
              <input
                name="batchYear"
                type="number"
                required
                min={2000}
                max={2040}
                defaultValue={2024}
                className="field mt-1"
              />
            </label>
            <label className="block text-xs font-semibold">
              Phone number (optional)
              <input
                name="phoneE164"
                className="field mt-1"
                placeholder="9876543210 or +919876543210"
              />
            </label>
            <label className="block text-xs font-semibold">
              Initial password (optional)
              <PasswordInput
                name="temporaryPassword"
                minLength={8}
                autoComplete="new-password"
                className="field mt-1"
                placeholder="8+ chars, letters & numbers"
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-navy/80">
            <input
              name="markVerified"
              type="checkbox"
              defaultChecked
              className="h-4 w-4 accent-blue"
            />
            Mark account active immediately (bypass pending OTP when provisioned by Admin/Super Admin)
          </label>
          <button type="submit" disabled={memberBusy} className="btn text-sm">
            {memberBusy ? 'Adding…' : 'Create / Authorize Member'}
          </button>
        </form>
      )}

      {/* Alerts & one-time handover code */}
      {issuedCodeBanner && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-400 bg-emerald-50 p-3 text-sm font-semibold text-emerald-950"
        >
          <span>{issuedCodeBanner}</span>
          <button type="button" className="underline text-xs" onClick={() => setIssuedCodeBanner(null)}>
            Dismiss
          </button>
        </div>
      )}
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

      {/* Super Admin: Assign / Edit Admin Permissions Dialog */}
      {isSuperAdmin && permTarget && (
        <div className="space-y-3 rounded-xl border border-red-300 bg-red-50/40 p-5">
          <h3 className="font-display text-lg font-extrabold text-navy">
            {permTarget.isExistingAdmin ? 'Update Admin permissions' : 'Assign Admin role'} —{' '}
            {permTarget.name}
          </h3>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4">
            {ALL_ADMIN_PERMISSIONS.map((perm) => {
              const checked = permTarget.selected.includes(perm);
              return (
                <label key={perm} className="flex items-center gap-2 rounded border border-navy/15 bg-white p-2 text-xs">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...permTarget.selected, perm]
                        : permTarget.selected.filter((p) => p !== perm);
                      setPermTarget({ ...permTarget, selected: next });
                    }}
                    className="h-3.5 w-3.5 accent-red-800"
                  />
                  <span className="font-mono">{perm}</span>
                </label>
              );
            })}
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn bg-red-900 text-xs hover:bg-red-800" onClick={handleSaveAdminPerms}>
              Save Admin Privileges
            </button>
            <button type="button" className="btn-secondary text-xs" onClick={() => setPermTarget(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Handover desk scheduling dialog on claim approval */}
      {handoverTarget && (
        <div className="space-y-3 rounded-xl border border-blue/30 bg-blue/5 p-5">
          <h3 className="font-display text-lg font-extrabold text-navy">
            Approve Claim & Schedule Staffed Handover
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold">
              Staffed Campus Handover Desk
              <select
                className="field mt-1"
                value={handoverTarget.deskId}
                onChange={(e) => setHandoverTarget({ ...handoverTarget, deskId: e.target.value })}
              >
                {staffedDesks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold">
              Review note (optional)
              <input
                className="field mt-1"
                value={handoverTarget.note}
                onChange={(e) => setHandoverTarget({ ...handoverTarget, note: e.target.value })}
                placeholder="Ownership verified via unique mark"
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn text-xs" onClick={handleApproveClaimWithHandover}>
              Confirm Approval & Generate 6-Digit Code
            </button>
            <button type="button" className="btn-secondary text-xs" onClick={() => setHandoverTarget(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Secondary filter dropdown */}
      {filterOptions[tab].length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-navy/70">
            {tab === 'users' ? 'Role filter:' : 'Status filter:'}
          </span>
          {filterOptions[tab].map((opt) => {
            const label = opt ? opt.replace(/_/g, ' ') : tab === 'users' ? 'All roles' : 'All';
            return (
              <button
                key={opt || 'all'}
                type="button"
                aria-pressed={statusFilter === opt}
                onClick={() => setStatusFilter(opt)}
                className={`rounded-full border px-3 py-1 capitalize transition ${
                  statusFilter === opt
                    ? 'border-navy bg-navy text-white'
                    : 'border-navy/20 bg-white text-navy/80 hover:border-blue'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {/* Content table / cards */}
      {loading ? (
        <p className="text-sm text-navy/70">Loading {tab}…</p>
      ) : tab === 'analytics' ? (
        <AdminAnalyticsPanel
          analytics={analytics}
          onRunReminders={handleRunReminders}
          remindersBusy={remindersBusy}
        />
      ) : tab === 'matches' ? (
        rows.length === 0 ? (
          <p className="bento text-sm text-slate-500">
            No suggested Lost–Found matches recorded yet. Approve Lost &amp; Found reports to generate matches automatically.
          </p>
        ) : (
          <div className="space-y-3">
            {rows.map((m, idx) => (
              <div key={String(m.id ?? idx)} className="bento space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      text={`${String(m.confidence ?? 'low')} confidence`}
                      tone={m.confidence === 'high' ? 'success' : 'warning'}
                    />
                    <span className="font-mono text-xs font-bold text-navy">
                      {String(m.score ?? 0)}/100
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Suggestion only — never auto-confirmed
                  </span>
                </div>
                <p className="text-sm font-semibold text-navy">
                  Lost: {String(m.lostItemName ?? '')}{' '}
                  <span className="text-xs font-normal text-slate-500">({String(m.lostLocation ?? '')})</span>
                  {' '}↔ Found: {String(m.foundItemName ?? '')}{' '}
                  <span className="text-xs font-normal text-slate-500">({String(m.foundLocation ?? '')})</span>
                </p>
                {Array.isArray(m.explanations) && (
                  <ul className="list-disc pl-4 text-xs text-slate-600">
                    {(m.explanations as Array<{ label?: string }>).map((ex, i) => (
                      <li key={i}>{ex.label ?? ''}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )
      ) : tab === 'audit' ? (
        auditLogs.length === 0 ? (
          <p className="tag text-sm text-navy/70">No audit entries recorded yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-navy/15 bg-white">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-navy/15 bg-paper">
                <tr>
                  <th className="p-3 font-semibold">Timestamp</th>
                  <th className="p-3 font-semibold">Action</th>
                  <th className="p-3 font-semibold">Actor Role</th>
                  <th className="p-3 font-semibold">Severity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy/10">
                {auditLogs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="p-3 whitespace-nowrap text-xs">{entry.createdAt}</td>
                    <td className="p-3 font-mono text-xs">{entry.action}</td>
                    <td className="p-3 capitalize">{entry.actorRole}</td>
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
      ) : rows.length === 0 ? (
        <p className="tag text-sm text-navy/70">No records in this queue.</p>
      ) : (
        <div className="space-y-3">
          {rows.map((row, idx) => {
            const itemObj = (row.item as Record<string, unknown> | undefined) ?? row;
            const privObj = (row.privateDetails as Record<string, unknown> | undefined) ?? null;
            const id = String(itemObj.id ?? itemObj.uid ?? idx);
            const noteVal = notes[id] ?? '';

            if (tab === 'users') {
              const role = String(itemObj.role ?? 'visitor');
              const accountStatus = String(itemObj.accountStatus ?? 'active');
              const studentMeta = itemObj.studentMeta as { rollMasked?: string; department?: string } | null;
              const adminMeta = itemObj.adminMeta as { permissions?: AdminPermission[] } | null;
              const isTargetSuper = role === 'super_admin';
              const isTargetAdmin = role === 'admin';

              return (
                <div key={id} className="tag flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge text={role} tone={isTargetSuper ? 'danger' : isTargetAdmin ? 'found' : 'neutral'} />
                      <Badge
                        text={accountStatus}
                        tone={accountStatus === 'active' ? 'success' : accountStatus === 'disabled' ? 'danger' : 'warning'}
                      />
                    </div>
                    <h3 className="font-semibold text-navy">
                      {String(itemObj.displayName || itemObj.email || id)}
                    </h3>
                    <p className="text-xs text-navy/65">
                      {studentMeta?.rollMasked ? `Roll: ${studentMeta.rollMasked} · ${studentMeta.department ?? ''} · ` : ''}
                      {typeof itemObj.email === 'string' && itemObj.email ? `${itemObj.email} · ` : ''}
                      UID: <span className="font-mono">{id.slice(0, 12)}…</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Super Admin exclusive role management */}
                    {isSuperAdmin && !isTargetSuper && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setPermTarget({
                              uid: id,
                              name: String(itemObj.displayName || itemObj.email || id),
                              isExistingAdmin: isTargetAdmin,
                              selected:
                                isTargetAdmin && adminMeta?.permissions?.length
                                  ? adminMeta.permissions
                                  : [...ALL_ADMIN_PERMISSIONS],
                            })
                          }
                          className="btn-secondary gap-1 py-1 text-xs"
                        >
                          <ShieldCheck size={13} />
                          {isTargetAdmin ? 'Edit Admin Perms' : 'Make Admin'}
                        </button>
                        {isTargetAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              runRequest(`/api/superadmin/admins/${id}`, 'DELETE', undefined, 'Revoke Admin')
                            }
                            className="btn-secondary gap-1 border-red-200 py-1 text-xs text-red-700 hover:border-red-500"
                          >
                            <ShieldOff size={13} />
                            Revoke Admin
                          </button>
                        )}
                      </>
                    )}

                    {/* Issue 15-min Password Recovery Token (Admin for students/visitors; Super Admin for admins too) */}
                    {!isTargetSuper && (!isTargetAdmin || isSuperAdmin) && (
                      <button
                        type="button"
                        onClick={async () => {
                          const data = await runRequest(
                            `/api/admin/users/${id}/recovery-token`,
                            'POST',
                            undefined,
                            'Issue reset token'
                          );
                          if (data && typeof data.recoveryToken === 'string') {
                            setIssuedCodeBanner(
                              `One-time password reset token for ${String(itemObj.displayName || id)} (valid 15 min — shown once): ${data.recoveryToken} · User enters it at /forgot-password?token=${data.recoveryToken}`
                            );
                          }
                        }}
                        className="btn-secondary gap-1 py-1 text-xs"
                      >
                        <KeyRound size={12} />
                        Reset Password
                      </button>
                    )}

                    {/* Disable / Enable / Delete (both Admin & Super Admin) */}
                    {!isTargetSuper && (!isTargetAdmin || isSuperAdmin) && (
                      <button
                        type="button"
                        onClick={() =>
                          runRequest(
                            `/api/admin/users/${id}/status`,
                            'PATCH',
                            { status: accountStatus === 'disabled' ? 'active' : 'disabled' },
                            accountStatus === 'disabled' ? 'Enable account' : 'Disable account'
                          )
                        }
                        className="btn-secondary py-1 text-xs"
                      >
                        {accountStatus === 'disabled' ? 'Enable' : 'Disable'}
                      </button>
                    )}
                    {!isTargetSuper && !isTargetAdmin && (
                      <button
                        type="button"
                        onClick={() => runRequest(`/api/admin/users/${id}`, 'DELETE', undefined, 'Delete user')}
                        className="py-1 text-xs font-semibold text-red-700 underline"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div key={id} className="tag space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge text={String(itemObj.workflowStatus ?? itemObj.status ?? 'pending')} tone="warning" />
                    {typeof itemObj.reportCode === 'string' && (
                      <Badge text={itemObj.reportCode} tone="neutral" />
                    )}
                    {typeof itemObj.kind === 'string' && <Badge text={itemObj.kind} />}
                    {typeof itemObj.suspicionScore === 'number' && itemObj.suspicionScore > 0 && (
                      <Badge
                        text={`Risk ${itemObj.suspicionScore}/100`}
                        tone={itemObj.suspicionScore >= 40 ? 'danger' : 'warning'}
                      />
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-navy/50">{id}</span>
                </div>

                <h3 className="font-semibold text-navy">
                  {String(
                    itemObj.name ??
                      itemObj.fullName ??
                      itemObj.reason ??
                      (tab === 'claims' ? `Claim on item ${String(itemObj.itemId ?? '')}` : id)
                  )}
                </h3>

                {tab === 'items' && (
                  <div className="space-y-2 text-xs text-slate-600">
                    {Array.isArray(itemObj.photoUrls) && itemObj.photoUrls.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {(itemObj.photoUrls as Array<{ url?: string; alt?: string }>).map((p, pIdx) =>
                          p.url ? (
                            // eslint-disable-next-line @next/next/no-img-element -- served from cached immutable photo API
                            <img
                              key={pIdx}
                              src={p.url}
                              alt={p.alt || String(itemObj.name ?? 'Item photo')}
                              className="h-20 w-20 rounded-2xl border border-navy/[0.08] object-cover"
                              loading="lazy"
                            />
                          ) : null
                        )}
                      </div>
                    )}
                    <p>{String(itemObj.publicDescription ?? '')}</p>
                    <p>
                      Zone: <strong className="text-navy">{String(itemObj.locationLabel ?? '')}</strong> · Date:{' '}
                      <strong className="text-navy">{String(itemObj.eventDate ?? '')}</strong>
                      {itemObj.condition ? ` · Condition: ${String(itemObj.condition)}` : ''}
                    </p>
                    {privObj && Array.isArray(privObj.duplicateWarnings) && privObj.duplicateWarnings.length > 0 && (
                      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
                        <strong className="block">
                          Duplicate warning(s) ({privObj.duplicateWarnings.length}) — review carefully (not auto-rejected):
                        </strong>
                        <ul className="mt-1 list-disc pl-4 text-[11px]">
                          {(privObj.duplicateWarnings as Array<{ name?: string; similarity?: number; locationLabel?: string }>).map((d, dIdx) => (
                            <li key={dIdx}>
                              {d.name ?? 'Report'} ({d.similarity ?? 0}% similar) — {d.locationLabel ?? ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {privObj && (
                      <p className="rounded-2xl bg-amber-50 p-3 text-amber-950">
                        <strong>Private identifying details:</strong> {String(privObj.identifyingDetails ?? '—')}
                        {privObj.custodyType ? ` · Custody: ${String(privObj.custodyType)}` : ''}
                      </p>
                    )}
                  </div>
                )}

                {tab === 'registrations' && (
                  <p className="text-xs text-navy/75">
                    Roll: <strong>{String(itemObj.rollNumberMasked ?? '')}</strong> · Dept:{' '}
                    <strong>{String(itemObj.department ?? '')}</strong> · Batch:{' '}
                    <strong>{String(itemObj.batchYear ?? '')}</strong> · Phone: ****
                    {String(itemObj.phoneLast4 ?? '')}
                  </p>
                )}

                {tab === 'claims' && (
                  <div className="space-y-1.5 text-xs text-slate-600">
                    {typeof itemObj.needsManualReviewReason === 'string' && itemObj.needsManualReviewReason && (
                      <p className="rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 font-medium text-rose-800">
                        Manual review reason: {itemObj.needsManualReviewReason}
                      </p>
                    )}
                    {Array.isArray(itemObj.answers) &&
                      (itemObj.answers as Array<{ prompt: string; answer: string }>).map((a, i) => (
                        <p key={i} className="rounded-2xl bg-paper p-2.5">
                          <strong>{a.prompt}:</strong> {a.answer}
                        </p>
                      ))}
                  </div>
                )}

                {tab === 'abuse' && (
                  <p className="text-xs text-navy/75">
                    Target: <span className="font-mono">{String(itemObj.targetType ?? '')}/{String(itemObj.targetId ?? '')}</span> —{' '}
                    {String(itemObj.details ?? '')}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    placeholder="Optional review note…"
                    value={noteVal}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [id]: e.target.value }))}
                    className="field max-w-xs py-1 text-xs"
                  />

                  {tab === 'items' && (
                    <>
                      <button
                        type="button"
                        className="btn py-1 text-xs"
                        onClick={() =>
                          runRequest(`/api/admin/items/${id}/moderate`, 'POST', { decision: 'approve', note: noteVal || undefined }, 'Approve item')
                        }
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="btn-secondary py-1 text-xs"
                        onClick={() =>
                          runRequest(`/api/admin/items/${id}/moderate`, 'POST', { decision: 'flag', note: noteVal || undefined }, 'Flag item')
                        }
                      >
                        Flag
                      </button>
                      <button
                        type="button"
                        className="btn-secondary border-red-200 py-1 text-xs text-red-700"
                        onClick={() =>
                          runRequest(`/api/admin/items/${id}/moderate`, 'POST', { decision: 'reject', note: noteVal || undefined }, 'Reject item')
                        }
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        className="py-1 text-xs underline text-navy/70"
                        onClick={() =>
                          runRequest(`/api/admin/items/${id}/moderate`, 'POST', { decision: 'archive', note: noteVal || undefined }, 'Archive item')
                        }
                      >
                        Archive
                      </button>
                    </>
                  )}

                  {tab === 'registrations' && (
                    <>
                      <button
                        type="button"
                        className="btn py-1 text-xs"
                        onClick={() =>
                          runRequest(`/api/admin/registration-requests/${id}/review`, 'POST', { decision: 'approve', note: noteVal || undefined }, 'Approve registration')
                        }
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="btn-secondary border-red-200 py-1 text-xs text-red-700"
                        onClick={() =>
                          runRequest(`/api/admin/registration-requests/${id}/review`, 'POST', { decision: 'reject', note: noteVal || undefined }, 'Reject registration')
                        }
                      >
                        Reject
                      </button>
                    </>
                  )}

                  {tab === 'claims' && (
                    <>
                      <button
                        type="button"
                        className="btn py-1 text-xs"
                        onClick={() =>
                          setHandoverTarget({
                            claimId: id,
                            deskId: staffedDesks[0]?.id ?? 'main-gate',
                            note: noteVal,
                          })
                        }
                      >
                        Approve & Handover
                      </button>
                      <button
                        type="button"
                        className="btn-secondary py-1 text-xs"
                        onClick={() =>
                          runRequest(`/api/admin/claims/${id}/decision`, 'POST', { decision: 'needs_info', note: noteVal || undefined }, 'Request info')
                        }
                      >
                        Needs Info
                      </button>
                      <button
                        type="button"
                        className="btn-secondary border-red-200 py-1 text-xs text-red-700"
                        onClick={() =>
                          runRequest(`/api/admin/claims/${id}/decision`, 'POST', { decision: 'reject', note: noteVal || undefined }, 'Reject claim')
                        }
                      >
                        Reject
                      </button>
                    </>
                  )}

                  {tab === 'abuse' && (
                    <>
                      <button
                        type="button"
                        className="btn-secondary py-1 text-xs"
                        onClick={() =>
                          runRequest(`/api/admin/abuse-reports/${id}/resolve`, 'POST', { status: 'triaging', resolutionNote: noteVal || undefined }, 'Mark triaging')
                        }
                      >
                        Triage
                      </button>
                      <button
                        type="button"
                        className="btn py-1 text-xs"
                        onClick={() =>
                          runRequest(`/api/admin/abuse-reports/${id}/resolve`, 'POST', { status: 'resolved', resolutionNote: noteVal || undefined }, 'Resolve report')
                        }
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        className="btn-secondary py-1 text-xs"
                        onClick={() =>
                          runRequest(`/api/admin/abuse-reports/${id}/resolve`, 'POST', { status: 'dismissed', resolutionNote: noteVal || undefined }, 'Dismiss report')
                        }
                      >
                        Dismiss
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
