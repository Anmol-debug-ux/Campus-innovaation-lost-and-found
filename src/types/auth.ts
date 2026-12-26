import type { AuditMetadata, TimestampISO } from './common';
import type { NotificationPreferences } from './notification';

export type UserRole = 'visitor' | 'student' | 'admin' | 'super_admin';

export type AccountStatus =
  | 'active'
  | 'pending_verification'
  | 'pending_otp'
  | 'disabled'
  | 'deleted';

export type AdminPermission =
  | 'users:read'
  | 'users:manage_students'
  | 'users:disable'
  | 'users:delete'
  | 'registrations:review'
  | 'items:moderate'
  | 'claims:review'
  | 'abuse:manage';

export interface CustomClaims {
  role: UserRole;
  verified: boolean;
  phoneVerified: boolean;
  permissions?: AdminPermission[];
}

export interface StudentMeta {
  rollHmac: string;
  rollMasked: string;
  department: string;
  batchYear: number;
}

export interface AdminMeta {
  permissions: AdminPermission[];
  assignedBy: string;
  assignedAt: TimestampISO;
}

/** Safe client-facing user profile (never exposes raw roll number or internal email). */
export interface UserProfile extends AuditMetadata {
  uid: string;
  role: UserRole;
  accountStatus: AccountStatus;
  displayName: string;
  email: string | null;
  emailVerified: boolean;
  phoneLast4: string | null;
  phoneVerified: boolean;
  studentMeta: Omit<StudentMeta, 'rollHmac'> | null;
  adminMeta: AdminMeta | null;
  notificationPrefs: NotificationPreferences;
  lastLoginAt: TimestampISO | null;
}

export interface StudentLoginInput {
  rollNumber: string;
  password: string;
  appCheckToken?: string;
}

export interface StudentLoginResult {
  user: UserProfile;
  requiresOtp: boolean;
  otpChallengeId?: string;
  customToken?: string;
}

export interface StudentRegisterRequestInput {
  rollNumber: string;
  fullName: string;
  department: string;
  batchYear: number;
  phoneE164: string;
  password: string;
  evidencePath?: string;
}

export interface VisitorRegisterInput {
  email: string;
  password: string;
  displayName: string;
}

export interface OtpVerifyInput {
  challengeId: string;
  phoneIdToken?: string;
  code?: string;
}

export interface RecoveryRequestInput {
  accountType: 'student' | 'visitor';
  identifier: string;
}

export interface RecoveryConfirmInput {
  recoveryToken: string;
  phoneIdToken?: string;
  newPassword: string;
}

export type RegistrationRequestStatus = 'pending' | 'approved' | 'rejected';

export interface RegistrationRequest {
  id: string;
  rollNumberMasked: string;
  fullName: string;
  department: string;
  batchYear: number;
  phoneLast4: string;
  evidencePath: string | null;
  status: RegistrationRequestStatus;
  reviewedByUid: string | null;
  reviewNote: string | null;
  createdAt: TimestampISO;
  reviewedAt: TimestampISO | null;
}

export interface CreateStudentAccountInput {
  rollNumber: string;
  fullName: string;
  department: string;
  batchYear: number;
  phoneE164?: string;
  temporaryPassword?: string;
}

export interface GrantAdminInput {
  uid: string;
  permissions: AdminPermission[];
}
