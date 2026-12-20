import { useCallback, useEffect, useState } from 'react';
import { api } from './auth';

const MAX_BYTES = 1024 * 1024;
const MAX_QUESTIONS = 100;

const TEMPLATE = {
  questions: [
    {
      text: 'What does this code print?',
      code: 'console.log(typeof null);',
      language: 'javascript',
      options: ['null', 'object', 'undefined', 'number'],
      answer: 'B',
      explanation: "typeof null returns 'object', a known JavaScript quirk.",
      tags: ['javascript', 'basics'],
      difficulty: 1,
      stars: 2,
    },
  ],
};

const AI_PROMPT = `Generate N multiple-choice questions about TOPIC for college students.
Return ONLY valid JSON (no markdown fences, no commentary) in exactly this shape:
{ "questions": [ { "text": "...", "code": "(optional code snippet)", "language": "(optional)", "options": ["text for A", "text for B", "text for C", "text for D"], "answer": "B", "explanation": "...", "tags": ["topic"], "difficulty": 1, "stars": 2 } ] }
Rules: exactly 4 distinct options; "answer" is one letter: A, B, C or D; difficulty is 1-3; stars is 1-5; text is under 1000 characters.`;

// Pasted text often comes from chat apps and phone keyboards: strip ``` fences and
// turn curly quotes into straight ones. Only used if the text does not parse as-is.
const tidy = (text) =>
  text
    .replace(/^\uFEFF/, '')
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u00A0/g, ' ')
    .trim();

function parseJson(text) {
  try {
    return { value: JSON.parse(text.replace(/^\uFEFF/, '').trim()), fixed: false };
  } catch (firstError) {
    try {
      return { value: JSON.parse(tidy(text)), fixed: true };
    } catch {
      throw firstError;
    }
  }
}

export default function BulkImport({ notify, onDone }) {
  const [tab, setTab] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches ? 'paste' : 'file'
  );
  const [pasted, setPasted] = useState('');
  const [list, setList] = useState(null);
  const [preview, setPreview] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [sourceLabel, setSourceLabel] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);

  const loadHistory = useCallback(async () => {
    try { setHistory(await api('/questions/imports')); } catch { /* ignore */ }
  }, []);
  useEffect(() => { loadHistory(); }, [loadHistory]);

  const clearPreview = () => {
    setList(null);
    setPreview(null);
    setPicked(new Set());
    setSourceLabel('');
    setError('');
  };

  // shared by file upload and pasted text
  const checkJson = async (text, label) => {
    clearPreview();

    if (!text.trim()) return setError('Paste your JSON first');
    if (text.length > MAX_BYTES) return setError('The JSON is larger than 1 MB');

    let parsed, fixed;
    try {
      ({ value: parsed, fixed } = parseJson(text));
    } catch (err) {
      return setError(`This is not valid JSON: ${err.message}`);
    }

    const arr = Array.isArray(parsed) ? parsed : parsed?.questions;
    if (!Array.isArray(arr) || !arr.length) {
      return setError('Expected a "questions" array with at least one question');
    }
    if (arr.length > MAX_QUESTIONS) {
      return setError(`Too many questions (${arr.length}). The maximum is ${MAX_QUESTIONS} per import`);
    }

    setBusy(true);
    try {
      const p = await api('/questions/bulk/validate', {
        method: 'POST',
        body: JSON.stringify({ questions: arr }),
      });
      setList(arr);
      setPreview(p);
      setSourceLabel(fixed ? `${label} (quotes auto-fixed)` : label);
      setPicked(new Set(p.valid.map((v) => v.index))); // duplicates start unticked
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    clearPreview();

    if (!file.name.toLowerCase().endsWith('.json')) return setError('Please choose a .json file');
    if (file.size > MAX_BYTES) return setError('The file is larger than 1 MB');

    checkJson(await file.text(), file.name);
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return notify('err', 'Your clipboard is empty');
      setPasted(text);
    } catch {
      notify('err', 'Could not read the clipboard. Long-press inside the box and choose Paste');
    }
  };

  const toggle = (i) =>
    setPicked((s) => {
      const n = new Set(s);
      n.has(i) ? n.delete(i) : n.add(i);
      return n;
    });

  const doImport = async () => {
    const dupPicked = preview.duplicates.some((d) => picked.has(d.index));
    setBusy(true);
    try {
      const r = await api('/questions/bulk', {
        method: 'POST',
        body: JSON.stringify({ questions: list, include: [...picked], allowDuplicates: dupPicked }),
      });
      notify('ok', `Imported ${r.imported} question${r.imported === 1 ? '' : 's'}`);
      clearPreview();
      setPasted('');
      loadHistory();
      onDone?.();
    } catch (err) {
      notify('err', err.message);
    } finally {
      setBusy(false);
    }
  };

  const undo = async (batchId) => {
    if (!window.confirm('Remove every question from this import? (Questions students already answered are kept.)')) return;
    try {
      const r = await api(`/questions/bulk/${batchId}`, { method: 'DELETE' });
      notify('ok', `Removed ${r.removed}${r.kept ? `, kept ${r.kept} that have answers` : ''}`);
      loadHistory();
      onDone?.();
    } catch (err) {
      notify('err', err.message);
    }
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(TEMPLATE, null, 2)], { type: 'application/json' })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'questions-template.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const copy = async (text, message) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('ok', message);
    } catch {
      notify('err', 'Could not copy');
    }
  };

  const Row = ({ index, question, note }) => (
    <div className="qz-prev-row">
      <input type="checkbox" checked={picked.has(index)} onChange={() => toggle(index)} />
      <details>
        <summary>
          <b>#{index}</b> {question.text}
          {note && <em className="qz-note"> · {note}</em>}
        </summary>
        {question.code && <pre className="qz-code">{question.code}</pre>}
        <ol className="qz-options">
          {question.options.map((o) => (
            <li key={o.id} className={o.id === question.correct ? 'correct' : ''}>
              <b>{o.id}</b> {o.text}{o.id === question.correct && ' ✓'}
            </li>
          ))}
        </ol>
        {question.explanation && <p className="qz-hint">💡 {question.explanation}</p>}
      </details>
    </div>
  );

  return (
    <section className="ad-panel">
      <div className="ad-panel-heading">
        <div>
          <span className="ad-section-label">BULK IMPORT</span>
          <h2>📥 Import from JSON</h2>
          <p>Upload a file or paste the JSON, check the preview, then confirm. Nothing is saved until you press Import.</p>
        </div>
      </div>

      <div className="qz-tabs">
        <button className={tab === 'file' ? 'active' : ''} onClick={() => setTab('file')}>📄 Upload file</button>
        <button className={tab === 'paste' ? 'active' : ''} onClick={() => setTab('paste')}>📋 Paste JSON</button>
      </div>

      {tab === 'file' ? (
        <div className="qz-toolbar">
          <label className="ad-primary-btn" style={{ cursor: 'pointer' }}>
            {busy && !preview ? 'Checking...' : '📄 Choose JSON file'}
            <input type="file" accept=".json,application/json" hidden onChange={onFile} disabled={busy} />
          </label>
          <button className="ad-secondary-btn" onClick={download}>⬇ Download template</button>
          <button className="ad-secondary-btn" onClick={() => copy(AI_PROMPT, 'AI prompt copied. Paste it into any AI tool')}>
            🤖 Copy AI prompt
          </button>
        </div>
      ) : (
        <div className="qz-paste">
          <textarea
            className="ad-input qz-mono"
            placeholder={'Paste your JSON here, for example:\n{ "questions": [ { "text": "...", "options": ["A","B","C","D"], "answer": "B" } ] }'}
            value={pasted}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(e) => setPasted(e.target.value)}
          />
          <div className="qz-toolbar">
            <button
              className="ad-primary-btn"
              disabled={busy || !pasted.trim()}
              onClick={() => checkJson(pasted, 'Pasted JSON')}
            >
              {busy && !preview ? 'Checking...' : '✔ Check JSON'}
            </button>
            <button className="ad-secondary-btn" onClick={pasteFromClipboard}>📋 Paste from clipboard</button>
            <button className="ad-secondary-btn" onClick={() => copy(JSON.stringify(TEMPLATE, null, 2), 'Template copied')}>
              Copy template
            </button>
            <button className="ad-secondary-btn" onClick={() => copy(AI_PROMPT, 'AI prompt copied. Paste it into any AI tool')}>
              🤖 Copy AI prompt
            </button>
            {pasted && (
              <button className="ad-secondary-btn" onClick={() => { setPasted(''); clearPreview(); }}>
                Clear
              </button>
            )}
          </div>
          <p className="qz-hint">
            Tip: copy the AI prompt, paste it into any AI tool, then copy its answer and paste it here.
            Code fences and curly quotes are cleaned up automatically.
          </p>
        </div>
      )}

      {error && <div className="qz-error">{error}</div>}

      {preview && (
        <div className="qz-preview">
          <p className="qz-summary">
            <b>{sourceLabel}</b>
            <span className="ok">{preview.valid.length} valid</span>
            <span className="bad">{preview.invalid.length} invalid</span>
            <span className="dup">{preview.duplicates.length} duplicate</span>
          </p>

          {preview.valid.length > 0 && (
            <>
              <h4>
                Ready to import
                <button className="qz-link" onClick={() => setPicked(new Set([...picked, ...preview.valid.map((v) => v.index)]))}>all</button>
                <button className="qz-link" onClick={() => setPicked(new Set([...picked].filter((i) => !preview.valid.some((v) => v.index === i))))}>none</button>
              </h4>
              {preview.valid.map((v) => <Row key={v.index} {...v} />)}
            </>
          )}

          {preview.duplicates.length > 0 && (
            <>
              <h4>Duplicates (skipped unless you tick them)</h4>
              {preview.duplicates.map((d) => <Row key={d.index} {...d} note={d.reason} />)}
            </>
          )}

          {preview.invalid.length > 0 && (
            <>
              <h4>Needs fixing (will not be imported)</h4>
              {preview.invalid.map((v) => (
                <div key={v.index} className="qz-invalid">
                  <b>Question {v.index}</b>{v.text && <> · {v.text}</>}
                  <ul>{v.errors.map((m) => <li key={m}>{m}</li>)}</ul>
                </div>
              ))}
            </>
          )}

          {preview.warnings.length > 0 && (
            <p className="qz-hint">
              ⚠ {preview.warnings.map((w) => `Question ${w.index}: ${w.messages.join(', ')}`).join(' · ')}
            </p>
          )}

          <div className="qz-toolbar">
            <button className="ad-primary-btn" disabled={busy || picked.size === 0} onClick={doImport}>
              {busy ? 'Importing...' : `Import ${picked.size} question${picked.size === 1 ? '' : 's'}`}
            </button>
            <button className="ad-secondary-btn" onClick={clearPreview}>Cancel</button>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="qz-history">
          <h4>Recent imports</h4>
          {history.map((h) => (
            <div key={h._id} className="qz-history-row">
              <span>{new Date(h.importedAt).toLocaleString()} · {h.count} questions</span>
              <button className="ad-danger-btn" onClick={() => undo(h._id)}>Undo</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}