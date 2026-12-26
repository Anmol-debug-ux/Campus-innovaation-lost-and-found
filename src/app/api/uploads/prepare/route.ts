import { MAX_UPLOAD_BYTES, RATE_LIMIT_POLICIES } from '@/config/constants';
import { uploadPrepareSchema } from '@/lib/validation/schemas';
import { requireVerifiedUser } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { enforceRateLimit } from '@/server/security/rateLimit';
import {
  buildSafeStoragePath,
  validateUploadMetadata,
} from '@/server/security/uploadValidation';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireVerifiedUser(request);
    await enforceRateLimit('upload_prepare', session.uid, RATE_LIMIT_POLICIES.uploadPrepareUser);

    const parsed = uploadPrepareSchema.parse(await request.json());
    const { extension, sanitizedMime } = validateUploadMetadata({
      purpose: parsed.purpose,
      contentType: parsed.contentType,
      sizeBytes: parsed.sizeBytes,
    });

    const entityId = parsed.entityId || session.uid;
    const storagePath = buildSafeStoragePath({
      purpose: parsed.purpose,
      entityId,
      extension,
    });

    return okResponse(
      {
        storagePath,
        contentType: sanitizedMime,
        maxBytes: MAX_UPLOAD_BYTES,
        requiredMetadata: { ownerUid: session.uid },
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
