import { useEffect, useState } from 'react';

const API =
  import.meta.env.VITE_API_URL || 'https://dsu-codequest.vercel.app/api'; // no trailing slash

const emptyForm = { name: '', year: '', dept: '', clg: '' };

export default function Admin() {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [starValues, setStarValues] = useState({}); // { [userId]: 1-5 }
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadUsers = async () => {
    try {
      setError('');
      const res = await fetch(`${API}/users`);
      if (!res.ok) throw new Error('Failed to load users');
      setUsers(await res.json());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const flash = (text) => {
    setMessage(text);
    setTimeout(() => setMessage(''), 2500);
  };

  const handleChange = (e) =>
    setForm({ ...form, [e.target.name]: e.target.value });

  const addUser = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError('Name is required');

    try {
      setSaving(true);
      setError('');
      const res = await fetch(`${API}/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name.trim(),
          year: form.year ? Number(form.year) : undefined,
          dept: form.dept.trim(),
          clg: form.clg.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add user');

      setForm(emptyForm);
      flash('User added');
      loadUsers();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const addStar = async (id) => {
    const value = Number(starValues[id] || 1);
    try {
      setError('');
      const res = await fetch(`${API}/users/${id}/stars`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add stars');

      flash(`Added ${value} star${value > 1 ? 's' : ''}`);
      loadUsers();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div style={styles.page}>
      <h1>Admin Panel</h1>

      {error && <div style={{ ...styles.banner, ...styles.err }}>{error}</div>}
      {message && <div style={{ ...styles.banner, ...styles.ok }}>{message}</div>}

      {/* Add user */}
      <form onSubmit={addUser} style={styles.card}>
        <h2>Add User</h2>
        <div style={styles.row}>
          <input
            name="name"
            placeholder="Name *"
            value={form.name}
            onChange={handleChange}
            style={styles.input}
          />
          <input
            name="year"
            type="number"
            min="1"
            max="6"
            placeholder="Year"
            value={form.year}
            onChange={handleChange}
            style={styles.input}
          />
          <input
            name="dept"
            placeholder="Department"
            value={form.dept}
            onChange={handleChange}
            style={styles.input}
          />
          <input
            name="clg"
            placeholder="College"
            value={form.clg}
            onChange={handleChange}
            style={styles.input}
          />
          <button type="submit" disabled={saving} style={styles.btn}>
            {saving ? 'Adding...' : 'Add'}
          </button>
        </div>
      </form>

      {/* Users + stars */}
      <div style={styles.card}>
        <h2>Leaderboard ({users.length})</h2>

        {loading ? (
          <p>Loading...</p>
        ) : users.length === 0 ? (
          <p>No users yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>#</th>
                  <th style={styles.th}>Name</th>
                  <th style={styles.th}>Year</th>
                  <th style={styles.th}>Dept</th>
                  <th style={styles.th}>College</th>
                  <th style={styles.th}>Total ⭐</th>
                  <th style={styles.th}>Last Updated</th>
                  <th style={styles.th}>Give Stars</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u, i) => (
                  <tr key={u._id}>
                    <td style={styles.td}>{i + 1}</td>
                    <td style={styles.td}>{u.name}</td>
                    <td style={styles.td}>{u.year ?? '-'}</td>
                    <td style={styles.td}>{u.dept || '-'}</td>
                    <td style={styles.td}>{u.clg || '-'}</td>
                    <td style={styles.td}>
                      <strong>{u.total}</strong>
                    </td>
                    <td style={styles.td}>
                      {u.lastAt ? new Date(u.lastAt).toLocaleString() : '-'}
                    </td>
                    <td style={styles.td}>
                      <select
                        value={starValues[u._id] || 1}
                        onChange={(e) =>
                          setStarValues({ ...starValues, [u._id]: e.target.value })
                        }
                        style={styles.select}
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                      <button onClick={() => addStar(u._id)} style={styles.btn}>
                        Add
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  page: { maxWidth: 1100, margin: '0 auto', padding: 20, fontFamily: 'sans-serif' },
  card: {
    background: '#fff',
    border: '1px solid #ddd',
    borderRadius: 8,
    padding: 16,
    marginBottom: 20,
  },
  row: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  input: { padding: 8, border: '1px solid #ccc', borderRadius: 6, flex: '1 1 140px' },
  select: { padding: 6, marginRight: 6, borderRadius: 6, border: '1px solid #ccc' },
  btn: {
    padding: '8px 14px',
    border: 'none',
    borderRadius: 6,
    background: '#2563eb',
    color: '#fff',
    cursor: 'pointer',
  },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { textAlign: 'left', padding: 8, borderBottom: '2px solid #ddd' },
  td: { padding: 8, borderBottom: '1px solid #eee' },
  banner: { padding: 10, borderRadius: 6, marginBottom: 12 },
  err: { background: '#fee2e2', color: '#991b1b' },
  ok: { background: '#dcfce7', color: '#166534' },
};