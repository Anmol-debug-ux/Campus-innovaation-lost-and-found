import { z } from 'zod';

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_CAMPUS_NAME: z
    .string()
    .default('Madan Mohan Malaviya University of Technology'),
  NEXT_PUBLIC_CAMPUS_SHORT_NAME: z.string().default('MMMUT Gorakhpur'),
  NEXT_PUBLIC_CAMPUS_LAT: z.coerce.number().min(-90).max(90).default(26.7306),
  NEXT_PUBLIC_CAMPUS_LNG: z.coerce.number().min(-180).max(180).default(83.4333),
  NEXT_PUBLIC_CAMPUS_DEFAULT_ZOOM: z.coerce.number().int().min(10).max(20).default(16),
  NEXT_PUBLIC_ENABLE_3D_MAP: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  NEXT_PUBLIC_FIREBASE_API_KEY: z.string().optional().default(''),
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: z.string().optional().default(''),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.string().optional().default(''),
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: z.string().optional().default(''),
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: z.string().optional().default(''),
  NEXT_PUBLIC_FIREBASE_APP_ID: z.string().optional().default(''),
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: z.string().optional().default(''),
  NEXT_PUBLIC_FIREBASE_VAPID_KEY: z.string().optional().default(''),
  NEXT_PUBLIC_APP_CHECK_SITE_KEY: z.string().optional().default(''),
  NEXT_PUBLIC_APP_CHECK_DEBUG_TOKEN: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: z.string().optional().default(''),
  NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID: z.string().optional().default(''),
});

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FIREBASE_PROJECT_ID: z.string().optional().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().optional().default(''),
  FIREBASE_PRIVATE_KEY: z.string().optional().default(''),
  FIREBASE_WEB_API_KEY: z.string().optional().default(''),
  SESSION_COOKIE_NAME: z.string().min(1).default('lostlink_session'),
  SESSION_COOKIE_MAX_AGE_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(5 * 24 * 60 * 60 * 1000),
  INTERNAL_HMAC_SECRET: z.string().optional().default(''),
  STUDENT_AUTH_INTERNAL_DOMAIN: z.string().min(3).default('students.lostlink.internal'),
  STUDENT_ROLL_NUMBER_REGEX: z.string().min(1).default('^[A-Z0-9]{6,15}$'),
  OTP_PROVIDER: z.enum(['firebase', 'disabled']).default('firebase'),
  OTP_HASH_PEPPER: z.string().optional().default(''),
  UPSTASH_REDIS_REST_URL: z.string().optional().default(''),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional().default(''),
  RATE_LIMIT_ENABLED: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  ENABLE_EMULATORS: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  ENABLE_AI_MATCHING: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Safe client-visible configuration (never reads server-only secrets). */
export function getPublicEnv(): PublicEnv {
  return publicEnvSchema.parse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_CAMPUS_NAME: process.env.NEXT_PUBLIC_CAMPUS_NAME,
    NEXT_PUBLIC_CAMPUS_SHORT_NAME: process.env.NEXT_PUBLIC_CAMPUS_SHORT_NAME,
    NEXT_PUBLIC_CAMPUS_LAT: process.env.NEXT_PUBLIC_CAMPUS_LAT,
    NEXT_PUBLIC_CAMPUS_LNG: process.env.NEXT_PUBLIC_CAMPUS_LNG,
    NEXT_PUBLIC_CAMPUS_DEFAULT_ZOOM: process.env.NEXT_PUBLIC_CAMPUS_DEFAULT_ZOOM,
    NEXT_PUBLIC_ENABLE_3D_MAP: process.env.NEXT_PUBLIC_ENABLE_3D_MAP,
    NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    NEXT_PUBLIC_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
    NEXT_PUBLIC_FIREBASE_VAPID_KEY: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
    NEXT_PUBLIC_APP_CHECK_SITE_KEY: process.env.NEXT_PUBLIC_APP_CHECK_SITE_KEY,
    NEXT_PUBLIC_APP_CHECK_DEBUG_TOKEN: process.env.NEXT_PUBLIC_APP_CHECK_DEBUG_TOKEN,
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
    NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID: process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID,
  });
}

/** Server-only configuration parsed lazily so builds succeed before secrets are set. */
export function getServerEnv(): ServerEnv {
  return serverEnvSchema.parse(process.env);
}

export function isFirebaseClientConfigured(): boolean {
  const env = getPublicEnv();
  return Boolean(
    env.NEXT_PUBLIC_FIREBASE_API_KEY &&
      env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
      env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
      env.NEXT_PUBLIC_FIREBASE_APP_ID
  );
}

export function isFirebaseAdminConfigured(): boolean {
  const env = getServerEnv();
  if (env.ENABLE_EMULATORS && env.FIREBASE_PROJECT_ID) {
    return true;
  }
  return Boolean(
    env.FIREBASE_PROJECT_ID &&
      env.FIREBASE_CLIENT_EMAIL &&
      env.FIREBASE_PRIVATE_KEY
  );
}
