import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useClassEvents } from './socket';
import { useParams, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import CountUp from './CountUp';
import QuizSection from './QuizSection';
import "./ClassDashboard.css";

const API =
  import.meta.env.VITE_API_URL ||
  'https://dsu-codequest.vercel.app/api';

const MEDALS = ['🥇', '🥈', '🥉'];
const HEIGHTS = { 1: 220, 2: 165, 3: 125 };

const containerVariants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.09 },
  },
};

const cardVariants = {
  hidden: { opacity: 0, y: 25 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease: 'easeOut' },
  },
};

const podiumVariants = {
  hidden: { opacity: 0, y: 50, scale: 0.85 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: 'spring', stiffness: 120, damping: 13 },
  },
};

function timeAgo(date) {
  const seconds = Math.floor(
    (Date.now() - new Date(date).getTime()) / 1000
  );

  if (!Number.isFinite(seconds)) return 'Recently';
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;

  return `${Math.floor(seconds / 86400)}d ago`;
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

  // API loading
  const load = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);

      const res = await fetch(`${API}/classrooms/${id}/users`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to load classroom');
      }

      if (!Array.isArray(data.users)) {
        throw new Error('Invalid classroom data received');
      }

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

  // Initial load + automatic refresh every 15 seconds
  useEffect(() => {
    load();
  }, [load]);

  const lbTimer = useRef(null);
  useClassEvents(id, {
    'leaderboard:changed': () => {
      clearTimeout(lbTimer.current);
      lbTimer.current = setTimeout(() => load(true), Math.random() * 2000);
    },
    resync: () => load(true),
  });
  useEffect(() => () => clearTimeout(lbTimer.current), []);

  // Rankings
  const ranked = useMemo(
    () => users.map((u, i) => ({ ...u, rank: i + 1 })),
    [users]
  );

  const max = Math.max(1, ...users.map(u => u.total || 0));

  const totalStars = users.reduce(
    (sum, user) => sum + (Number(user.total) || 0),
    0
  );

  const top = ranked.slice(0, 3);
  const podiumOrder = [top[1], top[0], top[2]].filter(Boolean);

  // Other students
  const others = ranked
    .slice(3)
    .filter(user =>
      `${user.name} ${user.regNo || ''}`
        .toLowerCase()
        .includes(query.toLowerCase())
    );

  // Recent star activity
  const recent = useMemo(
    () =>
      users
        .flatMap(user =>
          (user.stars || []).filter(s => s.kind !== 'participation').map(star => ({
            id: `${user._id}-${star.at}-${star.value}`,
            name: user.name,
            value: star.value,
            at: star.at,
          }))
        )
        .sort((a, b) => new Date(b.at) - new Date(a.at))
        .slice(0, 12),
    [users]
  );

  const classInfo = [
    classroom?.dept,
    classroom?.year && `Year ${classroom.year}`,
    classroom?.clg,
  ].filter(Boolean).join(' · ');

  // Loading screen
  if (loading) {
    return (
      <div className="cd-page">
        <div className="cd-container">
          <div className="cd-loading">
            <motion.div
              className="cd-loader-icon"
              animate={{ rotate: 360 }}
              transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
            >
              ⚡
            </motion.div>
            <h2>Preparing your leaderboard</h2>
            <p>Getting the classroom ready...</p>
            <div className="cd-loading-bars">
              <span />
              <span />
              <span />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Error screen
  if (error) {
    return (
      <div className="cd-page">
        <div className="cd-container">
          <div className="cd-error">
            <div className="cd-error-icon">⚠️</div>
            <h2>Something went wrong</h2>
            <p>{error}</p>
            <button className="cd-retry" onClick={() => load()}>
              ↻ Try Again
            </button>
            <Link to="/" className="cd-back">
              ← Back to Classrooms
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <main className="cd-page">
      <div className="cd-container">

        {/* Navbar */}
        <motion.nav
          className="cd-navbar"
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Link to="/" className="cd-brand">
            <span className="cd-brand-icon">⚡</span>
            Code<span>Quest</span>
          </Link>

          <div className="cd-nav-actions">
            <Link to={`/class/${id}/previous-questions`} className="cd-nav-link">
              📚 Previous Questions
            </Link>

            <Link to="/rules" className="cd-nav-link">
              📜 Rules
            </Link>

            <Link to="/" className="cd-nav-link">
              🏠 Classrooms
            </Link>

            <button
              className="cd-nav-link"
              onClick={() => load()}
            >
              ↻ Refresh
            </button>
          </div>
        </motion.nav>

        {/* Classroom Hero */}
        <section className="cd-hero">
          <div className="cd-hero-glow" />

          <motion.div
            className="cd-hero-content"
            initial={{ opacity: 0, x: -35 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.65 }}
          >
            <div className="cd-hero-label">
              <span className="cd-live-dot" />
              LIVE CLASSROOM
            </div>

            <h1>{classroom?.name}</h1>

            <p>{classInfo || 'Welcome to your learning arena'}</p>

            <div className="cd-hero-bottom">
              <span>🚀 Learn</span>
              <span>⭐ Compete</span>
              <span>🏆 Achieve</span>
            </div>
          </motion.div>

          <motion.div
            className="cd-hero-art"
            initial={{ opacity: 0, scale: 0.6, rotate: -15 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 0.8, type: 'spring' }}
          >
            <div className="cd-hero-ring ring-one" />
            <div className="cd-hero-ring ring-two" />
            <div className="cd-hero-trophy">🏆</div>
            <span className="cd-orbit-star star-one">⭐</span>
            <span className="cd-orbit-star star-two">✨</span>
            <span className="cd-orbit-star star-three">🚀</span>
          </motion.div>
        </section>

        <QuizSection classroomId={id} onChange={() => load(true)} />

        {/* Statistics */}
        <motion.section
          className="cd-stats"
          variants={containerVariants}
          initial="hidden"
          animate="show"
        >
          {[
            {
              icon: '👨‍🎓',
              label: 'Total Students',
              value: users.length,
              color: 'violet',
            },
            {
              icon: '⭐',
              label: 'Stars Earned',
              value: totalStars,
              color: 'gold',
            },
            {
              icon: '🥇',
              label: 'Top Score',
              value: users[0]?.total || 0,
              color: 'cyan',
            },
          ].map(stat => (
            <motion.div
              key={stat.label}
              className={`cd-stat-card stat-${stat.color}`}
              variants={cardVariants}
              whileHover={{ y: -6, scale: 1.02 }}
            >
              <div className="cd-stat-icon">{stat.icon}</div>
              <div>
                <strong>
                  <CountUp value={stat.value} />
                </strong>
                <span>{stat.label}</span>
              </div>
            </motion.div>
          ))}
        </motion.section>

        {/* Dashboard Grid */}
        <div className="cd-dashboard-grid">

          {/* LEFT: Podium */}
          <section className="cd-main-column">
            <motion.div
              className="cd-panel cd-podium-panel"
              variants={cardVariants}
              initial="hidden"
              animate="show"
            >
              <div className="cd-panel-heading">
                <div>
                  <span className="cd-section-label">
                    THE CHAMPIONS
                  </span>
                  <h2>🏆 Top Performers</h2>
                  <p>Celebrating our best performers.</p>
                </div>

                <div className="cd-champion-badge">
                  TOP 3
                </div>
              </div>

              {top.length === 0 ? (
                <div className="cd-empty">
                  <span>🏆</span>
                  <p>No students yet. The race starts here!</p>
                </div>
              ) : (
                <div className="cd-podium">
                  {podiumOrder.map(user => (
                    <motion.div
                      key={user._id}
                      className={`cd-podium-item rank-${user.rank}`}
                      variants={podiumVariants}
                      initial="hidden"
                      animate="show"
                      transition={{
                        delay: user.rank === 1 ? 0.35 :
                          user.rank === 2 ? 0.1 : 0.5,
                      }}
                    >
                      {user.rank === 1 && (
                        <motion.div
                          className="cd-crown"
                          animate={{ y: [0, -9, 0], rotate: [0, 5, -5, 0] }}
                          transition={{
                            duration: 2.2,
                            repeat: Infinity,
                            ease: 'easeInOut',
                          }}
                        >
                          👑
                        </motion.div>
                      )}

                      <div className="cd-podium-avatar">
                        {user.name?.charAt(0).toUpperCase()}
                      </div>

                      <div className="cd-podium-name">
                        {user.name}
                      </div>

                      <div className="cd-podium-score">
                        <CountUp value={user.total} /> ⭐
                      </div>

                      <motion.div
                        className="cd-podium-block"
                        initial={{ height: 0 }}
                        animate={{ height: HEIGHTS[user.rank] }}
                        transition={{
                          duration: 1.1,
                          delay: user.rank === 1 ? 0.5 : 0.25,
                          type: 'spring',
                          bounce: 0.3,
                        }}
                      >
                        <span>{MEDALS[user.rank - 1]}</span>
                        <small>#{user.rank}</small>
                      </motion.div>
                    </motion.div>
                  ))}
                </div>
              )}

              <div className="cd-podium-footer">
                <span>✨</span>
                Every effort deserves recognition.
              </div>
            </motion.div>

            {/* All students ranking */}
            <motion.div
              className="cd-panel cd-ranking-panel"
              variants={cardVariants}
              initial="hidden"
              animate="show"
              transition={{ delay: 0.2 }}
            >
              <div className="cd-panel-heading">
                <div>
                  <span className="cd-section-label">
                    KEEP CLIMBING
                  </span>
                  <h2>📊 Student Rankings</h2>
                  <p>Track your classmates' progress.</p>
                </div>
              </div>

              <div className="cd-search-wrap">
                <span>🔍</span>
                <input
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search student name or register number..."
                  aria-label="Search students"
                />
                {query && (
                  <button onClick={() => setQuery('')} aria-label="Clear search">
                    ✕
                  </button>
                )}
              </div>

              <div className="cd-ranking-list">
                {others.length === 0 ? (
                  <div className="cd-empty">
                    <span>🔎</span>
                    <p>
                      {ranked.length <= 3
                        ? 'No other students yet.'
                        : 'No matching students found.'}
                    </p>
                  </div>
                ) : (
                  <AnimatePresence mode="popLayout">
                    {others.map(user => (
                      <motion.article
                        key={user._id}
                        layout
                        className={`cd-student-card ${open === user._id ? 'expanded' : ''}`}
                        initial={{ opacity: 0, x: -25 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 25 }}
                        transition={{
                          type: 'spring',
                          stiffness: 350,
                          damping: 30,
                        }}
                        whileHover={{ x: 4 }}
                      >
                        <button
                          className="cd-student-main"
                          onClick={() =>
                            setOpen(open === user._id ? null : user._id)
                          }
                          aria-expanded={open === user._id}
                        >
                          <div className="cd-rank-number">
                            #{user.rank}
                          </div>

                          <div className="cd-student-avatar">
                            {user.name?.charAt(0).toUpperCase()}
                          </div>

                          <div className="cd-student-info">
                            <strong>{user.name}</strong>
                            <span>{user.regNo || 'No register number'}</span>

                            <div className="cd-progress-track">
                              <motion.div
                                className="cd-progress-fill"
                                initial={{ width: 0 }}
                                animate={{
                                  width: `${(user.total / max) * 100}%`,
                                }}
                                transition={{
                                  duration: 1,
                                  ease: 'easeOut',
                                }}
                              />
                            </div>
                          </div>

                          <div className="cd-student-score">
                            <strong>
                              <CountUp value={user.total} />
                            </strong>
                            <span>⭐</span>
                          </div>

                          <motion.span
                            className="cd-expand-icon"
                            animate={{
                              rotate: open === user._id ? 180 : 0,
                            }}
                          >
                            ⌄
                          </motion.span>
                        </button>

                        <AnimatePresence>
                          {open === user._id && (
                            <motion.div
                              className="cd-student-history"
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.3 }}
                            >
                              <div className="cd-history-title">
                                ⭐ STAR HISTORY
                              </div>

                              {user.stars?.length === 0 ? (
                                <p>No stars earned yet.</p>
                              ) : (
                                <div className="cd-history-chips">
                                  {user.stars
                                    .slice(-6)
                                    .reverse()
                                    .map((star, index) => (
                                      <span key={`${star.at}-${index}`}>
                                        +{star.value} ⭐ ·{' '}
                                        {new Date(star.at).toLocaleDateString()}
                                      </span>
                                    ))}
                                </div>
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.article>
                    ))}
                  </AnimatePresence>
                )}
              </div>
            </motion.div>
          </section>

          {/* RIGHT: Activity */}
          <aside className="cd-side-column">

            {/* Live status */}
            <motion.div
              className="cd-live-card"
              variants={cardVariants}
              initial="hidden"
              animate="show"
            >
              <div className="cd-live-header">
                <span className="cd-live-dot" />
                LIVE UPDATES
              </div>

              <h3>Classroom activity</h3>
              <p>
                {updated
                  ? `Last synced at ${updated.toLocaleTimeString()}`
                  : 'Waiting for updates...'}
              </p>

              <motion.div
                className="cd-live-wave"
                animate={{ opacity: [0.5, 1, 0.5] }}
                transition={{ duration: 2, repeat: Infinity }}
              >
                <span />
                <span />
                <span />
                <span />
                <span />
                <span />
                <span />
              </motion.div>

              <div className="cd-auto-refresh">
                <span>↻</span> Refresh manually using the button above.
              </div>
            </motion.div>

            {/* Recent stars */}
            <motion.div
              className="cd-panel cd-activity-panel"
              variants={cardVariants}
              initial="hidden"
              animate="show"
              transition={{ delay: 0.15 }}
            >
              <div className="cd-panel-heading">
                <div>
                  <span className="cd-section-label">
                    LATEST ACHIEVEMENTS
                  </span>
                  <h2>⚡ Recent Stars</h2>
                  <p>Celebrate every achievement.</p>
                </div>
              </div>

              <div className="cd-activity-list">
                {recent.length === 0 ? (
                  <div className="cd-empty">
                    <span>⭐</span>
                    <p>No stars awarded yet.</p>
                  </div>
                ) : (
                  <AnimatePresence initial={false}>
                    {recent.map(activity => (
                      <motion.div
                        key={activity.id}
                        layout
                        className="cd-activity-item"
                        initial={{ opacity: 0, x: 25, scale: 0.95 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, x: -15 }}
                        transition={{
                          type: 'spring',
                          stiffness: 350,
                          damping: 28,
                        }}
                      >
                        <div className="cd-activity-avatar">
                          {activity.name?.charAt(0).toUpperCase()}
                        </div>

                        <div className="cd-activity-info">
                          <strong>{activity.name}</strong>
                          <span>{timeAgo(activity.at)}</span>
                        </div>

                        <motion.div
                          className="cd-activity-badge"
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          transition={{ delay: 0.2, type: 'spring' }}
                        >
                          +{activity.value} ⭐
                        </motion.div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                )}
              </div>
            </motion.div>

            {/* Motivational card */}
            <motion.div
              className="cd-motivation"
              variants={cardVariants}
              initial="hidden"
              animate="show"
              transition={{ delay: 0.3 }}
              whileHover={{ y: -4 }}
            >
              <motion.div
                className="cd-motivation-icon"
                animate={{ rotate: [0, 10, -10, 0] }}
                transition={{ duration: 3, repeat: Infinity }}
              >
                🚀
              </motion.div>

              <h3>Keep pushing forward!</h3>
              <p>
                Great coders aren't born. They are built through
                practice, patience and persistence.
              </p>
              <div className="cd-motivation-footer">
                CODE. LEARN. REPEAT.
              </div>
            </motion.div>

          </aside>
        </div>

        {/* Footer */}
        <footer className="cd-footer">
          <span>⚡ CODEQUEST</span>
          <span>Built for learning. Driven by curiosity. 🚀</span>
        </footer>

      </div>
    </main>
  );
}
