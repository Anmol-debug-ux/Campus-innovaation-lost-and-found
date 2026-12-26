'use client';

import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from 'firebase/app-check';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';
import { getStorage, connectStorageEmulator, type FirebaseStorage } from 'firebase/storage';
import { getPublicEnv, isFirebaseClientConfigured } from '@/config/env';

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedStorage: FirebaseStorage | null = null;
let cachedAppCheck: AppCheck | null = null;
let emulatorsConnected = false;

export function getFirebaseClientApp(): FirebaseApp | null {
  if (typeof window === 'undefined') return null;
  if (!isFirebaseClientConfigured()) return null;
  if (cachedApp) return cachedApp;

  const existing = getApps()[0];
  if (existing) {
    cachedApp = existing;
    return cachedApp;
  }

  const env = getPublicEnv();
  cachedApp = initializeApp({
    apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.NEXT_PUBLIC_FIREBASE_APP_ID,
    measurementId: env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || undefined,
  });

  if (env.NEXT_PUBLIC_APP_CHECK_SITE_KEY && !cachedAppCheck) {
    cachedAppCheck = initializeAppCheck(cachedApp, {
      provider: new ReCaptchaV3Provider(env.NEXT_PUBLIC_APP_CHECK_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  }

  return cachedApp;
}

export function getFirebaseClientAuth(): Auth | null {
  const app = getFirebaseClientApp();
  if (!app) return null;
  if (!cachedAuth) {
    cachedAuth = getAuth(app);
    connectDevEmulatorsIfNeeded();
  }
  return cachedAuth;
}

export function getFirebaseClientDb(): Firestore | null {
  const app = getFirebaseClientApp();
  if (!app) return null;
  if (!cachedDb) {
    cachedDb = getFirestore(app);
    connectDevEmulatorsIfNeeded();
  }
  return cachedDb;
}

export function getFirebaseClientStorage(): FirebaseStorage | null {
  const app = getFirebaseClientApp();
  if (!app) return null;
  if (!cachedStorage) {
    cachedStorage = getStorage(app);
    connectDevEmulatorsIfNeeded();
  }
  return cachedStorage;
}

function connectDevEmulatorsIfNeeded(): void {
  if (emulatorsConnected || typeof window === 'undefined') return;
  if (process.env.NEXT_PUBLIC_ENABLE_EMULATORS !== 'true') return;
  if (cachedAuth) connectAuthEmulator(cachedAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
  if (cachedDb) connectFirestoreEmulator(cachedDb, '127.0.0.1', 8080);
  if (cachedStorage) connectStorageEmulator(cachedStorage, '127.0.0.1', 9199);
  emulatorsConnected = true;
}
