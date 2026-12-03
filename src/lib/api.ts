import { getGoogleAccessToken } from './googleAuth';

// Auth token kept strictly in JS memory (never localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function getAuthFileUrl(filename: string | null | undefined): string | null {
  if (!filename) return null;
  const tokenParam = authToken ? `?token=${encodeURIComponent(authToken)}` : '';
  return `/api/files/${encodeURIComponent(filename)}${tokenParam}`;
}

export async function apiFetch<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const googleToken = getGoogleAccessToken();
  if (googleToken && url.startsWith('/api/')) {
    headers.set('X-Google-Token', googleToken);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const errMsg = typeof data === 'object' && data && 'error' in data
      ? String((data as { error: unknown }).error)
      : `Request failed with status ${res.status}`;
    throw new Error(errMsg);
  }

  return data as T;
}

export function formatINR(value: number | string | null | undefined): string {
  const num = Number(value || 0);
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return num < 0 ? `-₹${formatted}` : `₹${formatted}`;
}
