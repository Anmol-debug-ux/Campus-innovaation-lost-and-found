'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';

export default function RegisterPage() {
  const [tab, setTab] = useState<'student' | 'visitor'>('student');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  function formatApiError(error?: { message?: string; details?: Record<string, string[]> }): string {
    if (error?.details) {
      const first = Object.entries(error.details)
        .flatMap(([field, msgs]) => msgs.map((m) => `${field}: ${m}`))
        .join(' ');
      if (first) return first;
    }
    return error?.message || 'Registration failed.';
  }

  function normalizePhoneInput(raw: string): string {
    const trimmed = raw.trim().replace(/[\s-]/g, '');
    if (/^\d{10}$/.test(trimmed)) return `+91${trimmed}`;
    if (/^0\d{10}$/.test(trimmed)) return `+91${trimmed.slice(1)}`;
    if (/^91\d{10}$/.test(trimmed)) return `+${trimmed}`;
    return trimmed;
  }

  async function onSubmitStudent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const formEl = e.currentTarget;
    const fd = new FormData(formEl);

    try {
      const res = await fetch('/api/auth/student/register-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rollNumber: String(fd.get('rollNumber') ?? ''),
          fullName: String(fd.get('fullName') ?? ''),
          department: String(fd.get('department') ?? ''),
          batchYear: Number(fd.get('batchYear') ?? 2026),
          phoneE164: normalizePhoneInput(String(fd.get('phoneE164') ?? '')),
          password: String(fd.get('password') ?? ''),
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { message?: string };
        error?: { message?: string; details?: Record<string, string[]> };
      };
      if (!res.ok || !body.ok) {
        setErrorMsg(formatApiError(body.error));
        return;
      }
      setStatusMsg(body.data?.message || 'Request submitted.');
      formEl.reset();
    } catch {
      setErrorMsg('Unable to submit registration request right now.');
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitVisitor(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const formEl = e.currentTarget;
    const fd = new FormData(formEl);

    try {
      const res = await fetch('/api/auth/visitor/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: String(fd.get('displayName') ?? ''),
          email: String(fd.get('email') ?? ''),
          password: String(fd.get('password') ?? ''),
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { message?: string };
        error?: { message?: string; details?: Record<string, string[]> };
      };
      if (!res.ok || !body.ok) {
        setErrorMsg(formatApiError(body.error));
        return;
      }
      setStatusMsg(body.data?.message || 'Visitor account created.');
      formEl.reset();
    } catch {
      setErrorMsg('Unable to create visitor account right now.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap max-w-lg space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">Create a LostLink account</h1>
        <p className="mt-1 text-sm text-navy/75">
          Roles are always verified server-side. Students verify by roll number eligibility
          and mobile OTP; visitors verify by email.
        </p>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          aria-pressed={tab === 'student'}
          onClick={() => {
            setTab('student');
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={tab === 'student' ? 'btn' : 'btn-secondary'}
        >
          Student
        </button>
        <button
          type="button"
          aria-pressed={tab === 'visitor'}
          onClick={() => {
            setTab('visitor');
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={tab === 'visitor' ? 'btn' : 'btn-secondary'}
        >
          Visitor
        </button>
      </div>

      {tab === 'student' ? (
        <form onSubmit={onSubmitStudent} className="space-y-3 rounded-xl border border-navy/15 bg-white p-6">
          <label className="block text-sm font-medium">
            College roll number
            <input name="rollNumber" required className="field mt-1" placeholder="e.g., 2023021045" />
          </label>
          <label className="block text-sm font-medium">
            Full name
            <input name="fullName" required className="field mt-1" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Department
              <input name="department" required className="field mt-1" placeholder="CSE" />
            </label>
            <label className="block text-sm font-medium">
              Batch year
              <input name="batchYear" type="number" required defaultValue={2024} min={2000} max={2040} className="field mt-1" />
            </label>
          </div>
          <label className="block text-sm font-medium">
            Mobile number (10-digit Indian or +91 E.164)
            <input name="phoneE164" required className="field mt-1" placeholder="9876543210 or +919876543210" />
          </label>
          <label className="block text-sm font-medium">
            Password (8+ chars, letters & numbers)
            <input name="password" type="password" required minLength={8} className="field mt-1" />
          </label>
          <button type="submit" disabled={busy} className="btn w-full">
            {busy ? 'Submitting…' : 'Request / Activate Student Account'}
          </button>
        </form>
      ) : (
        <form onSubmit={onSubmitVisitor} className="space-y-3 rounded-xl border border-navy/15 bg-white p-6">
          <label className="block text-sm font-medium">
            Display name
            <input name="displayName" required className="field mt-1" />
          </label>
          <label className="block text-sm font-medium">
            Email address
            <input name="email" type="email" required className="field mt-1" />
          </label>
          <label className="block text-sm font-medium">
            Password (8+ chars, letters & numbers)
            <input name="password" type="password" required minLength={8} className="field mt-1" />
          </label>
          <button type="submit" disabled={busy} className="btn w-full">
            {busy ? 'Creating…' : 'Create Visitor Account'}
          </button>
        </form>
      )}

      {errorMsg && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {statusMsg}
        </p>
      )}

      <p className="text-sm text-navy/75">
        Already registered?{' '}
        <Link href={`/login/${tab}`} className="font-semibold text-blue underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
