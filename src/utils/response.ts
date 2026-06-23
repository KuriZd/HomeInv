export interface ApiSuccess<T> {
  success: true;
  data: T;
  error: null;
  meta?: Record<string, unknown>;
}

export interface ApiError {
  success: false;
  data: null;
  error: {
    message: string;
    code: string;
    details?: unknown;
  };
}

export const success = <T>(data: T, meta?: Record<string, unknown>): ApiSuccess<T> => ({
  success: true,
  data,
  error: null,
  ...(meta ? { meta } : {}),
});

export const failure = (
  message: string,
  code = 'INTERNAL_ERROR',
  details?: unknown
): ApiError => ({
  success: false,
  data: null,
  error: { message, code, ...(details !== undefined ? { details } : {}) },
});
