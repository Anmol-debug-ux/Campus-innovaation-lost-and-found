import { z } from 'zod';
import { ALL_ADMIN_PERMISSIONS } from '@/config/constants';
import { ITEM_CATEGORIES } from '@/types';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password must not exceed 128 characters.')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
  .regex(/[0-9]/, 'Password must contain at least one number.');

const e164PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, 'Phone number must be in E.164 format (e.g., +919876543210).');

export const studentLoginSchema = z.object({
  rollNumber: z.string().trim().min(3).max(32),
  password: z.string().min(1).max(128),
  appCheckToken: z.string().optional(),
});

export const studentRegisterRequestSchema = z.object({
  rollNumber: z.string().trim().min(3).max(32),
  fullName: z.string().trim().min(2).max(100),
  department: z.string().trim().min(2).max(60),
  batchYear: z.coerce.number().int().min(2000).max(2040),
  phoneE164: e164PhoneSchema,
  password: passwordSchema,
  evidencePath: z.string().trim().max(260).optional(),
});

export const visitorRegisterSchema = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  password: passwordSchema,
  displayName: z.string().trim().min(2).max(100),
});

export const sessionCreateSchema = z.object({
  idToken: z.string().min(20),
});

export const otpSendSchema = z.object({
  challengeId: z.string().trim().min(8).max(128).optional(),
  phoneE164: e164PhoneSchema.optional(),
});

export const otpVerifySchema = z
  .object({
    challengeId: z.string().trim().min(8).max(128),
    phoneIdToken: z.string().min(20).optional(),
    code: z.string().regex(/^\d{6}$/, 'OTP code must be 6 digits.').optional(),
  })
  .refine((v) => Boolean(v.phoneIdToken || v.code), {
    message: 'Either phoneIdToken or a 6-digit OTP code is required.',
  });

export const recoveryRequestSchema = z.object({
  accountType: z.enum(['student', 'visitor']),
  identifier: z.string().trim().min(3).max(254),
});

export const recoveryConfirmSchema = z.object({
  recoveryToken: z.string().min(16).max(256),
  phoneIdToken: z.string().min(20).optional(),
  newPassword: passwordSchema,
});

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(100).optional(),
    notificationPrefs: z
      .object({
        inApp: z.boolean(),
        push: z.boolean(),
        email: z.boolean(),
        matches: z.boolean(),
        claims: z.boolean(),
      })
      .partial()
      .optional(),
  })
  .strict();

export const fcmTokenSchema = z.object({
  token: z.string().trim().min(20).max(512),
  action: z.enum(['register', 'remove']).default('register'),
});

export const uploadPrepareSchema = z.object({
  purpose: z.enum(['item_photo', 'claim_evidence', 'registration_id']),
  contentType: z.string().trim().min(3).max(100),
  sizeBytes: z.coerce.number().int().positive(),
  entityId: z.string().trim().min(1).max(128).optional(),
});

export const uploadFinalizeSchema = z.object({
  storagePath: z.string().trim().min(5).max(300),
  purpose: z.enum(['item_photo', 'claim_evidence', 'registration_id']),
});

export const adminCreateStudentSchema = z.object({
  rollNumber: z.string().trim().min(3).max(32),
  fullName: z.string().trim().min(2).max(100),
  department: z.string().trim().min(2).max(60),
  batchYear: z.coerce.number().int().min(2000).max(2040),
  phoneE164: e164PhoneSchema.optional(),
  temporaryPassword: passwordSchema.optional(),
  markVerified: z.boolean().optional(),
});

export const adminUserStatusSchema = z.object({
  status: z.enum(['active', 'disabled']),
  reason: z.string().trim().min(3).max(300).optional(),
});

export const adminReviewRegistrationSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(500).optional(),
});

export const adminModerateItemSchema = z.object({
  decision: z.enum(['approve', 'reject', 'flag', 'archive']),
  note: z.string().trim().max(500).optional(),
});

export const adminClaimDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject', 'needs_info']),
  note: z.string().trim().max(500).optional(),
  handover: z
    .object({
      meetingSpotLabel: z.string().trim().min(3).max(160),
      meetingGeo: z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      }),
      scheduledWindowStart: z.string().datetime(),
      scheduledWindowEnd: z.string().datetime(),
    })
    .optional(),
});

export const adminResolveAbuseSchema = z.object({
  status: z.enum(['triaging', 'resolved', 'dismissed']),
  resolutionNote: z.string().trim().max(500).optional(),
  addStrikeToUserUid: z.string().trim().min(1).max(128).optional(),
});

export const adminPermissionSchema = z.enum(
  ALL_ADMIN_PERMISSIONS as unknown as [string, ...string[]]
);

export const grantAdminSchema = z.object({
  uid: z.string().trim().min(1).max(128),
  permissions: z.array(adminPermissionSchema).min(1),
});

export const updateAdminPermissionsSchema = z.object({
  permissions: z.array(adminPermissionSchema).min(1),
});

export const itemGeoSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const itemPhotoSchema = z.object({
  url: z
    .string()
    .trim()
    .max(500)
    .refine(
      (u) =>
        u.startsWith('/api/uploads/photo/') ||
        u.startsWith('https://firebasestorage.googleapis.com/') ||
        u.startsWith('https://storage.googleapis.com/'),
      'Photo URL must be a verified LostLink upload.'
    ),
  storagePath: z.string().trim().min(3).max(300),
  alt: z.string().trim().max(120).default('Uploaded item photograph'),
});

export const createItemSchema = z.object({
  kind: z.enum(['lost', 'found']),
  name: z.string().trim().min(3).max(100),
  category: z.enum(ITEM_CATEGORIES),
  publicDescription: z.string().trim().min(10).max(1000),
  photos: z.array(itemPhotoSchema).max(3).optional(),
  campusLocationId: z.string().trim().min(2).max(64),
  exactGeo: itemGeoSchema.nullable().optional(),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.'),
  eventTimeExact: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Use HH:mm format.')
    .nullable()
    .optional(),
  attributes: z
    .object({
      color: z.string().trim().max(40).optional(),
      brand: z.string().trim().max(60).optional(),
      material: z.string().trim().max(40).optional(),
    })
    .optional(),
  condition: z.enum(['new', 'good', 'fair', 'damaged']).nullable().optional(),
  isHighValue: z.boolean().optional(),
  identifyingDetails: z.string().trim().min(5).max(1000),
  verificationPrompts: z.array(z.string().trim().min(3).max(200)).max(5).optional(),
  verificationQuestion: z.string().trim().min(8).max(200).optional(),
  verificationAnswer: z.string().trim().min(2).max(100).optional(),
  custodyType: z
    .enum(['with_finder', 'department_office', 'security_desk', 'lost_found_office'])
    .nullable()
    .optional(),
  custodyLocationNote: z.string().trim().max(250).nullable().optional(),
  contactPreference: z.enum(['in_app', 'email', 'phone']).optional(),
});

export const updateVerificationSchema = z.object({
  verificationQuestion: z.string().trim().min(8).max(200),
  verificationAnswer: z.string().trim().min(2).max(100),
});

export const verifyClaimAnswerSchema = z.object({
  answer: z.string().trim().min(1).max(120),
});

export const createClaimSchema = z.object({
  itemId: z.string().trim().min(1).max(128),
  relatedLostItemId: z.string().trim().min(1).max(128).nullable().optional(),
  verificationAnswer: z.string().trim().min(1).max(120).optional(),
  answers: z
    .array(
      z.object({
        prompt: z.string().trim().min(1).max(250),
        answer: z.string().trim().min(1).max(1000),
      })
    )
    .min(1)
    .max(10),
  evidencePaths: z.array(z.string().trim().max(300)).max(5).optional(),
});

export const createAbuseReportSchema = z.object({
  targetType: z.enum(['item', 'claim', 'user', 'message']),
  targetId: z.string().trim().min(1).max(128),
  reason: z.enum([
    'spam',
    'fake_listing',
    'harassment',
    'privacy_leak',
    'suspicious_claim',
    'inappropriate_content',
    'other',
  ]),
  details: z.string().trim().min(10).max(1000),
});
