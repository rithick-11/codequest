import { useEffect, useState } from 'react';
import { API } from './Leaderboard';

const empty = { name: '', year: '', dept: '', clg: '' };

export default function Admin() {
  const [token, setToken] = useState(sessionStorage.getItem('token'));
  const [login, setLogin] = useState({ username: '', password: '' });
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(empty);

  const headers = { 'Content-Type': 'application/json', Authorization: token };

  const logout = () => { sessionStorage.removeItem('token'); setToken(null); };
  const load = () => fetch(`${API}/users`).then(r => r.json()).then(setUsers);
  useEffect(() => { if (token) load(); }, [token]);

  // runs a protected request; if the server rejects the token, log out
  const call = async (path, options) => {
    const r = await fetch(`${API}${path}`, { headers, ...options });
    if (r.status === 401) { alert('Session expired. Please log in again.'); return logout(); }
    load();
  };

  const doLogin = async e => {
    e.preventDefault();
    const r = await fetch(`${API}/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(login),
    });
    if (!r.ok) return alert('Wrong username or password');
    const { token } = await r.json();
    sessionStorage.setItem('token', token); setToken(token);
  };

  const addUser = e => {
    e.preventDefault();
    call('/users', { method: 'POST', body: JSON.stringify(form) });
    setForm(empty);
  };
  const addStar = (id, value) => call(`/users/${id}/stars`, { method: 'POST', body: JSON.stringify({ value }) });
  const deleteUser = (id, name) => {
    if (window.confirm(`Delete ${name}? This cannot be undone.`)) call(`/users/${id}`, { method: 'DELETE' });
  };

  if (!token) return (
    <form onSubmit={doLogin} className="max-w-xs mx-auto mt-20 space-y-3 p-6 bg-white rounded-2xl shadow">
      <h1 className="text-xl font-black">🔐 Admin Login</h1>
      <input className="border w-full p-2 rounded" placeholder="Username"
        onChange={e => setLogin({ ...login, username: e.target.value })} />
      <input className="border w-full p-2 rounded" type="password" placeholder="Password"
        onChange={e => setLogin({ ...login, password: e.target.value })} />
      <button className="bg-indigo-600 text-white w-full p-2 rounded font-bold">Login</button>
    </form>
  );

  return (
    <div className="min-h-screen bg-gray-100 p-4">
      <div className="max-w-xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-black">⚙️ Admin Panel</h1>
          <button onClick={logout} className="text-sm text-gray-600 underline">Logout</button>
        </div>

        <form onSubmit={addUser} className="grid grid-cols-2 gap-2 bg-white p-4 rounded-2xl shadow">
          {['name', 'year', 'dept', 'clg'].map(k => (
            <input key={k} required className="border p-2 rounded" placeholder={k}
              value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} />
          ))}
          <button className="col-span-2 bg-green-600 text-white p-2 rounded font-bold">➕ Add Student</button>
        </form>

        <p className="text-sm text-gray-500">{users.length} students</p>

        {users.map((u, i) => (
          <div key={u._id} className="bg-white rounded-2xl shadow p-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold">#{i + 1} {u.name}
                  <span className="text-indigo-600 ml-2">{u.total} ⭐</span>
                </div>
                <div className="text-xs text-gray-500">{u.dept} · Year {u.year} · {u.clg}</div>
              </div>
              <button onClick={() => deleteUser(u._id, u.name)}
                className="text-red-600 border border-red-200 hover:bg-red-50 px-3 py-1 rounded-lg text-sm font-semibold">
                🗑 Delete
              </button>
            </div>
            <div className="flex gap-2 mt-3">
              {[1, 2, 3, 4, 5].map(n => (
                <button key={n} onClick={() => addStar(u._id, n)}
                  className="flex-1 bg-yellow-400 hover:bg-yellow-300 py-1 rounded-lg font-bold">
                  {n}⭐
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}