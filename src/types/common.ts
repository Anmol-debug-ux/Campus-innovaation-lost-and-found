export type TimestampISO = string;

export interface GeoPointDTO {
  lat: number;
  lng: number;
}

export interface ApproxGeoPointDTO extends GeoPointDTO {
  radiusMeters: number;
}

export type ErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'INVALID_CREDENTIALS'
  | 'OTP_REQUIRED'
  | 'EMAIL_NOT_VERIFIED'
  | 'FORBIDDEN'
  | 'ACCOUNT_DISABLED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'DUPLICATE_DETECTED'
  | 'RATE_LIMITED'
  | 'UPLOAD_INVALID'
  | 'INTERNAL_ERROR';

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  details?: Record<string, string[]>;
}

export interface PaginationMeta {
  nextCursor?: string | null;
  total?: number;
}

export type ApiResponse<T> =
  | {
      ok: true;
      data: T;
      requestId: string;
      meta?: PaginationMeta;
    }
  | {
      ok: false;
      error: ApiErrorBody;
      requestId: string;
    };

export interface PaginatedResult<T> {
  items: T[];
  nextCursor: string | null;
  total?: number;
}

export interface AuditMetadata {
  createdAt: TimestampISO;
  updatedAt: TimestampISO;
}
