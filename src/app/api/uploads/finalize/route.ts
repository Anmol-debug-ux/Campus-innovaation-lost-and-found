import { getAdminStorage } from '@/lib/firebase/admin';
import { uploadFinalizeSchema } from '@/lib/validation/schemas';
import { requireVerifiedUser } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import {
  detectMagicMime,
  validateUploadMetadata,
  verifyUploadPathMatchesPurpose,
} from '@/server/security/uploadValidation';

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireVerifiedUser(request);
    const parsed = uploadFinalizeSchema.parse(await request.json());

    if (!verifyUploadPathMatchesPurpose(parsed.storagePath, parsed.purpose)) {
      throw new AppError('UPLOAD_INVALID', 'Invalid storage path for this upload purpose.');
    }

    const file = getAdminStorage().bucket().file(parsed.storagePath);
    const [exists] = await file.exists();
    if (!exists) {
      throw new AppError('NOT_FOUND', 'Uploaded file was not found in Storage.');
    }

    const [metadata] = await file.getMetadata();
    const ownerUid = metadata.metadata?.ownerUid;
    if (
      ownerUid &&
      ownerUid !== session.uid &&
      session.role !== 'admin' &&
      session.role !== 'super_admin'
    ) {
      throw new AppError('FORBIDDEN', 'You do not own this uploaded file.');
    }

    const sizeBytes = Number(metadata.size ?? 0);
    const [headerBytes] = await file.download({ start: 0, end: 15 });
    const detectedMime = detectMagicMime(new Uint8Array(headerBytes));

    if (!detectedMime) {
      await file.delete().catch(() => undefined);
      throw new AppError(
        'UPLOAD_INVALID',
        'File signature did not match an allowed image/PDF format and was removed.'
      );
    }

    validateUploadMetadata({
      purpose: parsed.purpose,
      contentType: detectedMime,
      sizeBytes,
    });

    return okResponse(
      {
        storagePath: parsed.storagePath,
        contentType: detectedMime,
        sizeBytes,
        verified: true,
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
