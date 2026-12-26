import type { AdminPermission, NotificationPreferences, UserRole } from '@/types';

export const APP_VERSION = '0.2.0';

export const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  'users:read',
  'users:manage_students',
  'users:disable',
  'users:delete',
  'registrations:review',
  'items:moderate',
  'claims:review',
  'abuse:manage',
] as const;

export const DEFAULT_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  'users:read',
  'registrations:review',
  'items:moderate',
  'claims:review',
  'abuse:manage',
] as const;

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  inApp: true,
  push: false,
  email: true,
  matches: true,
  claims: true,
};

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export const ALLOWED_EVIDENCE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const MAX_FCM_TOKENS_PER_USER = 5;
export const SUSPICIOUS_CLAIM_FLAG_THRESHOLD = 40;
export const MAX_PAGE_SIZE = 50;
export const DEFAULT_PAGE_SIZE = 20;

export const RATE_LIMIT_POLICIES = {
  studentLoginIp: { max: 30, windowSeconds: 60 },
  studentLoginRoll: { max: 15, windowSeconds: 2 * 60 },
  registerIp: { max: 20, windowSeconds: 60 * 60 },
  sessionCreateIp: { max: 30, windowSeconds: 60 },
  otpSendUser: { max: 5, windowSeconds: 10 * 60 },
  otpVerifyUser: { max: 10, windowSeconds: 10 * 60 },
  recoveryRequestIp: { max: 10, windowSeconds: 15 * 60 },
  recoveryConfirmIp: { max: 10, windowSeconds: 15 * 60 },
  logoutUser: { max: 30, windowSeconds: 60 },
  abuseReportUser: { max: 10, windowSeconds: 60 * 60 },
  uploadPrepareUser: { max: 30, windowSeconds: 60 * 60 },
} as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  visitor: 'Visitor',
  student: 'Student',
  admin: 'Admin',
  super_admin: 'Super Admin',
};

export function isAdminRole(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}
