
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import './Admin.css';

const API = import.meta.env.VITE_API_URL || 'https://dsu-codequest.vercel.app/api';

const emptyClass = { name: '', dept: '', year: '', clg: '' };
const emptyStudent = { name: '', regNo: '' };

const pageVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08 }
  }
};

const itemVariants = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0 }
};

async function request(path, options) {
  const res = await fetch(`${API}${path}`, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

const post = (path, body) =>
  request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

export default function Admin() {
  const [classrooms, setClassrooms] = useState([]);
  const [selected, setSelected] = useState('');
  const [students, setStudents] = useState([]);
  const [classForm, setClassForm] = useState(emptyClass);
  const [studentForm, setStudentForm] = useState(emptyStudent);
  const [starValues, setStarValues] = useState({});
  const [toast, setToast] = useState(null);
  const [isAuth, setIsAuth] = useState(false);
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);

  const show = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 2500);
  };

  const run = async (fn) => {
    try {
      await fn();
    } catch (e) {
      show('err', e.message);
    }
  };

  const loadClassrooms = () =>
    run(async () => setClassrooms(await request('/classrooms')));

  const loadStudents = (id) =>
    run(async () => {
      const data = await request(`/classrooms/${id}/users`);
      setStudents(data.users || []);
    });

  useEffect(() => {
    loadClassrooms();
  }, []);

  useEffect(() => {
    if (selected) loadStudents(selected);
    else setStudents([]);
  }, [selected]);

  const createClassroom = (e) => {
    e.preventDefault();

    run(async () => {
      if (!classForm.name.trim()) {
        throw new Error('Classroom name is required');
      }

      setLoading(true);

      try {
        const c = await post('/classrooms', {
          name: classForm.name.trim(),
          dept: classForm.dept.trim(),
          year: classForm.year ? Number(classForm.year) : undefined,
          clg: classForm.clg.trim()
        });

        setClassForm(emptyClass);
        show('ok', 'Classroom created successfully!');
        await loadClassrooms();
        setSelected(c._id);
      } finally {
        setLoading(false);
      }
    });
  };

  const deleteClassroom = () => {
    if (!window.confirm('Delete this classroom and ALL its students?')) return;

    run(async () => {
      await request(`/classrooms/${selected}`, { method: 'DELETE' });
      setSelected('');
      show('ok', 'Classroom deleted');
      await loadClassrooms();
    });
  };

  const addStudent = (e) => {
    e.preventDefault();

    run(async () => {
      if (!studentForm.name.trim()) {
        throw new Error('Student name is required');
      }

      await post(`/classrooms/${selected}/users`, {
        name: studentForm.name.trim(),
        regNo: studentForm.regNo.trim()
      });

      setStudentForm(emptyStudent);
      show('ok', 'Student added successfully!');
      await loadStudents(selected);
      await loadClassrooms();
    });
  };

  const deleteStudent = (id) => {
    if (!window.confirm('Remove this student?')) return;

    run(async () => {
      await request(`/users/${id}`, { method: 'DELETE' });
      show('ok', 'Student removed');
      await loadStudents(selected);
      await loadClassrooms();
    });
  };

  const addStar = (id) =>
    run(async () => {
      const value = Number(starValues[id] || 1);
      await post(`/users/${id}/stars`, { value });
      show('ok', `+${value} stars added!`);
      await loadStudents(selected);
    });

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/class/${selected}`
      );
      show('ok', 'Dashboard link copied!');
    } catch {
      show('err', 'Could not copy link');
    }
  };

  const handleLogin = (e) => {
    e.preventDefault();
    if (pin === '1976') {
      setIsAuth(true);
      show('ok', 'Welcome to Admin Panel');
    } else {
      show('err', 'Incorrect PIN');
    }
  };

  const current = classrooms.find((c) => c._id === selected);
  const totalStudents = classrooms.reduce(
    (sum, c) => sum + (c.studentCount || 0), 0
  );

  if (!isAuth) {
    return (
      <div className="ad-page ad-login-page">
        <div className="ad-bg-orb ad-orb-one" />
        <div className="ad-bg-orb ad-orb-two" />

        <motion.div
          className="ad-login-card"
          initial={{ opacity: 0, y: 35, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.6 }}
        >
          <motion.div
            className="ad-login-icon"
            animate={{ rotate: [0, -8, 8, 0] }}
            transition={{ duration: 4, repeat: Infinity }}
          >
            <span>🔐</span>
          </motion.div>

          <span className="ad-eyebrow">CODEQUEST MANAGEMENT</span>
          <h1>Admin Access</h1>
          <p>Enter your administrator PIN to continue.</p>

          <form onSubmit={handleLogin}>
            <input
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Enter admin PIN"
              className="ad-input ad-pin-input"
              autoComplete="current-password"
            />

            <motion.button
              whileHover={{ scale: 1.025 }}
              whileTap={{ scale: 0.97 }}
              type="submit"
              className="ad-primary-btn ad-login-btn"
            >
              Unlock Dashboard <span>→</span>
            </motion.button>
          </form>

          <Link to="/" className="ad-back-link">← Back to website</Link>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="ad-page">
      <div className="ad-bg-orb ad-orb-one" />
      <div className="ad-bg-orb ad-orb-two" />

      <div className="ad-container">
        {/* Navigation */}
        <motion.nav
          className="ad-navbar"
          initial={{ opacity: 0, y: -15 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Link to="/" className="ad-brand">
            <span className="ad-brand-icon">⚡</span>
            <span>CODEQUEST</span>
            <span className="ad-admin-tag">ADMIN</span>
          </Link>

          <Link to="/" className="ad-nav-link">
            <span>↗</span> View website
          </Link>
        </motion.nav>

        {/* Hero */}
        <motion.section
          className="ad-hero"
          initial={{ opacity: 0, y: 25 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <div className="ad-hero-content">
            <span className="ad-eyebrow">
              <span className="ad-live-dot" />
              MANAGEMENT CONSOLE
            </span>

            <h1>Admin <span>Workspace.</span></h1>
            <p>Manage classrooms, students and reward achievements.</p>
          </div>

          <motion.div
            className="ad-hero-graphic"
            animate={{ y: [0, -10, 0], rotate: [0, 4, 0] }}
            transition={{ duration: 5, repeat: Infinity }}
          >
            🏆
          </motion.div>
        </motion.section>

        {/* Stats */}
        <motion.div
          className="ad-stats"
          variants={pageVariants}
          initial="hidden"
          animate="visible"
        >
          {[
            { icon: '🏫', label: 'Classrooms', value: classrooms.length, color: 'violet' },
            { icon: '🎓', label: 'Total students', value: totalStudents, color: 'cyan' },
            { icon: '⭐', label: 'Active classroom', value: current ? 1 : 0, color: 'gold' }
          ].map((stat) => (
            <motion.div
              key={stat.label}
              variants={itemVariants}
              whileHover={{ y: -5 }}
              className={`ad-stat-card ${stat.color}`}
            >
              <div className="ad-stat-icon">{stat.icon}</div>
              <div>
                <span>{stat.label}</span>
                <strong>{stat.value}</strong>
              </div>
            </motion.div>
          ))}
        </motion.div>

        {/* Create classroom */}
        <motion.section
          className="ad-panel"
          variants={itemVariants}
          initial="hidden"
          animate="visible"
        >
          <div className="ad-panel-heading">
            <div>
              <span className="ad-section-label">GET STARTED</span>
              <h2><span>＋</span> Create Classroom</h2>
            </div>
            <span className="ad-step">01</span>
          </div>

          <form onSubmit={createClassroom} className="ad-form-grid">
            <input
              className="ad-input"
              placeholder="Classroom name *"
              value={classForm.name}
              onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
              required
            />

            <input
              className="ad-input"
              placeholder="Department"
              value={classForm.dept}
              onChange={(e) => setClassForm({ ...classForm, dept: e.target.value })}
            />

            <input
              className="ad-input"
              type="number"
              min="1"
              max="6"
              placeholder="Year"
              value={classForm.year}
              onChange={(e) => setClassForm({ ...classForm, year: e.target.value })}
            />

            <input
              className="ad-input"
              placeholder="College"
              value={classForm.clg}
              onChange={(e) => setClassForm({ ...classForm, clg: e.target.value })}
            />

            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              className="ad-primary-btn"
              type="submit"
              disabled={loading}
            >
              {loading ? 'Creating...' : 'Create Classroom →'}
            </motion.button>
          </form>
        </motion.section>

        {/* Classroom selection */}
        <motion.section
          className="ad-panel"
          variants={itemVariants}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.1 }}
        >
          <div className="ad-panel-heading">
            <div>
              <span className="ad-section-label">CLASSROOM CONTROL</span>
              <h2><span>⌂</span> Select Classroom</h2>
            </div>
            <span className="ad-step">02</span>
          </div>

          <div className="ad-classroom-actions">
            <select
              className="ad-input ad-select"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">Choose a classroom...</option>
              {classrooms.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name} ({c.studentCount} students)
                </option>
              ))}
            </select>

            {selected && (
              <motion.div
                className="ad-action-buttons"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
              >
                <button onClick={copyLink} className="ad-secondary-btn">
                  🔗 Copy link
                </button>
                <Link to={`/class/${selected}`} className="ad-secondary-btn">
                  ↗ Dashboard
                </Link>
                <button onClick={deleteClassroom} className="ad-danger-btn">
                  🗑 Delete
                </button>
              </motion.div>
            )}
          </div>
        </motion.section>

        {/* Selected classroom management */}
        <AnimatePresence mode="wait">
          {selected && (
            <motion.div
              key={selected}
              className="ad-management"
              initial={{ opacity: 0, y: 25 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.3 }}
            >
              {/* Add student */}
              <section className="ad-panel">
                <div className="ad-panel-heading">
                  <div>
                    <span className="ad-section-label">GROW YOUR COMMUNITY</span>
                    <h2><span>＋</span> Add Student</h2>
                  </div>
                  <span className="ad-step">03</span>
                </div>

                <form onSubmit={addStudent} className="ad-form-grid ad-student-form">
                  <input
                    className="ad-input"
                    placeholder="Student name *"
                    value={studentForm.name}
                    onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })}
                    required
                  />

                  <input
                    className="ad-input"
                    placeholder="Registration number"
                    value={studentForm.regNo}
                    onChange={(e) => setStudentForm({ ...studentForm, regNo: e.target.value })}
                  />

                  <motion.button
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    className="ad-primary-btn"
                    type="submit"
                  >
                    Add Student →
                  </motion.button>
                </form>
              </section>

              {/* Student list */}
              <section className="ad-panel">
                <div className="ad-panel-heading">
                  <div>
                    <span className="ad-section-label">STUDENT MANAGEMENT</span>
                    <h2>🏆 {current?.name || 'Classroom'} </h2>
                    <p>{students.length} students registered</p>
                  </div>
                  <span className="ad-step">04</span>
                </div>

                {students.length === 0 ? (
                  <motion.div
                    className="ad-empty"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <span>🎓</span>
                    <h3>No students yet</h3>
                    <p>Add your first student to get started.</p>
                  </motion.div>
                ) : (
                  <ul className="ad-student-list">
                    <AnimatePresence initial={false}>
                      {students.map((u, i) => {
                        const val = Number(starValues[u._id] || 1);

                        return (
                          <motion.li
                            key={u._id}
                            layout
                            variants={itemVariants}
                            initial="hidden"
                            animate="visible"
                            exit={{ opacity: 0, x: 35, scale: 0.95 }}
                            className="ad-student-card"
                          >
                            <div className="ad-student-top">
                              <div className="ad-rank">#{i + 1}</div>

                              <div className="ad-student-avatar">
                                {u.name?.charAt(0)?.toUpperCase() || '?'}
                              </div>

                              <div className="ad-student-info">
                                <strong>{u.name}</strong>
                                <span>
                                  {u.regNo || 'No registration number'}
                                  {u.lastAt
                                    ? ` · ${new Date(u.lastAt).toLocaleDateString()}`
                                    : ''}
                                </span>
                              </div>

                              <div className="ad-score">
                                {u.total || 0} <span>⭐</span>
                              </div>

                              <motion.button
                                whileHover={{ scale: 1.1 }}
                                whileTap={{ scale: 0.9 }}
                                className="ad-remove-btn"
                                onClick={() => deleteStudent(u._id)}
                                aria-label="Remove student"
                              >
                                ✕
                              </motion.button>
                            </div>

                            <div className="ad-reward-area">
                              <div className="ad-star-picker">
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <motion.button
                                    key={n}
                                    type="button"
                                    whileHover={{ y: -3, scale: 1.1 }}
                                    whileTap={{ scale: 0.9 }}
                                    className={`ad-star-chip ${val === n ? 'active' : ''}`}
                                    onClick={() =>
                                      setStarValues({ ...starValues, [u._id]: n })
                                    }
                                  >
                                    {n} ⭐
                                  </motion.button>
                                ))}
                              </div>

                              <motion.button
                                whileHover={{ scale: 1.04 }}
                                whileTap={{ scale: 0.95 }}
                                className="ad-reward-btn"
                                onClick={() => addStar(u._id)}
                              >
                                + Add Stars
                              </motion.button>
                            </div>
                          </motion.li>
                        );
                      })}
                    </AnimatePresence>
                  </ul>
                )}
              </section>
            </motion.div>
          )}
        </AnimatePresence>

        <footer className="ad-footer">
          <span>⚡ CODEQUEST</span>
          <span>Build. Learn. Achieve.</span>
        </footer>
      </div>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            className={`ad-toast ${toast.type}`}
            initial={{ opacity: 0, y: 25, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 15, scale: 0.95 }}
          >
            <span>{toast.type === 'ok' ? '✓' : '!'}</span>
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
