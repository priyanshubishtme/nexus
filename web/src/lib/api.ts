/**
 * Thin fetch wrapper. Sends the CSRF synchronizer token on every write and
 * reports 401/423 to the session store so the UI can show login or lock.
 */
type Listener = (status: 401 | 423) => void;
let csrfToken = '';
const listeners = new Set<Listener>();

export function setCsrf(token: string | null) {
  csrfToken = token ?? '';
}
export function onAuthProblem(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export class ApiError extends Error {
  status: number;
  details?: { path: string; message: string }[];
  constructor(status: number, message: string, details?: { path: string; message: string }[]) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function api<T = unknown>(method: string, path: string, body?: unknown, opts: { raw?: Blob } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (method !== 'GET' && method !== 'HEAD') headers['x-csrf-token'] = csrfToken;
  let payload: BodyInit | undefined;
  if (opts.raw) {
    payload = opts.raw;
    headers['content-type'] = opts.raw.type || 'application/octet-stream';
  } else if (body !== undefined || (method !== 'GET' && method !== 'DELETE')) {
    payload = JSON.stringify(body ?? {});
    headers['content-type'] = 'application/json';
  }
  const res = await fetch(`/api${path}`, { method, headers, body: payload, credentials: 'same-origin' });
  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) {
    if ((res.status === 401 || res.status === 423) && !path.startsWith('/auth/')) listeners.forEach((l) => l(res.status as 401 | 423));
    const err = data as { error?: string; details?: { path: string; message: string }[] } | null;
    const detail = err?.details?.map((d) => `${d.path ? d.path + ': ' : ''}${d.message}`).join('; ');
    throw new ApiError(res.status, detail ? `${err?.error}: ${detail}` : err?.error || res.statusText, err?.details);
  }
  return data as T;
}

function safeJson(t: string) {
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
}

export const get = <T>(p: string) => api<T>('GET', p);
export const post = <T>(p: string, b?: unknown) => api<T>('POST', p, b);
export const patch = <T>(p: string, b?: unknown) => api<T>('PATCH', p, b);
export const put = <T>(p: string, b?: unknown) => api<T>('PUT', p, b);
export const del = <T>(p: string) => api<T>('DELETE', p);

/** Trigger a browser download of JSON content. */
export function downloadJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
