import type { TimestampISO } from './common';

export type NotificationType =
  | 'item_submitted_admin'
  | 'item_approved'
  | 'item_rejected'
  | 'match_suggested'
  | 'claim_received'
  | 'claim_status_updated'
  | 'claim_message'
  | 'verification_passed'
  | 'verification_failed'
  | 'manual_review_required'
  | 'qr_generated'
  | 'handover_scheduled'
  | 'handover_confirmed'
  | 'item_returned'
  | 'reminder'
  | 'registration_reviewed'
  | 'security_alert'
  | 'abuse_update';

export type NotificationChannel = 'in_app' | 'push' | 'email';

export interface NotificationPreferences {
  inApp: boolean;
  push: boolean;
  email: boolean;
  matches: boolean;
  claims: boolean;
}

export interface NotificationRecord {
  id: string;
  recipientUid: string;
  type: NotificationType;
  title: string;
  body: string;
  actionUrl: string | null;
  read: boolean;
  channels: NotificationChannel[];
  entityRef: {
    type: 'item' | 'claim' | 'match' | 'handover' | 'registration' | 'account';
    id: string;
  } | null;
  createdAt: TimestampISO;
  readAt: TimestampISO | null;
}

export interface PushSubscriptionDTO {
  token: string;
  deviceLabel?: string;
}
