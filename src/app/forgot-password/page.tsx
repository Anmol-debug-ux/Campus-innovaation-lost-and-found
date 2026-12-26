'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { sendPasswordResetEmail } from 'firebase/auth';
import { KeyRound, Mail, ShieldCheck } from 'lucide-react';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { getFirebaseClientAuth } from '@/lib/firebase/client';

type RecoveryTab = 'email' | 'student' | 'token';

function ForgotPasswordInner() {
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<RecoveryTab>('student');
  const [email, setEmail] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    const roleParam = searchParams.get('role');
    const tokenParam = searchParams.get('token');
    if (tokenParam) {
      setTab('token');
      setRecoveryToken(tokenParam);
    } else if (roleParam === 'visitor' || roleParam === 'admin') {
      setTab('email');
    } else if (roleParam === 'student' || roleParam === 'superadmin') {
      setTab('student');
    }
  }, [searchParams]);

  async function handleEmailReset(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const clientAuth = getFirebaseClientAuth();
      if (!clientAuth) {
        setErrorMsg('Firebase client is not configured.');
        return;
      }
      await sendPasswordResetEmail(clientAuth, email.trim()).catch((err: { code?: string }) => {
        if (err.code === 'auth/invalid-email') {
          throw new Error('Please enter a valid email address.');
        }
        if (err.code === 'auth/too-many-requests') {
          throw new Error('Too many requests. Please wait a few minutes and try again.');
        }
        // Swallow auth/user-not-found to prevent email enumeration.
      });
      setStatusMsg(
        'If an account exists with this email, Firebase has sent a password reset link. Check your inbox and spam folder.'
      );
      setEmail('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send reset email right now.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStudentRequest(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/recovery/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountType: 'student',
          identifier: rollNumber.trim(),
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { message?: string };
        error?: { message?: string; details?: Record<string, string[]> };
      };
      if (!res.ok || !body.ok) {
        setErrorMsg(body.error?.message || 'Unable to submit recovery request.');
        return;
      }
      setStatusMsg(
        'Recovery request submitted! If your roll number matches an eligible account, an Admin/Super Admin has been notified to verify your ID and provide a 15-minute reset token.'
      );
      setRollNumber('');
    } catch {
      setErrorMsg('Network error submitting recovery request.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmReset(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/recovery/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recoveryToken: recoveryToken.trim(),
          newPassword,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { message?: string };
        error?: { message?: string; details?: Record<string, string[]> };
      };
      if (!res.ok || !body.ok) {
        const detail = body.error?.details
          ? Object.values(body.error.details).flat().join(' ')
          : '';
        setErrorMsg(detail || body.error?.message || 'Invalid or expired recovery token.');
        return;
      }
      setStatusMsg(
        body.data?.message || 'Password updated successfully! You can now log in with your new password.'
      );
      setRecoveryToken('');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setErrorMsg('Network error resetting password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap max-w-md space-y-5 py-12">
      <div className="space-y-2 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-700">
          <KeyRound size={12} /> Account Recovery
        </span>
        <h1 className="font-display text-3xl font-light text-navy sm:text-4xl">
          Forgot password
        </h1>
        <p className="text-xs text-slate-500">
          Choose your recovery method below. Existing sessions are revoked once your password changes.
        </p>
      </div>

      <div className="mx-auto flex flex-wrap justify-center gap-1 rounded-full border border-navy/[0.06] bg-white p-1 shadow-pill text-xs">
        {[
          { id: 'student' as const, label: 'Roll number' },
          { id: 'email' as const, label: 'Email' },
          { id: 'token' as const, label: 'Have a token' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => {
              setTab(t.id);
              setErrorMsg(null);
              setStatusMsg(null);
            }}
            className={`rounded-full px-3.5 py-1.5 font-semibold transition ${
              tab === t.id ? 'bg-navy text-white shadow-sm' : 'text-slate-600 hover:text-navy'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'student' && (
        <form onSubmit={handleStudentRequest} className="bento space-y-4 p-6">
          <p className="text-xs text-slate-600">
            Student accounts use roll-number login without a public email. Submit your roll number to alert the campus Admin desk, then use the 15-minute token they issue under <strong>Have a token</strong>.
          </p>
          <label className="block text-sm font-medium">
            College roll number
            <input
              required
              minLength={3}
              maxLength={32}
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value)}
              placeholder="e.g., 2024021001"
              className="field mt-1.5"
            />
          </label>
          <button type="submit" disabled={busy} className="btn w-full">
            {busy ? 'Submitting…' : 'Request reset from Admin desk'}
          </button>
        </form>
      )}

      {tab === 'email' && (
        <form onSubmit={handleEmailReset} className="bento space-y-4 p-6">
          <p className="flex items-start gap-2 text-xs text-slate-600">
            <Mail size={15} className="mt-0.5 shrink-0 text-amber-600" />
            <span>
              For Visitor and email-based Admin accounts. Firebase sends an official password reset link directly to your inbox.
            </span>
          </p>
          <label className="block text-sm font-medium">
            Registered email address
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="field mt-1.5"
            />
          </label>
          <button type="submit" disabled={busy} className="btn w-full">
            {busy ? 'Sending link…' : 'Send reset email'}
          </button>
        </form>
      )}

      {tab === 'token' && (
        <form onSubmit={handleConfirmReset} className="bento space-y-4 p-6">
          <p className="flex items-start gap-2 text-xs text-slate-600">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-emerald-600" />
            <span>
              Paste the single-use 15-minute recovery token issued by the campus Admin desk and choose a strong new password.
            </span>
          </p>
          <label className="block text-sm font-medium">
            Recovery token
            <input
              required
              minLength={16}
              value={recoveryToken}
              onChange={(e) => setRecoveryToken(e.target.value)}
              placeholder="Paste recovery token…"
              className="field mt-1.5 font-mono text-xs"
            />
          </label>
          <label className="block text-sm font-medium">
            New password (8+ chars, letters &amp; numbers)
            <PasswordInput
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="field mt-1.5"
            />
          </label>
          <label className="block text-sm font-medium">
            Confirm new password
            <PasswordInput
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="field mt-1.5"
            />
          </label>
          <button type="submit" disabled={busy} className="btn-accent w-full">
            {busy ? 'Updating password…' : 'Set new password'}
          </button>
        </form>
      )}

      {errorMsg && (
        <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
          {statusMsg}
        </p>
      )}

      <p className="text-center text-xs text-slate-500">
        Remember your password?{' '}
        <Link href="/login/student" className="font-semibold text-navy underline hover:text-amber-600">
          Back to login
        </Link>
      </p>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="wrap max-w-md py-12">
          <div className="h-64 animate-pulse rounded-3xl bg-white shadow-bento" />
        </div>
      }
    >
      <ForgotPasswordInner />
    </Suspense>
  );
}
