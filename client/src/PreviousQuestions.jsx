
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { studentApi, getSession, clearSession } from './student';
import './previous-questions.css';

const LABELS = ['A', 'B', 'C', 'D'];

export default function PreviousQuestions() {
  const { id } = useParams();

  const [session, setSession] = useState(() => getSession(id));
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadQuestions = useCallback(async () => {
    if (!session) {
      setLoading(false);
      return;
    }

    try {
      setError('');

      const data = await studentApi(
        id,
        `/classrooms/${id}/quiz?scope=previous`
      );

      setItems(data.items || []);
    } catch (err) {
      if (err.status === 401) {
        clearSession(id);
        setSession(null);
      }

      setError(err.message || 'Unable to load previous questions.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id, session]);

  // Load once when the page opens or the student session changes.
  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadQuestions();
  };

  if (!session) {
    return (
      <main className="pq-page">
        <div className="pq-container">
          <h2>Student login required</h2>
          <p>Please log in to view your previous questions.</p>
          <Link to={`/class/${id}`} className="pq-back">
            ← Back to classroom
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="pq-page">
      <div className="pq-container">

        <nav className="pq-navbar">
          <Link to={`/class/${id}`} className="pq-brand">
            ⚡ Code<span>Quest</span>
          </Link>

          <div className="pq-actions">
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="pq-refresh"
            >
              {refreshing ? 'Refreshing...' : '↻ Refresh'}
            </button>

            <Link to={`/class/${id}`} className="pq-back">
              ← Dashboard
            </Link>
          </div>
        </nav>

        <header className="pq-hero">
          <span className="pq-label">YOUR LEARNING HISTORY</span>
          <h1>📚 Previous Questions</h1>
          <p>
            Hi {session.name}, review the questions assigned by your trainer
            and check your submitted answers.
          </p>

          <div className="pq-summary">
            <div>
              <strong>{items.length}</strong>
              <span>Questions assigned</span>
            </div>

            <div>
              <strong>{items.filter(item => item.selected).length}</strong>
              <span>Answers submitted</span>
            </div>

            <div>
              <strong>
                {items.filter(item => item.result?.isCorrect === true).length}
              </strong>
              <span>Correct answers</span>
            </div>
          </div>
        </header>

        {loading ? (
          <div className="pq-message">Loading your questions...</div>
        ) : error ? (
          <div className="pq-message pq-error">
            {error}
            <button onClick={handleRefresh}>Try again</button>
          </div>
        ) : items.length === 0 ? (
          <div className="pq-empty">
            <span>📭</span>
            <h2>No previous questions</h2>
            <p>Your trainer's assigned questions will appear here.</p>
          </div>
        ) : (
          <section className="pq-list">
            {items.map((item, index) => {
              const selectedOption = item.options.find(
                option => option.id === item.selected
              );

              const correctOption = item.result
                ? item.options.find(
                    option => option.id === item.result.correct
                  )
                : null;

              return (
                <motion.article
                  key={item.assignmentId}
                  className="pq-card"
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(index * 0.04, 0.4) }}
                >
                  <div className="pq-card-header">
                    <span className="pq-number">
                      QUESTION {index + 1}
                    </span>

                    <span className={`pq-status ${item.status}`}>
                      {item.status === 'revealed'
                        ? '✨ REVEALED'
                        : item.status === 'closed'
                        ? 'CLOSED'
                        : '● LIVE'}
                    </span>
                  </div>

                  <h2>{item.text}</h2>

                  {item.code && (
                    <pre className="pq-code">{item.code}</pre>
                  )}

                  <div className="pq-options">
                    {item.options.map((option, optionIndex) => {
                      const isMine = item.selected === option.id;
                      const isCorrect =
                        item.result?.correct === option.id;

                      return (
                        <div
                          key={option.id}
                          className={[
                            'pq-option',
                            isMine ? 'my-answer' : '',
                            item.result && isCorrect ? 'correct-answer' : '',
                            item.result && isMine && !item.result.isCorrect
                              ? 'incorrect-answer'
                              : ''
                          ].join(' ')}
                        >
                          <b>{LABELS[optionIndex]}</b>
                          <span>{option.text}</span>

                          {isMine && (
                            <small>Your answer</small>
                          )}

                          {item.result && isCorrect && (
                            <small>Correct answer</small>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="pq-result">
                    {!item.selected ? (
                      <p className="pq-muted">
                        You did not submit an answer for this question.
                      </p>
                    ) : !item.result ? (
                      <p className="pq-muted">
                        ✓ Your answer: <strong>
                          {selectedOption?.text || item.selected}
                        </strong>
                        <br />
                        Waiting for your trainer to reveal the result.
                      </p>
                    ) : (
                      <>
                        <p className={item.result.isCorrect ? 'pq-good' : 'pq-bad'}>
                          {item.result.isCorrect
                            ? `🎉 Correct answer! You earned +${item.result.bonusStars || 0} bonus stars.`
                            : '❌ Incorrect answer. Review the correct answer below.'}
                        </p>

                        <p>
                          <strong>Your answer:</strong>{' '}
                          {selectedOption?.text || item.selected}
                        </p>

                        <p>
                          <strong>Correct answer:</strong>{' '}
                          {correctOption?.text || item.result.correct}
                        </p>

                        {item.result.explanation && (
                          <div className="pq-explanation">
                            💡 {item.result.explanation}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </motion.article>
              );
            })}
          </section>
        )}

        <footer className="pq-footer">
          CODE. LEARN. REVIEW. REPEAT. 🚀
        </footer>
      </div>
    </main>
  );
}
