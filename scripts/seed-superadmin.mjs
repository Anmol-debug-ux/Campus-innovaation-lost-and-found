/**
 * Reusable, zero-secret Super Admin provisioning script for LostLink.
 *
 * Usage (PowerShell):
 *   $env:SUPERADMIN_ROLL_NUMBER="<roll-number>"
 *   $env:SUPERADMIN_NAME="Your Name"
 *   $env:SUPERADMIN_PASSWORD="<strong-password>"
 *   node --env-file=.env.local scripts/seed-superadmin.mjs
 *
 * Never hardcode passwords, roll numbers, or service-account keys in this file.
 */
import crypto from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const required = [
  'FIREBASE_PROJECT_ID',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
  'INTERNAL_HMAC_SECRET',
  'SUPERADMIN_ROLL_NUMBER',
  'SUPERADMIN_NAME',
  'SUPERADMIN_PASSWORD',
];

const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const projectId = process.env.FIREBASE_PROJECT_ID;
if (projectId === 'attendly-d2b67' || projectId === 'mantrastra-assessment-portal') {
  console.error(`Refusing to run against protected unrelated project: ${projectId}`);
  process.exit(1);
}

const rollRaw = process.env.SUPERADMIN_ROLL_NUMBER;
const normalizedRoll = rollRaw.trim().toUpperCase().replace(/[\s-]+/g, '');
const hmacSecret = process.env.INTERNAL_HMAC_SECRET;
const domain = process.env.STUDENT_AUTH_INTERNAL_DOMAIN || 'students.lostlink.internal';
const rollHmac = crypto.createHmac('sha256', hmacSecret).update(normalizedRoll).digest('hex');
const rollMasked =
  normalizedRoll.length > 7
    ? `${normalizedRoll.slice(0, 4)}***${normalizedRoll.slice(-3)}`
    : '***';
const internalEmail = `s_${rollHmac.slice(0, 24)}@${domain}`;
const displayName = process.env.SUPERADMIN_NAME.trim();
const password = process.env.SUPERADMIN_PASSWORD;

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    }),
  });
}

const auth = getAuth();
const db = getFirestore();
const now = new Date().toISOString();

let userRecord;
try {
  userRecord = await auth.getUserByEmail(internalEmail);
  userRecord = await auth.updateUser(userRecord.uid, {
    displayName,
    password,
    emailVerified: true,
    disabled: false,
  });
  console.log(`Updated existing Super Admin Auth user: ${userRecord.uid}`);
} catch (err) {
  if (err && typeof err === 'object' && 'code' in err && err.code === 'auth/user-not-found') {
    userRecord = await auth.createUser({
      email: internalEmail,
      password,
      displayName,
      emailVerified: true,
    });
    console.log(`Created new Super Admin Auth user: ${userRecord.uid}`);
  } else {
    throw err;
  }
}

await auth.setCustomUserClaims(userRecord.uid, {
  role: 'super_admin',
  verified: true,
  phoneVerified: true,
});

const batch = db.batch();
batch.set(db.collection('rollNumberDirectory').doc(rollHmac), {
  rollHmac,
  uid: userRecord.uid,
  internalEmail,
  status: 'active',
  createdAt: now,
  updatedAt: now,
});
batch.set(
  db.collection('users').doc(userRecord.uid),
  {
    uid: userRecord.uid,
    role: 'super_admin',
    accountStatus: 'active',
    displayName,
    email: null,
    emailVerified: false,
    phoneE164: null,
    phoneLast4: null,
    phoneVerified: true,
    studentMeta: {
      rollHmac,
      rollMasked,
      department: 'ADMIN',
      batchYear: new Date().getFullYear(),
    },
    adminMeta: {
      permissions: [],
      assignedBy: 'bootstrap-script',
      assignedAt: now,
    },
    notificationPrefs: {
      inApp: true,
      push: false,
      email: true,
      matches: true,
      claims: true,
    },
    fcmTokens: [],
    strikeCount: 0,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  },
  { merge: true }
);
await batch.commit();

console.log(`Super Admin ready for project "${projectId}" (uid=${userRecord.uid}, roll=${rollMasked}).`);
