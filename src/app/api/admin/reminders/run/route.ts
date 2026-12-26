import { writeAuditLog } from '@/server/audit/logger';
import { requireAdminPermission } from '@/server/auth/session';
import { runAutomatedReminders } from '@/server/services/reminders';
import {
  errorResponse,
  getClientIp,
  makeRequestId,
  okResponse,
} from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireAdminPermission('items:moderate', request);
    const summary = await runAutomatedReminders();

    await writeAuditLog({
      actorUid: session.uid,
      actorRole: session.role,
      action: 'reminder.sent',
      severity: 'info',
      targetType: 'system',
      ip: getClientIp(request),
      diffSummary: summary as unknown as Record<string, unknown>,
      requestId,
    });

    return okResponse(summary, { requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
