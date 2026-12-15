
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import "./home.css";

const API =
  import.meta.env.VITE_API_URL ||
  'https://dsu-codequest.vercel.app/api';

const container = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.1 },
  },
};

const item = {
  hidden: { opacity: 0, y: 25 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, ease: 'easeOut' },
  },
};

const classroomThemes = [
  { emoji: '💻', color: 'violet' },
  { emoji: '🚀', color: 'cyan' },
  { emoji: '⚡', color: 'pink' },
  { emoji: '🎯', color: 'green' },
  { emoji: '🧠', color: 'orange' },
  { emoji: '🔥', color: 'blue' },
];

export default function Home() {
  const [classrooms, setClassrooms] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadClassrooms = async () => {
    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API}/classrooms`);

      if (!response.ok) {
        throw new Error('Failed to load classrooms');
      }

      const data = await response.json();

      if (!Array.isArray(data)) {
        throw new Error('Invalid classroom data received');
      }

      setClassrooms(data);
    } catch {
      setError('Unable to load classrooms. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadClassrooms();
  }, []);

  const totalStudents = classrooms?.reduce(
    (total, classroom) =>
      total + (Number(classroom.studentCount) || 0),
    0
  ) ?? 0;

  return (
    <main className="home-page">
      <div className="home-container">

        {/* Navbar */}
        <motion.nav
          className="home-navbar"
          initial={{ opacity: 0, y: -15 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Link to="/" className="home-brand">
            <span className="brand-icon">⚡</span>
            <span>Code<span>Quest</span></span>
          </Link>

          <div className="home-nav-right">
            <span className="home-nav-status">
              <span className="home-status-dot" />
              Learning Arena
            </span>
          </div>
        </motion.nav>

        {/* Hero */}
        <section className="home-hero">
          <motion.div
            className="home-hero-content"
            initial={{ opacity: 0, y: 25 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <div className="home-eyebrow">
              <span>🏆</span>
              WELCOME TO CODEQUEST
            </div>

            <h1>
              Learn. Compete.
              <br />
              <span>Level Up.</span>
            </h1>

            <p>
              Every problem solved is progress.
              Every attempt makes you better.
              Choose your classroom and start your coding journey!
            </p>

            <a href="#classrooms" className="home-explore-btn">
              Explore Classrooms
              <span>↓</span>
            </a>
          </motion.div>

          <motion.div
            className="home-hero-art"
            initial={{ opacity: 0, scale: 0.8, rotate: -8 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 0.7, delay: 0.15 }}
          >
            <div className="hero-orbit orbit-one" />
            <div className="hero-orbit orbit-two" />

            <div className="hero-trophy">
              🏆
            </div>

            <div className="hero-float float-one">💻</div>
            <div className="hero-float float-two">⭐</div>
            <div className="hero-float float-three">🚀</div>
          </motion.div>
        </section>

        {/* Stats */}
        <motion.section
          className="home-stats"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
        >
          <div className="home-stat-card">
            <div className="home-stat-icon violet-icon">🏫</div>
            <div>
              <strong>
                {loading ? '—' : classrooms?.length ?? 0}
              </strong>
              <span>Classrooms</span>
            </div>
          </div>

          <div className="home-stat-card">
            <div className="home-stat-icon cyan-icon">👨‍🎓</div>
            <div>
              <strong>
                {loading ? '—' : totalStudents}
              </strong>
              <span>Students</span>
            </div>
          </div>

          <div className="home-stat-card">
            <div className="home-stat-icon pink-icon">⭐</div>
            <div>
              <strong>5</strong>
              <span>Star Levels</span>
            </div>
          </div>
        </motion.section>

        {/* Classroom section */}
        <section id="classrooms" className="home-classrooms">

          <div className="home-section-heading">
            <div>
              <div className="home-section-label">
                YOUR LEARNING SPACE
              </div>
              <h2>Choose your classroom</h2>
              <p>Select a classroom to explore its leaderboard.</p>
            </div>

            {!loading && !error && classrooms?.length > 0 && (
              <span className="classroom-count">
                {classrooms.length} AVAILABLE
              </span>
            )}
          </div>

          {/* Loading */}
          {loading && (
            <div className="home-classroom-grid">
              {[1, 2, 3].map(i => (
                <div key={i} className="home-skeleton" />
              ))}
            </div>
          )}

          {/* Error */}
          {!loading && error && (
            <div className="home-state-card">
              <div className="state-emoji">⚠️</div>
              <h3>Something went wrong</h3>
              <p>{error}</p>
              <button
                className="home-retry-btn"
                onClick={loadClassrooms}
              >
                ↻ Try Again
              </button>
            </div>
          )}

          {/* Empty state */}
          {!loading && !error && classrooms?.length === 0 && (
            <div className="home-state-card">
              <div className="state-emoji">🏫</div>
              <h3>No classrooms yet</h3>
              <p>
                Your classrooms will appear here once they are created.
              </p>
            </div>
          )}

          {/* Classroom cards */}
          {!loading && !error && classrooms?.length > 0 && (
            <motion.div
              className="home-classroom-grid"
              variants={container}
              initial="hidden"
              animate="show"
            >
              {classrooms.map((classroom, index) => {
                const theme =
                  classroomThemes[index % classroomThemes.length];

                return (
                  <motion.div
                    key={classroom._id}
                    variants={item}
                    whileHover={{ y: -7 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    <Link
                      to={`/class/${classroom._id}`}
                      className={`home-class-card theme-${theme.color}`}
                    >
                      <div className="class-card-top">
                        <div className="class-icon">
                          {theme.emoji}
                        </div>

                        <span className="class-arrow">↗</span>
                      </div>

                      <div className="class-card-content">
                        <div className="class-department">
                          {classroom.dept || 'GENERAL'}
                        </div>

                        <h3>{classroom.name}</h3>

                        <div className="class-year">
                          {classroom.year
                            ? `Academic Year ${classroom.year}`
                            : 'Classroom'}
                        </div>
                      </div>

                      <div className="class-card-footer">
                        <div className="class-students">
                          <span>👥</span>
                          <strong>
                            {Number(classroom.studentCount) || 0}
                          </strong>
                          <span>Students</span>
                        </div>

                        <span className="class-enter">
                          Enter Classroom →
                        </span>
                      </div>
                    </Link>
                  </motion.div>
                );
              })}
            </motion.div>
          )}
        </section>

        {/* Bottom banner */}
        <motion.footer
          className="home-footer"
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
        >
          <div className="footer-message">
            <span>💡</span>
            <div>
              <strong>Progress over perfection.</strong>
              <p>Don't just compete. Learn something new every day.</p>
            </div>
          </div>

          <span className="home-footer-brand">
            MADE FOR LEARNING 🚀
          </span>
        </motion.footer>

      </div>
    </main>
  );
}
