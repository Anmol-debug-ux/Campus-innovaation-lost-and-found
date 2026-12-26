import 'server-only';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAppCheck, type AppCheck } from 'firebase-admin/app-check';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { getStorage, type Storage } from 'firebase-admin/storage';
import { getServerEnv, isFirebaseAdminConfigured } from '@/config/env';
import { AppError } from '@/server/security/errors';

let cachedAdminApp: App | null = null;

export function isAdminReady(): boolean {
  return isFirebaseAdminConfigured();
}

export function getAdminApp(): App {
  if (cachedAdminApp) return cachedAdminApp;

  const existing = getApps()[0];
  if (existing) {
    cachedAdminApp = existing;
    return cachedAdminApp;
  }

  const env = getServerEnv();
  if (!isFirebaseAdminConfigured()) {
    throw new AppError(
      'INTERNAL_ERROR',
      'Firebase Admin SDK is not configured. Connect a dedicated LostLink Firebase project in environment variables.',
      { status: 503 }
    );
  }

  if (env.ENABLE_EMULATORS) {
    cachedAdminApp = initializeApp({ projectId: env.FIREBASE_PROJECT_ID });
    return cachedAdminApp;
  }

  cachedAdminApp = initializeApp({
    credential: cert({
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    }),
    storageBucket:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
      `${env.FIREBASE_PROJECT_ID}.firebasestorage.app`,
  });

  return cachedAdminApp;
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminDb(): Firestore {
  return getFirestore(getAdminApp());
}

export function getAdminStorage(): Storage {
  return getStorage(getAdminApp());
}

export function getAdminMessaging(): Messaging {
  return getMessaging(getAdminApp());
}

export function getAdminAppCheck(): AppCheck {
  return getAppCheck(getAdminApp());
}
