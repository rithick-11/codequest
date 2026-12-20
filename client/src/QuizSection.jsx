import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { studentApi, getSession, saveSession, clearSession } from './student';
import { getSocket, useClassEvents, useSocketConnected } from './socket';
import './quiz-student.css';

const LABELS = ['A', 'B', 'C', 'D'];
const JITTER_MS = 2000;     // spread many phones over 2 seconds
const FALLBACK_MS = 60000;  // slow poll, only while the socket is down
const STALE_MS = 30000;     // reload when returning to the tab after this long
const empty = { name: '', regNo: '', pin: '', pin2: '' };
const digits = (v) => v.replace(/\D/g, '').slice(0, 6);
const pct = (n, t) => (t ? Math.round((n / t) * 100) : 0);

export default function QuizSection({ classroomId, onChange }) {
  const [session, setSession] = useState(() => getSession(classroomId));
  const [mode, setMode] = useState('register');
  const [form, setForm] = useState(empty);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const [item, setItem] = useState(undefined); // undefined = loading, null = nothing started yet
  const [previousCount, setPreviousCount] = useState(0);
  const [pick, setPick] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState('');

  const connected = useSocketConnected();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const lastLoad = useRef(0);
  const loadTimer = useRef(null);

  useEffect(() => {
    setSession(getSession(classroomId));
    setItem(undefined);
  }, [classroomId]);

  // a different question starts with a clean selection
  useEffect(() => {
    setPick(null);
    setConfirming(false);
  }, [item?.assignmentId]);

  const expire = useCallback(() => {
    clearSession(classroomId);
    setSession(null);
    setItem(undefined);
    setNotice('Your session expired. Please log in again.');
  }, [classroomId]);

  const load = useCallback(async () => {
    if (!session) return;
    lastLoad.current = Date.now();
    try {
      const data = await studentApi(classroomId, `/classrooms/${classroomId}/quiz?scope=current`);
      setItem(data.items[0] || null);
      setPreviousCount(data.previousCount || 0);
    } catch (e) {
      if (e.status === 401) return expire();
      setNotice(e.message);
      setItem((p) => (p === undefined ? null : p));
    }
  }, [classroomId, session, expire]);

  // load once when the page opens
  useEffect(() => {
    if (session) load();
  }, [session, load]);

  // realtime: the server says "something changed", then we fetch our own data once
  const scheduleLoad = useCallback(() => {
    clearTimeout(loadTimer.current);
    loadTimer.current = setTimeout(load, Math.random() * JITTER_MS);
  }, [load]);
  useEffect(() => () => clearTimeout(loadTimer.current), []);

  useClassEvents(session ? classroomId : null, {
    'quiz:changed': scheduleLoad,
    resync: load,
  });

  // safety net: slow poll only while the socket is down, and a reload when returning to the tab
  useEffect(() => {
    if (!session) return;
    const timer = setInterval(() => {
      if (document.hidden || getSocket().connected) return;
      load();
    }, FALLBACK_MS);
    const onVisible = () => {
      if (!document.hidden && Date.now() - lastLoad.current > STALE_MS) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [session, load]);

  const refresh = async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
    onChangeRef.current?.();
  };

  const submitAuth = async (e) => {
    e.preventDefault();
    setFormError('');
    if (mode === 'register' && form.pin !== form.pin2) {
      return setFormError('The two PINs do not match');
    }
    setBusy(true);
    try {
      const path = mode === 'register' ? 'register' : 'student-login';
      const body =
        mode === 'register'
          ? { name: form.name, regNo: form.regNo, pin: form.pin }
          : { regNo: form.regNo, pin: form.pin };
      const data = await studentApi(classroomId, `/classrooms/${classroomId}/${path}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      saveSession(classroomId, { token: data.token, name: data.student.name, regNo: data.student.regNo });
      setSession(getSession(classroomId));
      setForm(empty);
      setNotice('');
      if (mode === 'register') onChangeRef.current?.();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const lockIn = async () => {
    setSubmitting(true);
    try {
      await studentApi(classroomId, `/assignments/${item.assignmentId}/attempt`, {
        method: 'POST',
        body: JSON.stringify({ selected: pick }),
      });
      setItem((prev) => ({ ...prev, selected: pick })); // no extra API call
      setNotice('Answer submitted. You earned +1 ⭐ for taking part!');
      setTimeout(() => setNotice(''), 4000);
      onChangeRef.current?.();
    } catch (e) {
      if (e.status === 401) return expire();
      setNotice(e.message);
      load(); // the question may have closed, so resync once
    } finally {
      setConfirming(false);
      setSubmitting(false);
    }
  };

  const logout = () => {
    clearSession(classroomId);
    setSession(null);
    setItem(undefined);
    setNotice('');
  };

  /* ---------- not logged in ---------- */
  if (!session) {
    return (
      <section className="sq-card">
        <span className="sq-label">TODAY&apos;S QUEST</span>
        <h2>🧠 Join the class quiz</h2>
        <p className="sq-sub">Answer on your own phone. Nobody sees what you chose.</p>

        <div className="sq-tabs">
          <button className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setFormError(''); }}>
            New here? Register
          </button>
          <button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setFormError(''); }}>
            I already registered
          </button>
        </div>

        <form className="sq-form" onSubmit={submitAuth}>
          {mode === 'register' && (
            <input
              placeholder="Your name"
              value={form.name}
              maxLength={60}
              autoComplete="name"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          )}
          <input
            placeholder="Register number"
            value={form.regNo}
            maxLength={20}
            autoCapitalize="characters"
            onChange={(e) => setForm({ ...form, regNo: e.target.value })}
          />
          <input
            type="password"
            inputMode="numeric"
            placeholder={mode === 'register' ? 'Create a PIN (4-6 digits)' : 'Your PIN'}
            value={form.pin}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            onChange={(e) => setForm({ ...form, pin: digits(e.target.value) })}
          />
          {mode === 'register' && (
            <input
              type="password"
              inputMode="numeric"
              placeholder="Confirm PIN"
              value={form.pin2}
              autoComplete="new-password"
              onChange={(e) => setForm({ ...form, pin2: digits(e.target.value) })}
            />
          )}

          {formError && <p className="sq-error">{formError}</p>}
          {notice && <p className="sq-notice">{notice}</p>}

          <button className="sq-btn" type="submit" disabled={busy}>
            {busy ? 'Please wait...' : mode === 'register' ? 'Register and join' : 'Log in'}
          </button>
        </form>

        {mode === 'register' ? (
          <p className="sq-hint">
            Remember your PIN. You need it to log in on another phone. Each register number can be used only once.
          </p>
        ) : (
          <p className="sq-hint">Forgot your PIN? Ask your trainer to give you a new one.</p>
        )}
      </section>
    );
  }

  /* ---------- logged in ---------- */
  const answered = !!item?.selected;
  const canAnswer = item?.status === 'live' && !answered;
  const r = item?.result;

  return (
    <section className="sq-card">
      <div className="sq-top">
        <div>
          <span className="sq-label">TODAY&apos;S QUEST</span>
          <h2>Hi, {session.name} 👋</h2>
        </div>
        <div className="sq-top-actions">
          <span className={`sq-conn ${connected ? 'on' : 'off'}`}>
            {connected ? '● Live' : '○ Reconnecting'}
          </span>
          <button className="sq-link" onClick={refresh} disabled={refreshing}>
            {refreshing ? 'Refreshing...' : '↻ Refresh'}
          </button>
          <button className="sq-link" onClick={logout}>Log out</button>
        </div>
      </div>

      {notice && <p className="sq-notice">{notice}</p>}

      {item === undefined ? (
        <p className="sq-sub">Loading...</p>
      ) : item === null ? (
        <div className="sq-empty">
          <span>⏳</span>
          <p>No question has started yet. It will appear here automatically when your trainer starts one.</p>
        </div>
      ) : (
        <motion.article
          key={item.assignmentId}
          className="sq-q"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="sq-q-head">
            <span className={`sq-badge ${item.status}`}>
              {item.status === 'live' ? '● LIVE' : item.status === 'closed' ? 'CLOSED' : '✨ REVEALED'}
            </span>
            <span className="sq-meta">
              {item.status === 'live' && item.closesAt
                ? `closes ${new Date(item.closesAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : `Bonus ${item.bonusStars} ⭐ if correct`}
            </span>
          </div>

          <p className="sq-text">{item.text}</p>
          {item.code && <pre className="sq-code">{item.code}</pre>}

          <div className="sq-options">
            {item.options.map((o, i) => {
              const cls = ['sq-opt'];
              if (item.selected === o.id) cls.push('mine');
              else if (canAnswer && pick === o.id) cls.push('picked');
              if (r) {
                if (o.id === r.correct) cls.push('right');
                else if (item.selected === o.id) cls.push('wrong');
              }
              return (
                <button
                  key={o.id}
                  type="button"
                  className={cls.join(' ')}
                  disabled={!canAnswer}
                  onClick={() => { setPick(o.id); setConfirming(false); }}
                >
                  <b>{LABELS[i]}</b>
                  <span>{o.text}</span>
                  {r && <em>{pct(r.counts[o.id], r.total)}%</em>}
                </button>
              );
            })}
          </div>

          {canAnswer && (
            confirming ? (
              <div className="sq-confirm">
                <p>Lock in this answer? You cannot change it afterwards.</p>
                <button className="sq-btn" disabled={submitting} onClick={lockIn}>
                  {submitting ? 'Submitting...' : 'Yes, submit'}
                </button>
                <button className="sq-btn ghost" onClick={() => setConfirming(false)}>Go back</button>
              </div>
            ) : (
              <button className="sq-btn" disabled={!pick} onClick={() => setConfirming(true)}>
                {pick ? 'Submit answer' : 'Pick an option'}
              </button>
            )
          )}

          {answered && !r && (
            <p className="sq-status">
              ✓ Answer submitted.{item.status === 'closed' ? ' Submissions are closed.' : ''} Waiting for your trainer to reveal the answer.
            </p>
          )}
          {!answered && !r && item.status === 'closed' && (
            <p className="sq-status muted">Submissions closed. You did not answer this one.</p>
          )}

          {r && (
            <div className="sq-result">
              {answered ? (
                <p className={r.isCorrect ? 'good' : 'bad'}>
                  {r.isCorrect
                    ? `🎉 Correct! +${r.bonusStars} ⭐ bonus`
                    : 'Not this time. You still earned a star for trying, and now you know!'}
                </p>
              ) : (
                <p className="bad">You did not answer this one.</p>
              )}
              {r.explanation && <p className="sq-explain">💡 {r.explanation}</p>}
              <p className="sq-meta">
                {r.total} student{r.total === 1 ? '' : 's'} answered. The percentage next to each option shows how the class voted.
                The next question will appear here when your trainer starts it.
              </p>
            </div>
          )}
        </motion.article>
      )}

      {previousCount > 0 && (
        <Link to={`/class/${classroomId}/previous-questions`} className="sq-prev-link">
          📚 {previousCount} previous question{previousCount === 1 ? '' : 's'} and results →
        </Link>
      )}
    </section>
  );
}