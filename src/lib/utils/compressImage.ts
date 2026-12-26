/**
 * Compresses an uploaded image client-side using HTMLCanvasElement so photos upload
 * quickly on campus mobile networks and fit comfortably inside LostLink's free-tier store.
 */
export async function compressImageForUpload(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<File> {
  const maxDim = options?.maxDimension ?? 960;
  const quality = options?.quality ?? 0.78;

  if (typeof window === 'undefined' || !file.type.startsWith('image/')) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected image.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, width, height);

    // Encode to JPEG for universal compatibility & crisp compression.
    const mime = 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, mime, quality)
    );
    if (!blob) return file;

    // If still above 450 KB, re-encode slightly more aggressively.
    const finalBlob =
      blob.size > 450_000
        ? (await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.58))) ?? blob
        : blob;

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'item-photo';
    return new File([finalBlob], `${baseName}.jpg`, { type: mime });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
