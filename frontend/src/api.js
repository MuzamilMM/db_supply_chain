// All communication with the Express API lives here (Umair's contract, see backend README).
const BASE = import.meta.env.VITE_API_URL || '/api';
const KEY = 'pts_user';

export const session = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
  set(u) { localStorage.setItem(KEY, JSON.stringify(u)); },
  clear() { localStorage.removeItem(KEY); },
};

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function request(method, path, body) {
  const user = session.get();
  const headers = { 'Content-Type': 'application/json' };
  if (user) headers.Authorization = `Bearer ${user.token}`;
  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check that the backend is running on port 4000.');
  }
  const data = await res.json().catch(() => ({}));
  // an expired or invalid session goes back to the login screen
  if (res.status === 401 && path !== '/login') { session.clear(); window.location.assign('/'); }
  if (!res.ok) throw new ApiError(res.status, data.error || 'Request failed');
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b = {}) => request('POST', p, b),
  put: (p, b = {}) => request('PUT', p, b),
  del: (p) => request('DELETE', p),
};
