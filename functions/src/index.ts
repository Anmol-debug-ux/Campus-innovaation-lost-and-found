import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';

initializeApp();
const db = getFirestore();

/**
 * Alerts when an abuse report is filed so moderators can triage promptly.
 */
export const onAbuseReportCreated = onDocumentCreated(
  { document: 'abuseReports/{reportId}', region: 'asia-south1' },
  async (event) => {
    const data = event.data?.data();
    if (!data) return;

    await db.collection('auditLogs').add({
      actorUid: data.reporterUid ?? null,
      actorRole: 'system',
      action: 'abuse.resolved',
      severity: 'warning',
      targetType: 'abuse_report',
      targetId: event.params.reportId,
      ipHash: null,
      userAgentSummary: 'cloud-function-v2',
      diffSummary: { event: 'abuse_report_opened', reason: data.reason ?? 'unknown' },
      requestId: event.id,
      createdAt: new Date().toISOString(),
    });
  }
);

/**
 * Daily hygiene job purging expired OTP challenges and used recovery tokens.
 */
export const cleanupExpiredAuthChallenges = onSchedule(
  { schedule: 'every 24 hours', region: 'asia-south1' },
  async () => {
    const now = Date.now();
    for (const col of ['otpChallenges', 'recoveryTokens']) {
      const snap = await db.collection(col).where('expiresAtMs', '<=', now).limit(200).get();
      if (snap.empty) continue;
      const batch = db.batch();
      snap.docs.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }
  }
);
