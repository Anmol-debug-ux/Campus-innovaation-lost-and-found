'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import jsQR from 'jsqr';
import { Camera, CheckCircle2, ImageUp, QrCode, ShieldCheck, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui';

interface ScanPreview {
  claimId: string;
  itemId: string;
  reportCode: string | null;
  itemName: string;
  category: string;
  locationLabel: string;
  photoUrl: string | null;
  claimantDisplayName: string;
  expiresAt: string;
}

export function QrScannerClient() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [scanning, setScanning] = useState(false);
  const [manualPayload, setManualPayload] = useState('');
  const [qrPayload, setQrPayload] = useState<string | null>(null);
  const [preview, setPreview] = useState<ScanPreview | null>(null);
  const [physicalConfirmed, setPhysicalConfirmed] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const validateToken = useCallback(async (payload: string) => {
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    setPreview(null);
    setCompleted(false);
    setPhysicalConfirmed(false);
    try {
      const res = await fetch('/api/handover/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qrPayload: payload }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: ScanPreview;
        error?: { message?: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setError(body.error?.message || 'QR validation failed.');
        return;
      }
      setQrPayload(payload);
      setPreview(body.data);
      setStatusMsg('QR verified on server. Confirm details below before handing over the item.');
    } catch {
      setError('Network error while validating QR code.');
    } finally {
      setBusy(false);
    }
  }, []);

  const startCamera = useCallback(async () => {
    setError(null);
    setStatusMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser does not support live camera access. Use "Scan from Photo" or paste the token below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setScanning(true);

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      const tick = () => {
        const v = videoRef.current;
        const c = canvasRef.current;
        if (v && c && v.readyState === v.HAVE_ENOUGH_DATA) {
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(v, 0, 0, c.width, c.height);
            const imgData = ctx.getImageData(0, 0, c.width, c.height);
            const decoded = jsQR(imgData.data, imgData.width, imgData.height);
            if (decoded?.data) {
              stopCamera();
              void validateToken(decoded.data);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError(
          'Camera permission is blocked in browser settings. Allow camera access for this site (or use "Scan from Photo" / paste the token below).'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setError('No camera detected on this device. Use "Scan from Photo" or paste the token below.');
      } else {
        setError('Unable to open camera. Try "Scan from Photo" or paste the handover token below.');
      }
      setScanning(false);
    }
  }, [stopCamera, validateToken]);

  async function onQrImageFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setStatusMsg(null);
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not read image.'));
        el.src = url;
      });
      const scale = Math.min(1, 1280 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imgData.data, imgData.width, imgData.height);
      if (!decoded?.data) {
        setError('No readable QR code found in that image. Try a clearer photo or paste the token.');
        return;
      }
      await validateToken(decoded.data);
    } catch {
      setError('Could not scan QR from the selected image.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function onManualSubmit(e: FormEvent) {
    e.preventDefault();
    if (!manualPayload.trim()) return;
    await validateToken(manualPayload.trim());
  }

  async function handleCompleteHandover() {
    if (!qrPayload || !physicalConfirmed) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/handover/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qrPayload,
          confirmedPhysicalHandover: true,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { status: string; returnedAt: string };
        error?: { message?: string };
      };
      if (!res.ok || !body.ok) {
        setError(body.error?.message || 'Unable to complete handover.');
        return;
      }
      setCompleted(true);
      setStatusMsg('Handover completed! Item and claim are now marked RETURNED and QR token is invalidated.');
    } catch {
      setError('Network error completing handover.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap max-w-2xl space-y-6 pb-12 pt-6">
      <div className="bento flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-700">
            <QrCode size={13} /> Finder Handover Scanner
          </span>
          <h1 className="mt-2 font-display text-3xl font-light text-navy sm:text-4xl">
            Scan owner QR
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Validated strictly on the backend. Only the Finder associated with the item can complete handover.
          </p>
        </div>
        <Link href="/claims" className="btn-secondary text-xs">
          Back to Claims
        </Link>
      </div>

      {/* Camera Scanner Card */}
      {!completed && (
        <div className="bento space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-navy">Device camera</h2>
            <div className="flex flex-wrap gap-2">
              {!scanning ? (
                <button type="button" onClick={startCamera} className="btn-accent text-xs">
                  <Camera size={14} /> Open Camera Scanner
                </button>
              ) : (
                <button type="button" onClick={stopCamera} className="btn-secondary text-xs">
                  Stop Camera
                </button>
              )}
              <label className="btn-secondary cursor-pointer text-xs">
                <ImageUp size={14} /> Scan from Photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => {
                    void onQrImageFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <div className={`relative overflow-hidden rounded-3xl border border-navy/10 bg-navy ${scanning ? 'block' : 'hidden'}`}>
            <video ref={videoRef} playsInline muted className="max-h-72 w-full object-cover" />
            <canvas ref={canvasRef} className="hidden" />
            <p className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-navy/85 px-3 py-1 text-[11px] text-white">
              Point camera at claimant&apos;s QR code
            </p>
          </div>

          <form onSubmit={onManualSubmit} className="space-y-2 border-t border-navy/[0.06] pt-4">
            <label className="block text-xs font-semibold text-slate-600">
              Or paste QR handover token manually
              <div className="mt-1.5 flex gap-2">
                <input
                  value={manualPayload}
                  onChange={(e) => setManualPayload(e.target.value)}
                  placeholder="LLQR1:..."
                  className="field font-mono text-xs"
                />
                <button type="submit" disabled={busy} className="btn shrink-0 text-xs">
                  {busy ? 'Checking…' : 'Validate'}
                </button>
              </div>
            </label>
          </form>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-3xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <XCircle size={18} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {statusMsg && !completed && (
        <div role="status" className="flex items-start gap-2 rounded-3xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Validated Preview & Confirmation */}
      {preview && !completed && (
        <div className="bento space-y-4 border-emerald-300 bg-emerald-50/40">
          <div className="flex items-start gap-4">
            {preview.photoUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- served from cached immutable photo API
              <img
                src={preview.photoUrl}
                alt={preview.itemName}
                className="h-20 w-20 shrink-0 rounded-2xl border border-navy/10 object-cover"
              />
            )}
            <div className="space-y-1">
              <div className="flex flex-wrap gap-1.5">
                {preview.reportCode && <Badge text={preview.reportCode} tone="neutral" />}
                <Badge text={preview.category} tone="neutral" />
                <Badge text="QR Verified" tone="success" />
              </div>
              <h2 className="font-display text-lg font-semibold text-navy">{preview.itemName}</h2>
              <p className="text-xs text-slate-600">
                Claimant: <strong className="text-navy">{preview.claimantDisplayName}</strong> · Zone:{' '}
                <strong className="text-navy">{preview.locationLabel}</strong>
              </p>
            </div>
          </div>

          <label className="flex items-start gap-2 rounded-2xl bg-white p-3 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={physicalConfirmed}
              onChange={(e) => setPhysicalConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-emerald-600"
            />
            <span>
              I confirm that I am physically handing over <strong>{preview.itemName}</strong> to the verified claimant right now.
            </span>
          </label>

          <button
            type="button"
            disabled={!physicalConfirmed || busy}
            onClick={handleCompleteHandover}
            className="btn w-full bg-emerald-700 py-3 hover:bg-emerald-800"
          >
            {busy ? 'Completing handover…' : 'Confirm Physical Handover & Mark Returned'}
          </button>
        </div>
      )}

      {completed && (
        <div className="bento space-y-3 border-emerald-300 bg-emerald-50 text-center">
          <CheckCircle2 size={36} className="mx-auto text-emerald-600" />
          <h2 className="font-display text-xl font-semibold text-emerald-950">
            Item Returned Successfully
          </h2>
          <p className="text-xs text-emerald-900">
            The QR code is now permanently invalidated, the claim &amp; item are marked RETURNED, and both users have been notified.
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <Link href="/dashboard" className="btn text-xs">
              Back to Dashboard
            </Link>
            <Link href="/claims" className="btn-secondary text-xs">
              View Claims
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
