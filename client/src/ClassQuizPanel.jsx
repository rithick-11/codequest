import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './auth';
import './quiz.css';
import { useClassEvents, refreshSocketAuth } from './socket';

const LABEL = { hidden: 'Hidden', live: 'Live', closed: 'Closed', revealed: 'Revealed' };
const FILTERS = ['all', 'live', 'hidden', 'closed', 'revealed'];
const LETTERS = ['A', 'B', 'C', 'D'];

export default function ClassQuizPanel({ classroomId, classroomName, notify }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [timers, setTimers] = useState({});
  const [showAnswers, setShowAnswers] = useState(false); // presentation mode: answers hidden by default
  const [openId, setOpenId] = useState(null);
  const [results, setResults] = useState(null);

  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  const say = (type, text) => notifyRef.current?.(type, text);

  const load = useCallback(async () => {
    try {
      setRows(await api(`/classrooms/${classroomId}/assignments`));
    } catch (e) {
      notifyRef.current?.('err', e.message);
    } finally {
      setLoading(false);
    }
  }, [classroomId]);

  const loadResults = useCallback(async (qid) => {
    try {
      setResults(await api(`/classrooms/${classroomId}/assignments/${qid}/results`));
    } catch (e) {
      notifyRef.current?.('err', e.message);
    }
  }, [classroomId]);

  // reconnect so the server knows we are an admin (it reads the token at connect time)
  useEffect(() => { refreshSocketAuth(); }, []);

  useClassEvents(classroomId, {
    // live "N submitted" counter
    submission: (d) => {
      if (d.classroomId !== classroomId) return;
      setRows((rs) => rs.map((r) =>
        r.question._id === d.questionId ? { ...r, submissions: r.submissions + 1 } : r
      ));
    },
    // a timer ended on the server
    'quiz:expired': (d) => { if (d.classroomId === classroomId) load(); },
    resync: () => { load(); },
  });

  // load once when the classroom changes (no timers, no polling)
  useEffect(() => {
    setLoading(true);
    setOpenId(null);
    setResults(null);
    load();
  }, [load]);

  const refresh = () => {
    load();
    if (openId) loadResults(openId);
  };

  const setStatus = async (qid, status) => {
    try {
      await api(`/classrooms/${classroomId}/assignments/${qid}`, {
        method: 'PUT',
        body: JSON.stringify({ status, minutes: Number(timers[qid]) || undefined }),
      });
      await load();
    } catch (e) {
      say('err', e.message);
    }
  };

  const reveal = async (qid) => {
    if (!window.confirm('Reveal the answer to the class? Bonus stars are awarded now and this cannot be undone.')) return;
    try {
      const r = await api(`/classrooms/${classroomId}/assignments/${qid}/reveal`, { method: 'POST' });
      say('ok', `Revealed. ${r.graded} answer${r.graded === 1 ? '' : 's'} graded`);
      await load();
      if (openId === qid) loadResults(qid);
    } catch (e) {
      say('err', e.message);
    }
  };

  const toggleResults = (qid) => {
    if (openId === qid) {
      setOpenId(null);
      setResults(null);
    } else {
      setOpenId(qid);
      setResults(null);
      loadResults(qid);
    }
  };

  const visible = rows.filter((r) => filter === 'all' || r.status === filter);

  return (
    <section className="ad-panel qz-panel">
      <div className="ad-panel-heading">
        <div>
          <span className="ad-section-label">CLASSROOM QUIZ</span>
          <h2>🧠 Questions for {classroomName}</h2>
          <p>Every question in your bank appears here. Only one question can be live at a time.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="ad-secondary-btn" onClick={refresh}>↻ Refresh</button>
          <button className="ad-secondary-btn" onClick={() => setShowAnswers(!showAnswers)}>
            {showAnswers ? '🙈 Hide answers' : '👁 Show answers'}
          </button>
        </div>
      </div>

      {!showAnswers && (
        <p className="qz-hint">Presentation mode: correct answers and option counts are hidden.</p>
      )}

      <div className="qz-filters">
        {FILTERS.map((f) => (
          <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : LABEL[f]}
            {' '}({f === 'all' ? rows.length : rows.filter((r) => r.status === f).length})
          </button>
        ))}
      </div>

      {loading ? (
        <p className="qz-hint">Loading...</p>
      ) : rows.length === 0 ? (
        <div className="ad-empty">
          <span>🧠</span>
          <h3>Your question bank is empty</h3>
          <p><Link to="/admin/questions" className="ad-nav-link">Add or import questions →</Link></p>
        </div>
      ) : visible.length === 0 ? (
        <p className="qz-hint">No questions in this view.</p>
      ) : (
        <ul className="qz-cards">
          {visible.map((r) => {
            const q = r.question;
            const revealed = r.status === 'revealed';
            const showAns = showAnswers || revealed;
            return (
              <li key={q._id} className="qz-card">
                <div className="qz-card-top">
                  <span className={`qz-badge ${r.status}`}>{LABEL[r.status]}</span>
                  {r.status !== 'hidden' && <span className="qz-subs">{r.submissions} submitted</span>}
                  {r.status === 'live' && r.closesAt && (
                    <span className="qz-subs">closes {new Date(r.closesAt).toLocaleTimeString()}</span>
                  )}
                </div>

                <p className="qz-text">{q.text}</p>
                {q.code && <pre className="qz-code">{q.code}</pre>}
                <ol className="qz-options">
                  {q.options.map((o) => (
                    <li key={o.id} className={showAns && o.id === q.correct ? 'correct' : ''}>
                      <b>{o.id}</b> {o.text}{showAns && o.id === q.correct && ' ✓'}
                    </li>
                  ))}
                </ol>

                <div className="qz-controls">
                  {(r.status === 'hidden' || r.status === 'closed') && (
                    <>
                      <select
                        className="ad-input qz-timer"
                        value={timers[q._id] || ''}
                        onChange={(e) => setTimers({ ...timers, [q._id]: e.target.value })}
                      >
                        <option value="">No timer</option>
                        {[5, 10, 15, 30].map((m) => <option key={m} value={m}>{m} min</option>)}
                      </select>
                      <button className="ad-primary-btn" onClick={() => setStatus(q._id, 'live')}>
                        {r.status === 'closed' ? '↻ Reopen' : '▶ Go live'}
                      </button>
                    </>
                  )}
                  {r.status === 'live' && (
                    <button className="ad-secondary-btn" onClick={() => setStatus(q._id, 'closed')}>⏹ Close</button>
                  )}
                  {(r.status === 'live' || r.status === 'closed') && (
                    <button className="ad-reward-btn" onClick={() => reveal(q._id)}>✨ Reveal answer</button>
                  )}
                  {(r.status === 'live' || r.status === 'closed') && (
                    <button className="ad-secondary-btn" onClick={() => setStatus(q._id, 'hidden')}>Hide</button>
                  )}
                  {r.status !== 'hidden' && (
                    <button className="ad-secondary-btn" onClick={() => toggleResults(q._id)}>
                      {openId === q._id ? 'Close results' : '📊 Results'}
                    </button>
                  )}
                </div>

                {openId === q._id && results && (
                  <div className="qz-results">
                    <p><b>{results.submitted}</b> of {results.total} students submitted</p>

                    {showAns ? (
                      <>
                        {LETTERS.map((L) => {
                          const pct = results.submitted ? (results.counts[L] / results.submitted) * 100 : 0;
                          return (
                            <div key={L} className="qz-bar-row">
                              <b>{L}</b>
                              <div className="qz-bar"><div style={{ width: `${pct}%` }} className={L === q.correct ? 'right' : ''} /></div>
                              <span>{results.counts[L]}</span>
                            </div>
                          );
                        })}
                        <div className="qz-students">
                          {results.students.map((s) => (
                            <span key={s._id} className={s.answered ? (s.isCorrect === null ? 'done' : s.isCorrect ? 'right' : 'wrong') : 'todo'}>
                              {s.name}{s.answered ? ` · ${s.selected}` : ' · not yet'}
                            </span>
                          ))}
                        </div>
                      </>
                    ) : (
                      <p className="qz-hint">Turn on “Show answers” to see the breakdown and who has not answered.</p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}