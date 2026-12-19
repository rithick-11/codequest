import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { studentApi, getSession, saveSession, clearSession } from './student';
import './quiz-student.css';

const LABELS = ['A', 'B', 'C', 'D'];
const empty = { name: '', regNo: '', pin: '', pin2: '' };
const pct = (n, t) => (t ? Math.round((n / t) * 100) : 0);
const digits = (v) => v.replace(/\D/g, '').slice(0, 6);

export default function QuizSection({ classroomId, onChange }) {
  const [session, setSession] = useState(() => getSession(classroomId));
  const [mode, setMode] = useState('register');
  const [form, setForm] = useState(empty);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState(null);
  const [picks, setPicks] = useState({});
  const [confirming, setConfirming] = useState(null);
  const [submitting, setSubmitting] = useState(null);
  const [notice, setNotice] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const prevStatus = useRef({});
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    setSession(getSession(classroomId));
    setItems(null);
    setPicks({});
    prevStatus.current = {};
  }, [classroomId]);

  const expire = useCallback(() => {
    clearSession(classroomId);
    setSession(null);
    setItems(null);
    setNotice('Your session expired. Please log in again.');
  }, [classroomId]);

  const load = useCallback(async () => {
    if (!session) return;
    try {
      const data = await studentApi(classroomId, `/classrooms/${classroomId}/quiz`);
      let revealedNow = false;
      data.items.forEach((i) => {
        const before = prevStatus.current[i.assignmentId];
        if (i.status === 'revealed' && before && before !== 'revealed') revealedNow = true;
        prevStatus.current[i.assignmentId] = i.status;
      });
      setItems(data.items);
      if (revealedNow) onChangeRef.current?.(); // refresh leaderboard when answers are revealed
    } catch (e) {
      if (e.status === 401) expire();
    }
  }, [classroomId, session, expire]);

  useEffect(() => {
    if (!session) return;
    load();
  }, [session, load]);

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
      if (mode === 'register') onChangeRef.current?.(); // new student appears on the leaderboard
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const lockIn = async (item) => {
    setSubmitting(item.assignmentId);
    try {
      await studentApi(classroomId, `/assignments/${item.assignmentId}/attempt`, {
        method: 'POST',
        body: JSON.stringify({ selected: picks[item.assignmentId] }),
      });
      setNotice('Answer submitted. You earned +1 ⭐ for taking part!');
      setTimeout(() => setNotice(''), 4000);
      onChangeRef.current?.();
    } catch (e) {
      if (e.status === 401) return expire();
      setNotice(e.message);
    } finally {
      setConfirming(null);
      setSubmitting(null);
      load();
    }
  };

  const refreshQuiz = async () => {
    setRefreshing(true);

    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const logout = () => {
    clearSession(classroomId);
    setSession(null);
    setItems(null);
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
  return (
    <section className="sq-card">
      <div className="sq-top">
        <div>
          <span className="sq-label">TODAY&apos;S QUEST</span>
          <h2>Hi, {session.name} 👋</h2>
        </div>
        <button className="sq-link" onClick={logout}>Log out</button>
      </div>

      {notice && <p className="sq-notice">{notice}</p>}

      {items === null ? (
        <p className="sq-sub">Loading...</p>
      ) : items.length === 0 ? (
        <div className="sq-empty">
          <span>⏳</span>
          <p>No question is live right now. Your trainer will start one during the practical session.</p>
        </div>
      ) : (
        <div className="sq-list">
          {items.map((item) => {
            const id = item.assignmentId;
            const answered = !!item.selected;
            const canAnswer = item.status === 'live' && !answered;
            const pick = picks[id];
            const r = item.result;

            return (
              <motion.article
                key={id}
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
                        onClick={() => {
                          setPicks({ ...picks, [id]: o.id });
                          setConfirming(null);
                        }}
                      >
                        <b>{LABELS[i]}</b>
                        <span>{o.text}</span>
                        {r && <em>{pct(r.counts[o.id], r.total)}%</em>}
                      </button>
                    );
                  })}
                </div>

                {canAnswer && (
                  confirming === id ? (
                    <div className="sq-confirm">
                      <p>Lock in this answer? You cannot change it afterwards.</p>
                      <button className="sq-btn" disabled={submitting === id} onClick={() => lockIn(item)}>
                        {submitting === id ? 'Submitting...' : 'Yes, submit'}
                      </button>
                      <button className="sq-btn ghost" onClick={() => setConfirming(null)}>Go back</button>
                    </div>
                  ) : (
                    <button className="sq-btn" disabled={!pick} onClick={() => setConfirming(id)}>
                      {pick ? 'Submit answer' : 'Pick an option'}
                    </button>
                  )
                )}

                {answered && !r && (
                  <p className="sq-status">
                    ✓ Answer submitted.{' '}
                    {item.status === 'closed' ? 'Submissions are closed.' : ''} Waiting for your trainer to reveal the answer.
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
                    <p className="sq-meta">{r.total} student{r.total === 1 ? '' : 's'} answered. The percentage next to each option shows how the class voted.</p>
                  </div>
                )}
              </motion.article>
            );
          })}
        </div>
      )}
    </section>
  );
}