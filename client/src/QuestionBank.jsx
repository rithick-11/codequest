import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, logout } from './auth';
import BulkImport from './BulkImport';
import './Admin.css';
import './quiz.css';

const LETTERS = ['A', 'B', 'C', 'D'];
const blank = {
  id: null, locked: false, text: '', code: '', options: ['', '', '', ''],
  answer: 'A', explanation: '', tags: '', difficulty: 1, stars: 2,
};
const DIFFICULTY = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };

export default function QuestionBank() {
  const [questions, setQuestions] = useState([]);
  const [form, setForm] = useState(blank);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const notify = useCallback((type, text) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 3500);
  }, []);

  const load = useCallback(async () => {
    try {
      setQuestions(await api('/questions'));
    } catch (e) {
      notify('err', e.message);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    const body = {
      text: form.text,
      code: form.code,
      options: form.options,
      answer: form.answer,
      explanation: form.explanation,
      tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
      difficulty: Number(form.difficulty),
      stars: Number(form.stars),
    };
    try {
      if (form.id) await api(`/questions/${form.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/questions', { method: 'POST', body: JSON.stringify(body) });
      notify('ok', form.id ? 'Question updated' : 'Question added');
      setForm(blank);
      load();
    } catch (err) {
      notify('err', err.message);
    } finally {
      setBusy(false);
    }
  };

  const edit = (q) => {
    setForm({
      id: q._id, locked: q.locked, text: q.text, code: q.code || '',
      options: q.options.map((o) => o.text), answer: q.correct,
      explanation: q.explanation || '', tags: (q.tags || []).join(', '),
      difficulty: q.difficulty, stars: q.stars,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const remove = async (q) => {
    if (!window.confirm('Delete this question?')) return;
    try {
      await api(`/questions/${q._id}`, { method: 'DELETE' });
      notify('ok', 'Question deleted');
      load();
    } catch (e) {
      notify('err', e.message);
    }
  };

  const lock = form.locked;
  const visible = questions.filter((q) =>
    q.text.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="ad-page">
      <div className="ad-bg-orb ad-orb-one" />
      <div className="ad-bg-orb ad-orb-two" />

      <div className="ad-container">
        <nav className="ad-navbar">
          <Link to="/admin" className="ad-brand">
            <span className="ad-brand-icon">🧠</span>
            <span>QUESTION BANK</span>
            <span className="ad-admin-tag">ADMIN</span>
          </Link>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            <Link to="/admin" className="ad-nav-link">← Admin</Link>
            <button className="ad-secondary-btn" onClick={logout}>Logout</button>
          </div>
        </nav>

        {/* Create / edit */}
        <form className="ad-panel qz-panel" onSubmit={save}>
          <div className="ad-panel-heading">
            <div>
              <span className="ad-section-label">{form.id ? 'EDITING' : 'NEW QUESTION'}</span>
              <h2>{form.id ? 'Edit question' : 'Add a question'}</h2>
              {lock && <p>Students already answered this one. Only the explanation and tags can change.</p>}
            </div>
            {form.id && (
              <button type="button" className="ad-secondary-btn" onClick={() => setForm(blank)}>
                Cancel edit
              </button>
            )}
          </div>

          <textarea
            className="ad-input"
            placeholder="Question text *"
            value={form.text}
            disabled={lock}
            onChange={(e) => setForm({ ...form, text: e.target.value })}
          />
          <textarea
            className="ad-input qz-gap qz-mono"
            placeholder="Code snippet (optional)"
            value={form.code}
            disabled={lock}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
          />

          <p className="qz-hint">Four options. Select the radio button next to the correct one.</p>
          {LETTERS.map((L, i) => (
            <label key={L} className="qz-opt">
              <input
                type="radio"
                name="answer"
                checked={form.answer === L}
                disabled={lock}
                onChange={() => setForm({ ...form, answer: L })}
              />
              <span className="qz-letter">{L}</span>
              <input
                className="ad-input"
                placeholder={`Option ${L}`}
                value={form.options[i]}
                disabled={lock}
                onChange={(e) => {
                  const options = [...form.options];
                  options[i] = e.target.value;
                  setForm({ ...form, options });
                }}
              />
            </label>
          ))}

          <textarea
            className="ad-input qz-gap"
            placeholder="Explanation shown after the reveal (optional)"
            value={form.explanation}
            onChange={(e) => setForm({ ...form, explanation: e.target.value })}
          />

          <div className="qz-grid3 qz-gap">
            <input
              className="ad-input"
              placeholder="Tags, comma separated"
              value={form.tags}
              onChange={(e) => setForm({ ...form, tags: e.target.value })}
            />
            <select
              className="ad-input"
              value={form.difficulty}
              disabled={lock}
              onChange={(e) => setForm({ ...form, difficulty: e.target.value })}
            >
              <option value={1}>Easy</option>
              <option value={2}>Medium</option>
              <option value={3}>Hard</option>
            </select>
            <select
              className="ad-input"
              value={form.stars}
              disabled={lock}
              onChange={(e) => setForm({ ...form, stars: e.target.value })}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>Bonus: {n} ⭐ for a correct answer</option>
              ))}
            </select>
          </div>

          <button className="ad-primary-btn qz-gap" type="submit" disabled={busy}>
            {busy ? 'Saving...' : form.id ? 'Save changes' : 'Add question'}
          </button>
        </form>

        <BulkImport notify={notify} onDone={load} />

        {/* List */}
        <section className="ad-panel">
          <div className="ad-panel-heading">
            <div>
              <span className="ad-section-label">YOUR LIBRARY</span>
              <h2>🧠 Questions ({questions.length})</h2>
            </div>
          </div>

          <input
            className="ad-input qz-gap"
            placeholder="Search questions..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          {visible.length === 0 ? (
            <div className="ad-empty">
              <span>🧠</span>
              <h3>{questions.length ? 'No match' : 'No questions yet'}</h3>
              <p>{questions.length ? 'Try a different search.' : 'Add one above or import a JSON file.'}</p>
            </div>
          ) : (
            <ul className="ad-student-list" style={{ marginTop: 14 }}>
              {visible.map((q) => (
                <li key={q._id} className="qz-item">
                  <div className="qz-item-main">
                    <strong>{q.text}</strong>
                    {q.code && <pre className="qz-code">{q.code}</pre>}
                    <div className="qz-meta">
                      <span>⭐ {q.stars}</span>
                      <span>{DIFFICULTY[q.difficulty]}</span>
                      <span>Live in {q.usedIn} classroom{q.usedIn === 1 ? '' : 's'}</span>
                      {q.locked && <span className="qz-lock">🔒 has answers</span>}
                      {(q.tags || []).map((t) => <span key={t} className="qz-tag">#{t}</span>)}
                    </div>
                  </div>
                  <div className="qz-actions">
                    <button className="ad-secondary-btn" onClick={() => edit(q)}>Edit</button>
                    <button className="ad-danger-btn" onClick={() => remove(q)} disabled={q.locked}>Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {msg && (
        <div className={`ad-toast ${msg.type}`}>
          <span>{msg.type === 'ok' ? '✓' : '!'}</span>
          {msg.text}
        </div>
      )}
    </div>
  );
}