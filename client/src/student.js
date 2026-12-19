import { API } from './auth';

const KEY = 'student_sessions';
const read = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
};

export const getSession = (cid) => read()[cid] || null;
export const saveSession = (cid, s) =>
  localStorage.setItem(KEY, JSON.stringify({ ...read(), [cid]: s }));
export const clearSession = (cid) => {
  const all = read();
  delete all[cid];
  localStorage.setItem(KEY, JSON.stringify(all));
};

export async function studentApi(cid, path, options = {}) {
  const session = getSession(cid);
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}),
      ...options.headers,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    throw err;
  }
  return data;
}