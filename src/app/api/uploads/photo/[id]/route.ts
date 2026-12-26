import { NextResponse } from 'next/server';
import { getAdminDb, isAdminReady } from '@/lib/firebase/admin';

const PHOTO_ID_RE = /^[a-zA-Z0-9_-]{10,64}$/;
const ALLOWED_SERVE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!PHOTO_ID_RE.test(id) || !isAdminReady()) {
    return new NextResponse('Not found', { status: 404 });
  }

  try {
    const snap = await getAdminDb().collection('itemPhotos').doc(id).get();
    if (!snap.exists) {
      return new NextResponse('Not found', { status: 404 });
    }

    const data = snap.data() as { contentType?: string; dataBase64?: string };
    if (!data.dataBase64 || !data.contentType || !ALLOWED_SERVE_MIME.has(data.contentType)) {
      return new NextResponse('Not found', { status: 404 });
    }

    const buffer = Buffer.from(data.dataBase64, 'base64');
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': data.contentType,
        'Content-Length': String(buffer.byteLength),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new NextResponse('Error loading photo', { status: 500 });
  }
}
