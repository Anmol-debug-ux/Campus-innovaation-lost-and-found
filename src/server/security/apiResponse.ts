import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import type { ApiResponse, PaginationMeta } from '@/types';
import { isAppError } from './errors';

export function makeRequestId(): string {
  return `req_${crypto.randomBytes(8).toString('hex')}`;
}

export function okResponse<T>(
  data: T,
  options?: { status?: number; requestId?: string; meta?: PaginationMeta }
): NextResponse<ApiResponse<T>> {
  const requestId = options?.requestId ?? makeRequestId();
  return NextResponse.json(
    {
      ok: true,
      data,
      requestId,
      ...(options?.meta ? { meta: options.meta } : {}),
    },
    { status: options?.status ?? 200 }
  );
}

export function errorResponse(
  err: unknown,
  requestId = makeRequestId()
): NextResponse<ApiResponse<never>> {
  if (err instanceof ZodError) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.') || '_root';
      fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message];
    }
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request payload.',
          details: fieldErrors,
        },
        requestId,
      },
      { status: 422 }
    );
  }

  if (isAppError(err)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
        requestId,
      },
      { status: err.status }
    );
  }

  console.error(`[LostLink API Error ${requestId}]`, err instanceof Error ? err.message : 'Unknown error');
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected server error occurred.',
      },
      requestId,
    },
    { status: 500 }
  );
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() ?? 'unknown';
  }
  return request.headers.get('x-real-ip')?.trim() ?? 'unknown';
}
