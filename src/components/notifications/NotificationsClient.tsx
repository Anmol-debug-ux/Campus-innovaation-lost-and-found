'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck } from 'lucide-react';
import { Badge } from '@/components/ui';
import type { NotificationRecord } from '@/types';

export function NotificationsClient({
  initialNotifications,
}: {
  initialNotifications: NotificationRecord[];
}) {
  const [items, setItems] = useState(initialNotifications);
  const [busyId, setBusyId] = useState<string | null>(null);

  const unreadCount = items.filter((n) => !n.read).length;

  async function markRead(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/notifications/${id}/read`, { method: 'POST' });
      if (res.ok) {
        setItems((prev) =>
          prev.map((n) =>
            n.id === id ? { ...n, read: true, readAt: new Date().toISOString() } : n
          )
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    const unread = items.filter((n) => !n.read);
    await Promise.all(unread.map((n) => fetch(`/api/notifications/${n.id}/read`, { method: 'POST' })));
    setItems((prev) => prev.map((n) => ({ ...n, read: true, readAt: n.readAt ?? new Date().toISOString() })));
  }

  return (
    <div className="wrap max-w-3xl space-y-6">
      <div className="bento flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-700">
            <Bell size={12} /> Notification Centre
          </span>
          <h1 className="mt-2 font-display text-3xl font-light text-navy">
            Notifications
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {unreadCount} unread update{unreadCount === 1 ? '' : 's'}. Private answers and phone numbers are never included.
          </p>
        </div>
        {unreadCount > 0 && (
          <button type="button" onClick={markAllRead} className="btn-secondary text-xs">
            <CheckCheck size={14} /> Mark all read
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="bento py-10 text-center text-sm text-slate-500">
          No notifications yet. Activity updates for reports, matches, claims, and QR handovers appear here.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div
              key={n.id}
              className={`bento flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between ${
                !n.read ? 'border-amber-300 bg-amber-50/30' : ''
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge text={n.type} tone={!n.read ? 'warning' : 'neutral'} />
                  {!n.read && (
                    <span className="h-2 w-2 rounded-full bg-amber-500" aria-label="Unread" />
                  )}
                  <span className="text-[10px] text-slate-400">{n.createdAt}</span>
                </div>
                <h2 className="text-sm font-semibold text-navy">{n.title}</h2>
                <p className="text-xs text-slate-600">{n.body}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {n.actionUrl && (
                  <Link href={n.actionUrl} className="btn py-1.5 text-xs">
                    Open
                  </Link>
                )}
                {!n.read && (
                  <button
                    type="button"
                    disabled={busyId === n.id}
                    onClick={() => markRead(n.id)}
                    className="btn-secondary py-1.5 text-xs"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
