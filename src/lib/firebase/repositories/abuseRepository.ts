import 'server-only';
import { getAdminDb } from '@/lib/firebase/admin';
import type { AbuseReport, CreateAbuseReportInput } from '@/types';

export async function createAbuseReport(
  input: CreateAbuseReportInput,
  reporterUid: string
): Promise<AbuseReport> {
  const db = getAdminDb();
  const ref = db.collection('abuseReports').doc();
  const now = new Date().toISOString();

  const record: AbuseReport = {
    id: ref.id,
    targetType: input.targetType,
    targetId: input.targetId,
    reporterUid,
    reason: input.reason,
    details: input.details.trim(),
    status: 'open',
    handledByUid: null,
    resolutionNote: null,
    createdAt: now,
    resolvedAt: null,
  };

  await ref.set(record);
  return record;
}
