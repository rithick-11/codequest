import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { api, getToken, setToken } from './auth';
import './Admin.css';

export default function AdminGate({ children }) {
  const [authed, setAuthed] = useState(!!getToken());
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const off = () => setAuthed(false);
    window.addEventListener('auth-expired', off);
    return () => window.removeEventListener('auth-expired', off);
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token } = await api('/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setToken(token);
      setPassword('');
      setAuthed(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (authed) return children;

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
        <div className="ad-login-icon"><span>🔐</span></div>
        <span className="ad-eyebrow">CODEQUEST MANAGEMENT</span>
        <h1>Admin Access</h1>
        <p>Enter the admin password to continue.</p>

        <form onSubmit={submit}>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Admin password"
            className="ad-input ad-pin-input"
            autoComplete="current-password"
            autoFocus
          />
          {error && <p style={{ color: '#ff8494', fontSize: 13, margin: '0 0 12px' }}>{error}</p>}
          <button type="submit" className="ad-primary-btn ad-login-btn" disabled={busy || !password}>
            {busy ? 'Checking...' : 'Unlock Dashboard →'}
          </button>
        </form>

        <Link to="/" className="ad-back-link">← Back to website</Link>
      </motion.div>
    </div>
  );
}