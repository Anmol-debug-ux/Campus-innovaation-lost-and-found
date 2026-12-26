'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signInWithCustomToken, signInWithEmailAndPassword } from 'firebase/auth';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { getFirebaseClientAuth } from '@/lib/firebase/client';

export type LoginRoleSlug = 'student' | 'visitor' | 'admin' | 'superadmin';

const ROLE_CONFIG: Record<
  LoginRoleSlug,
  { title: string; idLabel: string; isEmail: boolean; defaultNext: string }
> = {
  student: {
    title: 'Student login',
    idLabel: 'College roll number',
    isEmail: false,
    defaultNext: '/dashboard',
  },
  visitor: {
    title: 'Visitor login',
    idLabel: 'Email address',
    isEmail: true,
    defaultNext: '/dashboard',
  },
  admin: {
    title: 'Admin login',
    idLabel: 'Admin email',
    isEmail: true,
    defaultNext: '/admin',
  },
  superadmin: {
    title: 'Super Admin login',
    idLabel: 'Super Admin roll number or email',
    isEmail: false,
    defaultNext: '/superadmin',
  },
};

export function LoginForm({
  role,
  nextPath,
}: {
  role: LoginRoleSlug;
  nextPath?: string;
}) {
  const router = useRouter();
  const cfg = ROLE_CONFIG[role];

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const safeNext =
    nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')
      ? nextPath
      : cfg.defaultNext;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const useRollLogin =
        role === 'student' ||
        ((role === 'superadmin' || role === 'admin') && !identifier.includes('@'));

      if (useRollLogin) {
        const res = await fetch('/api/auth/student/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rollNumber: identifier, password }),
        });
        const body = (await res.json()) as {
          ok: boolean;
          data?: { customToken?: string };
          error?: { message: string };
        };

        if (!res.ok || !body.ok) {
          setErrorMsg(body.error?.message || 'Unable to sign in.');
          return;
        }

        // Do not block navigation on client-side custom-token sync; the HTTP-only session cookie is already set.
        const clientAuth = getFirebaseClientAuth();
        if (clientAuth && body.data?.customToken) {
          void signInWithCustomToken(clientAuth, body.data.customToken).catch(() => undefined);
        }

        router.replace(safeNext);
        router.refresh();
        return;
      }

      const clientAuth = getFirebaseClientAuth();
      if (!clientAuth) {
        setErrorMsg(
          'Firebase client credentials are not configured yet. Set NEXT_PUBLIC_FIREBASE_* in .env.local.'
        );
        return;
      }

      const cred = await signInWithEmailAndPassword(clientAuth, identifier.trim(), password);
      const idToken = await cred.user.getIdToken(true);

      const sessionRes = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const sessionBody = (await sessionRes.json()) as {
        ok: boolean;
        error?: { message: string };
      };

      if (!sessionRes.ok || !sessionBody.ok) {
        setErrorMsg(sessionBody.error?.message || 'Failed to establish secure session.');
        return;
      }

      router.push(safeNext);
      router.refresh();
    } catch {
      setErrorMsg('Sign-in failed. Verify your credentials and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap max-w-md space-y-5 pb-12 pt-6 sm:pt-8">
      <div className="space-y-3 text-center">
        <h1 className="font-display text-3xl font-light text-navy sm:text-4xl">{cfg.title}</h1>
        <nav
          aria-label="Switch login role"
          className="no-scrollbar mx-auto inline-flex max-w-full flex-nowrap gap-1 overflow-x-auto rounded-full border border-navy/[0.06] bg-white p-1 text-xs shadow-pill sm:flex-wrap sm:justify-center"
        >
          {(Object.keys(ROLE_CONFIG) as LoginRoleSlug[]).map((r) => (
            <Link
              key={r}
              href={nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//') ? `/login/${r}?next=${encodeURIComponent(nextPath)}` : `/login/${r}`}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 font-semibold capitalize transition ${
                r === role
                  ? 'bg-navy text-white shadow-sm'
                  : 'text-slate-600 hover:bg-paper hover:text-navy'
              }`}
            >
              {r === 'superadmin' ? 'super admin' : r}
            </Link>
          ))}
        </nav>
        {nextPath?.startsWith('/report/') && (
          <p className="rounded-2xl border border-amber-300/70 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
            Please log in or create an account to submit a {nextPath.includes('found') ? 'found' : 'lost'} item report.
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit} className="bento space-y-4 p-6">
        <label className="block text-sm font-medium">
          {cfg.idLabel}
          <input
            name="identifier"
            required
            autoComplete={cfg.isEmail ? 'email' : 'username'}
            type={cfg.isEmail ? 'email' : 'text'}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            className="field mt-1"
          />
        </label>
        <label className="block text-sm font-medium">
          Password
          <PasswordInput
            name="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field mt-1"
          />
        </label>
        <button type="submit" disabled={busy} className="btn w-full">
          {busy ? 'Signing in…' : 'Log in'}
        </button>
      </form>

      {errorMsg && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p role="status" className="rounded-md border border-cyan/40 bg-cyan/10 p-3 text-sm text-navy">
          {statusMsg}
        </p>
      )}

      <div className="flex flex-wrap gap-4 text-sm text-navy/80">
        {(role === 'student' || role === 'visitor') && (
          <Link href="/register" className="underline hover:text-blue">
            Create an account
          </Link>
        )}
        <Link
          href={`/forgot-password?role=${role}`}
          className="underline hover:text-amber-600"
        >
          Forgot password?
        </Link>
      </div>
    </div>
  );
}
