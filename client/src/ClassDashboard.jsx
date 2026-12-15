import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import CountUp from './CountUp';

const API = import.meta.env.VITE_API_URL || 'https://dsu-codequest.vercel.app/api';
const MEDALS = ['🥇', '🥈', '🥉'];
const HEIGHTS = { 1: 220, 2: 160, 3: 110 };

function timeAgo(date) {
  const s = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export default function ClassDashboard() {
  const { id } = useParams();
  const [classroom, setClassroom] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(null);
  const [updated, setUpdated] = useState(null);

  const load = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await fetch(`${API}/classrooms/${id}/users`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load');
      setClassroom(data.classroom);
      setUsers(data.users);
      setUpdated(new Date());
      setError('');
    } catch (e) {
      if (!silent) setError(e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  // initial load + auto refresh every 15s
  useEffect(() => {
    load();
  }, [load]);

  const ranked = useMemo(() => users.map((u, i) => ({ ...u, rank: i + 1 })), [users]);
  const max = Math.max(1, ...users.map((u) => u.total));
  const totalStars = users.reduce((s, u) => s + u.total, 0);

  const top = ranked.slice(0, 3);
  const podiumOrder = [top[1], top[0], top[2]].filter(Boolean); // 2nd, 1st, 3rd

  // other students (rank 4+), filtered by search
  const others = ranked
    .slice(3)
    .filter((u) => `${u.name} ${u.regNo || ''}`.toLowerCase().includes(query.toLowerCase()));

  // recent star earners across the whole class
  const recent = useMemo(
    () =>
      users
        .flatMap((u) => u.stars.map((s) => ({ name: u.name, value: s.value, at: s.at })))
        .sort((a, b) => new Date(b.at) - new Date(a.at))
        .slice(0, 12),
    [users]
  );

  

  if (loading) {
    return (
      <div className="container wide">
        <div className="skeleton" style={{ marginBottom: 12 }} />
        <div className="skeleton" style={{ marginBottom: 12 }} />
        <div className="skeleton" />
      </div>
    );
  }
  if (error) return <p className="error">{error}</p>;

  return (
    <div className="container wide">
      <Link to="/" className="back-link">← All classrooms</Link>

      <motion.h1 className="title" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }}>
        {classroom.name}
      </motion.h1>
      <p className="muted">
        {[classroom.dept, classroom.year && `Year ${classroom.year}`, classroom.clg]
          .filter(Boolean)
          .join(' · ')}
      </p>

      <div className="dash-grid">
        {/* ================= LEFT: 8 columns ================= */}
        <div className="col-8">
          {/* stats */}
          <div className="stats" style={{ marginTop: 0 }}>
            {[
              ['Students', users.length],
              ['Total ⭐', totalStars],
              ['Top score', users[0]?.total || 0],
            ].map(([label, val], i) => (
              <motion.div
                key={label}
                className="glass stat"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1 }}
              >
                <b><CountUp value={val} /></b>
                <span className="muted">{label}</span>
              </motion.div>
            ))}
          </div>

          {/* toppers podium */}
          <div className="glass panel top-panel">
            <h3 className="panel-title">🏆 Top Performers</h3>
            {top.length === 0 ? (
              <p className="muted">No students yet.</p>
            ) : (
              <div className="podium big">
                {podiumOrder.map((u) => (
                  <motion.div
                    key={u._id}
                    className={`podium-item p${u.rank}`}
                    initial={{ opacity: 0, y: 40 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 + (u.rank === 1 ? 0.5 : u.rank === 2 ? 0.2 : 0), type: 'spring' }}
                  >
                    {u.rank === 1 && <span className="crown">👑</span>}
                    <div className="podium-name">{u.name}</div>
                    <div className="muted">{u.total} ⭐</div>
                    <motion.div
                      className="podium-block"
                      initial={{ height: 0 }}
                      animate={{ height: HEIGHTS[u.rank] }}
                      transition={{ duration: 0.9, delay: 0.3, type: 'spring', bounce: 0.35 }}
                    >
                      {MEDALS[u.rank - 1]}
                    </motion.div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ================= RIGHT: 4 columns ================= */}
        <div className="col-4">
          {/* other students */}
          <div className="glass panel">
            <h3 className="panel-title">
              <span>Other Students</span>
              <span className="live" title={updated ? `Updated ${updated.toLocaleTimeString()}` : ''}>
                <span className="live-dot" />
              </span>
            </h3>

            <input
              className="search"
              style={{ width: '100%', marginBottom: 12 }}
              placeholder="🔍 Search name or reg no..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />

            <div className="scroll">
              {others.length === 0 ? (
                <p className="muted">
                  {ranked.length <= 3 ? 'No other students yet.' : 'No match found.'}
                </p>
              ) : (
                <ul className="list compact">
                  <AnimatePresence mode="popLayout">
                    {others.map((u, i) => (
                      <motion.li
                        key={u._id}
                        layout
                        className="glass row"
                        initial={{ opacity: 0, x: -30 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 30 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 35, delay: i * 0.03 }}
                        whileHover={{ scale: 1.02 }}
                        onClick={() => setOpen(open === u._id ? null : u._id)}
                      >
                        <div className="row-main">
                          <div className="rank">#{u.rank}</div>
                          <div className="info">
                            <div className="name">{u.name}</div>
                            <div className="muted" style={{ fontSize: '.75rem' }}>{u.regNo || '—'}</div>
                            <div className="bar">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${(u.total / max) * 100}%` }}
                                transition={{ duration: 0.8, ease: 'easeOut' }}
                              />
                            </div>
                          </div>
                          <div className="score"><CountUp value={u.total} /> ⭐</div>
                        </div>

                        <AnimatePresence>
                          {open === u._id && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              style={{ overflow: 'hidden' }}
                            >
                              <div className="history">
                                {u.stars.length === 0 ? (
                                  <span className="muted">No stars yet</span>
                                ) : (
                                  u.stars.slice(-6).reverse().map((s, k) => (
                                    <span className="chip" key={k}>
                                      +{s.value} ⭐ · {new Date(s.at).toLocaleDateString()}
                                    </span>
                                  ))
                                )}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              )}
            </div>
          </div>

          {/* recent star earners */}
          <div className="glass panel">
            <h3 className="panel-title">⚡ Recent Stars</h3>
            <div className="scroll" style={{ maxHeight: 320 }}>
              {recent.length === 0 ? (
                <p className="muted">No stars awarded yet.</p>
              ) : (
                <ul className="feed">
                  <AnimatePresence initial={false}>
                    {recent.map((r) => (
                      <motion.li
                        key={`${r.name}-${r.at}`}
                        layout
                        className="feed-item"
                        initial={{ opacity: 0, y: -14 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                      >
                        <div className="avatar">{r.name.charAt(0).toUpperCase()}</div>
                        <div className="feed-text">
                          <b>{r.name}</b>
                          <span className="feed-time">{timeAgo(r.at)}</span>
                        </div>
                        <span className="feed-badge">+{r.value} ⭐</span>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}