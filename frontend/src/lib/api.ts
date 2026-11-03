export const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';
const TOKEN_KEY = 'spa_token';

export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t: string | null) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} };

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

function qs(q?: Record<string, any>) {
  if (!q) return '';
  const p = new URLSearchParams();
  Object.entries(q).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, String(v)); });
  const s = p.toString();
  return s ? '?' + s : '';
}

async function handle(res: Response) {
  if (res.status === 401 && typeof window !== 'undefined' && !location.pathname.startsWith('/login')) {
    setToken(null); location.href = '/login';
  }
  if (!res.ok) {
    let msg = res.statusText;
    try { const j = await res.json(); msg = Array.isArray(j.message) ? j.message.join(', ') : j.message || msg; } catch {}
    throw new ApiError(res.status, msg);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function api<T = any>(path: string, o: { method?: string; body?: any; query?: Record<string, any> } = {}): Promise<T> {
  const res = await fetch(API + path + qs(o.query), {
    method: o.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
    body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
  });
  return handle(res);
}

export async function upload<T = any>(path: string, form: FormData): Promise<T> {
  const res = await fetch(API + path, { method: 'POST', headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {}, body: form });
  return handle(res);
}

/** Descarga autenticada de un archivo clínico y devuelve una URL temporal para <img>/<a> */
export async function fileUrl(id: string): Promise<string> {
  const res = await fetch(`${API}/patient-files/${id}/download`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new Error('No se pudo cargar el archivo');
  return URL.createObjectURL(await res.blob());
}
