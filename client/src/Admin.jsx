import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';

const API = import.meta.env.VITE_API_URL || 'https://dsu-codequest.vercel.app/api';

const emptyClass = { name: '', dept: '', year: '', clg: '' };
const emptyStudent = { name: '', regNo: '' };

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
    body: JSON.stringify(body),
  });

export default function Admin() {
  const [classrooms, setClassrooms] = useState([]);
  const [selected, setSelected] = useState('');
  const [students, setStudents] = useState([]);
  const [classForm, setClassForm] = useState(emptyClass);
  const [studentForm, setStudentForm] = useState(emptyStudent);
  const [starValues, setStarValues] = useState({});
  const [toast, setToast] = useState(null); // { type: 'ok' | 'err', text }
  const [isAuth, setIsAuth] = useState(false);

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
      setStudents(data.users);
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
      if (!classForm.name.trim()) throw new Error('Classroom name is required');
      const c = await post('/classrooms', {
        name: classForm.name.trim(),
        dept: classForm.dept.trim(),
        year: classForm.year ? Number(classForm.year) : undefined,
        clg: classForm.clg.trim(),
      });
      setClassForm(emptyClass);
      show('ok', 'Classroom created');
      await loadClassrooms();
      setSelected(c._id);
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
      if (!studentForm.name.trim()) throw new Error('Student name is required');
      await post(`/classrooms/${selected}/users`, {
        name: studentForm.name.trim(),
        regNo: studentForm.regNo.trim(),
      });
      setStudentForm(emptyStudent);
      show('ok', 'Student added');
      loadStudents(selected);
      loadClassrooms();
    });
  };

  const deleteStudent = (id) => {
    if (!window.confirm('Remove this student?')) return;
    run(async () => {
      await request(`/users/${id}`, { method: 'DELETE' });
      show('ok', 'Student removed');
      loadStudents(selected);
      loadClassrooms();
    });
  };

  const addStar = (id) =>
    run(async () => {
      const value = Number(starValues[id] || 1);
      await post(`/users/${id}/stars`, { value });
      show('ok', `+${value} ⭐ added`);
      loadStudents(selected);
    });

  const copyLink = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/class/${selected}`);
    show('ok', 'Dashboard link copied');
  };

  const current = classrooms.find((c) => c._id === selected);

  return isAuth ? (
    <div className="container">
      <div className="admin-head">
        <motion.h1 className="title" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }}>
          ⚙️ Admin Panel
        </motion.h1>
        <Link to="/" className="back-link">View site →</Link>
      </div>

      {/* Create classroom */}
      <motion.form
        onSubmit={createClassroom}
        className="glass a-card"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <h2>➕ Create Classroom</h2>
        <div className="form-row">
          <input className="field" placeholder="Classroom name *" value={classForm.name}
            onChange={(e) => setClassForm({ ...classForm, name: e.target.value })} />
          <input className="field" placeholder="Department" value={classForm.dept}
            onChange={(e) => setClassForm({ ...classForm, dept: e.target.value })} />
          <input className="field" type="number" inputMode="numeric" min="1" max="6" placeholder="Year"
            value={classForm.year}
            onChange={(e) => setClassForm({ ...classForm, year: e.target.value })} />
          <input className="field" placeholder="College" value={classForm.clg}
            onChange={(e) => setClassForm({ ...classForm, clg: e.target.value })} />
          <button className="btn" type="submit">Create</button>
        </div>
      </motion.form>

      {/* Select classroom */}
      <motion.div
        className="glass a-card"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08 }}
      >
        <h2>🏫 Select Classroom</h2>
        <div className="pick-row">
          <select className="select" value={selected} onChange={(e) => setSelected(e.target.value)}>
            <option value="">-- choose a classroom --</option>
            {classrooms.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name} ({c.studentCount} students)
              </option>
            ))}
          </select>
          {selected && (
            <>
              <button className="btn btn-ghost" onClick={copyLink}>🔗 Copy link</button>
              <Link to={`/class/${selected}`} className="btn btn-ghost" style={{ textDecoration: 'none', textAlign: 'center' }}>
                Open dashboard
              </Link>
              <button className="btn btn-danger" onClick={deleteClassroom}>Delete</button>
            </>
          )}
        </div>
      </motion.div>

      <AnimatePresence>
        {selected && (
          <motion.div
            key={selected}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {/* Add student */}
            <form onSubmit={addStudent} className="glass a-card">
              <h2>🎓 Add Student to {current?.name}</h2>
              <div className="form-row two">
                <input className="field" placeholder="Student name *" value={studentForm.name}
                  onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })} />
                <input className="field" placeholder="Reg No (optional)" value={studentForm.regNo}
                  onChange={(e) => setStudentForm({ ...studentForm, regNo: e.target.value })} />
                <button className="btn" type="submit">Add</button>
              </div>
            </form>

            {/* Students */}
            <div className="glass a-card">
              <h2>🏆 {current?.name} · {students.length} students</h2>

              {students.length === 0 ? (
                <p className="muted">No students yet.</p>
              ) : (
                <ul className="a-list">
                  <AnimatePresence initial={false}>
                    {students.map((u, i) => {
                      const val = Number(starValues[u._id] || 1);
                      return (
                        <motion.li
                          key={u._id}
                          layout
                          className="glass a-student"
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 20 }}
                        >
                          <div className="a-top">
                            <div className="rank">#{i + 1}</div>
                            <div className="info">
                              <div className="name">{u.name}</div>
                              <div className="muted small">
                                {u.regNo || '—'}
                                {u.lastAt ? ` · ${new Date(u.lastAt).toLocaleDateString()}` : ''}
                              </div>
                            </div>
                            <div className="a-score">{u.total} ⭐</div>
                            <button
                              className="btn btn-danger btn-icon"
                              onClick={() => deleteStudent(u._id)}
                              aria-label="Remove student"
                            >
                              ✕
                            </button>
                          </div>

                          <div className="a-stars">
                            <div className="star-picker">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  className={`star-chip ${val === n ? 'active' : ''}`}
                                  onClick={() => setStarValues({ ...starValues, [u._id]: n })}
                                >
                                  {n}
                                </button>
                              ))}
                            </div>
                            <button className="btn" onClick={() => addStar(u._id)}>+ Add</button>
                          </div>
                        </motion.li>
                      );
                    })}
                  </AnimatePresence>
                </ul>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            className={`toast ${toast.type}`}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30 }}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  ) : (
    <div className="container">
      <div className="glass a-card" style={{ maxWidth: 400, margin: 'auto', textAlign: 'center' }}>
        <h2>🔒 Admin PIN</h2>
        <p className="muted">Enter the admin PIN to access the panel.</p>
        <form onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.target);
          const pin = formData.get('pin');
          if (pin === '2026') {
            setIsAuth(true);
          }
        }}>
          <input
            type="password"
            name="pin"
            placeholder="Admin PIN"
            className="field"
            style={{ marginBottom: 12 }}
          />
          <button type="submit" className="btn btn-primary w-3/12">
            🔒 PIN
          </button>
        </form>
      </div>
    </div>
  );
}