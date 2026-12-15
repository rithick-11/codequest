
import { Link } from 'react-router-dom';

import './rules.css';

const LEVELS = [
  {
    stars: 5,
    emoji: '🚀',
    label: 'Star Performer',
    subtitle: 'Exceptional performance',
    color: 'gold',
    items: [
      'Solve a problem on stage in front of the class',
      'Give a clear explanation of your answer',
    ],
  },
  {
    stars: 4,
    emoji: '🎯',
    label: 'Spot On',
    subtitle: 'Accurate and confident',
    color: 'green',
    items: [
      'Give the correct logic for a problem',
      'Say the correct answer to a question',
    ],
  },
  {
    stars: 3,
    emoji: '🐞',
    label: 'Smart Thinker',
    subtitle: 'Creative problem solving',
    color: 'blue',
    items: [
      'Find and fix a bug in the code',
      'Share a different way to solve the same problem',
      'Correct answer after a small hint',
    ],
  },
  {
    stars: 2,
    emoji: '💪',
    label: 'Brave Learner',
    subtitle: 'Effort makes progress',
    color: 'purple',
    items: [
      'Try to answer, even if it is wrong',
      'Give a partly correct answer or a good first attempt',
      'Ask a good doubt or question',
      'Help a classmate understand something',
    ],
  },
  {
    stars: 1,
    emoji: '🙋',
    label: 'Active Member',
    subtitle: 'Participation matters',
    color: 'pink',
    items: [
      'Take part in the practical task',
    ],
  },
];

export default function Rules() {
  return (
    <div className="rules-page">
      <div className="rules-container">

        {/* Navigation */}
        <Link to="/" className="rules-back">
          <span>←</span> Back to Leaderboard
        </Link>

        {/* Hero */}
        <header className="rules-hero">
          <div className="rules-hero-icon">🏆</div>

          <div className="rules-tag">
            <span className="rules-live-dot" />
            CLASS CHALLENGE
          </div>

          <h1>
            Game <span>Rules</span>
          </h1>

          <p>
            Learn, participate, think creatively and earn your stars.
            Every small effort counts!
          </p>

          <div className="rules-hero-stats">
            <div>
              <strong>05</strong>
              <span>Star Levels</span>
            </div>
            <div>
              <strong>⭐</strong>
              <span>Earn Rewards</span>
            </div>
            <div>
              <strong>100%</strong>
              <span>Learn Together</span>
            </div>
          </div>
        </header>

        {/* Important rules */}
        <section className="rules-section">
          <div className="rules-section-heading">
            <span>01 / THE BASICS</span>
            <h2>Two golden rules</h2>
            <p>Before you start collecting stars, remember these!</p>
          </div>

          <div className="rules-principles">

            <div className="rules-principle learning">
              <div className="principle-icon">🌱</div>
              <div className="principle-label">RULE 01</div>
              <h3>Learning comes first</h3>
              <p>
                This class is about learning new things.
                Don't chase the top spot. Ask doubts,
                experiment and never be afraid of mistakes!
              </p>
            </div>

            <div className="rules-principle practical">
              <div className="principle-icon">⏰</div>
              <div className="principle-label">RULE 02</div>
              <h3>Practical time only</h3>
              <p>
                Stars are awarded only during the
                <strong> practical session.</strong> Make
                every practical activity count!
              </p>
            </div>

          </div>
        </section>

        {/* Star overview */}
        <section className="rules-section">
          <div className="rules-section-heading">
            <span>02 / STAR SYSTEM</span>
            <h2>Know your star levels</h2>
            <p>Every level celebrates a different kind of effort.</p>
          </div>

          <div className="rules-star-overview">
            {LEVELS.map(level => (
              <div
                key={level.stars}
                className={`rules-star-item level-${level.color}`}
              >
                <div className="star-emoji">{level.emoji}</div>
                <div className="star-count">
                  {level.stars}<span>★</span>
                </div>
                <div className="star-name">{level.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Detailed levels */}
        <section className="rules-section">
          <div className="rules-section-heading">
            <span>03 / HOW TO EARN</span>
            <h2>Earn your stars</h2>
            <p>Here's what you need to do to reach each level.</p>
          </div>

          <div className="rules-level-list">
            {LEVELS.map(level => (
              <article
                key={level.stars}
                className={`rules-level-card level-${level.color}`}
              >
                <div className="level-header">
                  <div className="level-identity">
                    <div className="level-emoji">{level.emoji}</div>

                    <div>
                      <div className="level-subtitle">
                        {level.subtitle}
                      </div>
                      <h3>{level.label}</h3>
                      <div className="level-stars">
                        {'★'.repeat(level.stars)}
                      </div>
                    </div>
                  </div>

                  <div className="level-number">
                    {level.stars}
                    <span>{level.stars === 1 ? 'STAR' : 'STARS'}</span>
                  </div>
                </div>

                <div className="level-divider" />

                <div className="level-body">
                  <div className="level-body-title">
                    <span>✓</span> What earns you these stars?
                  </div>

                  <ul>
                    {level.items.map((item, index) => (
                      <li key={index}>
                        <span className="level-check">✓</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Footer note */}
        <div className="rules-footer">
          <div className="footer-icon">🧑‍🏫</div>
          <div>
            <strong>Fair play, always!</strong>
            <p>
              The trainer decides the final star count
              for each answer based on the student's performance.
            </p>
          </div>
        </div>

        <Link to="/" className="rules-home-btn">
          ← Back to Leaderboard
        </Link>

        <div className="rules-copyright">
          MADE FOR LEARNING • BUILT FOR GROWTH 🚀
        </div>

      </div>
    </div>
  );
}
