import { getSupabaseBrowserClient } from './supabase-browser';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: { message: string; code: string; details?: unknown } | null;
  meta?: Record<string, unknown>;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function getAccessToken(): Promise<string | null> {
  const supabase = getSupabaseBrowserClient();
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

interface ApiRequestInit extends Omit<RequestInit, 'body'> {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
}

export async function apiFetch<T>(
  path: string,
  init: ApiRequestInit = {}
): Promise<{ data: T; meta?: Record<string, unknown> }> {
  const token = await getAccessToken();
  if (!token) {
    throw new ApiError('Not authenticated', 401, 'UNAUTHORIZED');
  }

  const url = new URL(path.startsWith('http') ? path : `${API_URL}${path}`);
  if (init.query) {
    for (const [key, value] of Object.entries(init.query)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const headers: HeadersInit = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(init.headers ?? {}),
  };

  const res = await fetch(url.toString(), {
    method: init.method ?? 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  });

  let json: ApiResponse<T>;
  try {
    json = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError(`Invalid JSON from ${path}`, res.status, 'BAD_JSON');
  }

  if (!res.ok || !json.success || json.data === null) {
    const err = json.error ?? { message: 'Unknown error', code: 'UNKNOWN' };
    throw new ApiError(err.message, res.status, err.code, err.details);
  }

  return { data: json.data, meta: json.meta };
}
