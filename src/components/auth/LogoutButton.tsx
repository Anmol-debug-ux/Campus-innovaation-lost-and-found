'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';
import { getFirebaseClientAuth } from '@/lib/firebase/client';

export function LogoutButton({ allDevices = false }: { allDevices?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleLogout() {
    setBusy(true);
    try {
      await fetch(`/api/auth/logout${allDevices ? '?allDevices=true' : ''}`, {
        method: 'POST',
      });
      const auth = getFirebaseClientAuth();
      if (auth) await signOut(auth).catch(() => undefined);
      router.push('/');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" onClick={handleLogout} disabled={busy} className="btn-secondary text-sm">
      {busy ? 'Signing out…' : allDevices ? 'Log out all devices' : 'Log out'}
    </button>
  );
}
