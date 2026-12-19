export const API = import.meta.env.VITE_API_URL || 'https://codequestserver.vercel.app/api';

const KEY = 'admin_token';
export const getToken = () => localStorage.getItem(KEY);
export const setToken = (t) => localStorage.setItem(KEY, t);

export function logout() {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event('auth-expired')); // AdminGate shows the login again
}

export async function api(path, options = {}) {
  const token = getToken();
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) logout(); // session expired
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}