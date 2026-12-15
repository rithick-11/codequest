import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';

const API = import.meta.env.VITE_API_URL || 'https://dsu-codequest.vercel.app/api';

const container = { hidden: {}, show: { transition: { staggerChildren: 0.08 } } };
const item = { hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0 } };

export default function Home() {
  const [classrooms, setClassrooms] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${API}/classrooms`)
      .then((r) => r.json())
      .then(setClassrooms)
      .catch(() => setError('Failed to load classrooms'));
  }, []);

  return (
    <div className="container">
      <motion.h1
        className="title"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        🏆 Classroom Leaderboards
      </motion.h1>
      <p className="muted">Pick your classroom to see the rankings.</p>

      {error && <p className="error">{error}</p>}

      {!classrooms && !error && (
        <div className="grid">
          {[1, 2, 3].map((i) => <div key={i} className="skeleton" />)}
        </div>
      )}

      {classrooms && classrooms.length === 0 && <p className="muted">No classrooms yet.</p>}

      {classrooms && (
        <motion.div className="grid" variants={container} initial="hidden" animate="show">
          {classrooms.map((c) => (
            <motion.div
              key={c._id}
              variants={item}
              whileHover={{ y: -6, scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
            >
              <Link to={`/class/${c._id}`} className="glass class-card">
                <h3>{c.name}</h3>
                <div className="muted">
                  {c.dept || ''} {c.year ? `· Year ${c.year}` : ''}
                </div>
                <span className="pill">{c.studentCount} students</span>
              </Link>
            </motion.div>
          ))}
        </motion.div>
      )}
    </div>
  );
}