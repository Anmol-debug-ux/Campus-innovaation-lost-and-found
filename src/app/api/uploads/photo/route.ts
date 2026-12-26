import crypto from 'node:crypto';
import { RATE_LIMIT_POLICIES } from '@/config/constants';
import { getAdminDb } from '@/lib/firebase/admin';
import { requireVerifiedUser } from '@/server/auth/session';
import { errorResponse, makeRequestId, okResponse } from '@/server/security/apiResponse';
import { enforceSameOrigin } from '@/server/security/csrf';
import { AppError } from '@/server/security/errors';
import { enforceRateLimit } from '@/server/security/rateLimit';
import { detectMagicMime, validateUploadMetadata } from '@/server/security/uploadValidation';
import type { ItemPhoto } from '@/types';

const MAX_INLINE_PHOTO_BYTES = 600_000; // 600 KB binary (~800 KB base64, well below Firestore 1 MB cap)

export async function POST(request: Request) {
  const requestId = makeRequestId();
  try {
    enforceSameOrigin(request);
    const session = await requireVerifiedUser(request);
    await enforceRateLimit('upload_photo', session.uid, RATE_LIMIT_POLICIES.uploadPrepareUser);

    const formData = await request.formData();
    const rawFile = formData.get('file');
    const altRaw = String(formData.get('alt') ?? 'Uploaded item photograph')
      .trim()
      .slice(0, 120);

    if (!(rawFile instanceof File)) {
      throw new AppError('UPLOAD_INVALID', 'Please attach an image file.');
    }

    if (rawFile.size <= 0 || rawFile.size > MAX_INLINE_PHOTO_BYTES) {
      throw new AppError(
        'UPLOAD_INVALID',
        'Compressed image must be 600 KB or smaller. Try a smaller photo.'
      );
    }

    const bytes = new Uint8Array(await rawFile.arrayBuffer());
    const detectedMime = detectMagicMime(bytes);
    if (!detectedMime || !detectedMime.startsWith('image/')) {
      throw new AppError(
        'UPLOAD_INVALID',
        'Only valid JPEG, PNG, or WebP images are allowed.'
      );
    }

    validateUploadMetadata({
      purpose: 'item_photo',
      contentType: detectedMime,
      sizeBytes: bytes.byteLength,
    });

    const photoId = `ph_${crypto.randomBytes(12).toString('hex')}`;
    const storagePath = `itemPhotos/${photoId}`;
    const now = new Date().toISOString();

    await getAdminDb()
      .collection('itemPhotos')
      .doc(photoId)
      .set({
        id: photoId,
        ownerUid: session.uid,
        contentType: detectedMime,
        dataBase64: Buffer.from(bytes).toString('base64'),
        sizeBytes: bytes.byteLength,
        createdAt: now,
      });

    const photo: ItemPhoto = {
      url: `/api/uploads/photo/${photoId}`,
      storagePath,
      alt: altRaw || 'Uploaded item photograph',
    };

    return okResponse({ photo }, { status: 201, requestId });
  } catch (err) {
    return errorResponse(err, requestId);
  }
}
