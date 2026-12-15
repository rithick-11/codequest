import { Link } from 'react-router-dom';

const LEVELS = [
  { stars: 5, emoji: '🚀', label: 'Star Performer', color: 'from-yellow-400 to-orange-500',
    items: ['Solve a problem on stage in front of the class', 'Give a clear explanation of your answer'] },
  { stars: 4, emoji: '🎯', label: 'Spot On', color: 'from-emerald-400 to-teal-500',
    items: ['Give the correct logic for a problem', 'Say the correct answer to a question'] },
  { stars: 3, emoji: '🐞', label: 'Smart Thinker', color: 'from-sky-400 to-blue-500',
    items: ['Find and fix a bug in the code', 'Share a different way to solve the same problem', 'Correct answer after a small hint'] },
  { stars: 2, emoji: '💪', label: 'Brave Learner', color: 'from-violet-400 to-purple-500',
    items: ['Try to answer, even if it is wrong', 'Give a partly correct answer or a good first attempt', 'Ask a good doubt or question', 'Help a classmate understand something'] },
  { stars: 1, emoji: '🙋', label: 'Active Member', color: 'from-pink-400 to-rose-500',
    items: ['Take part in the practical task'] },
];

export default function Rules() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-700 to-purple-800 px-4 py-8">
      <div className="max-w-xl mx-auto space-y-5">

        <div className="text-center">
          <div className="text-5xl">📜</div>
          <h1 className="text-3xl font-black text-white">Game Rules</h1>
          <p className="text-indigo-200 text-sm mt-1">Simple. Fair. Fun.</p>
        </div>

        {/* two key rules */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="bg-green-50 rounded-2xl p-4 shadow-lg border-2 border-green-400">
            <div className="text-2xl">🌱</div>
            <div className="font-black text-green-800">Learning comes first</div>
            <p className="text-sm text-green-900 mt-1">
              This class is to learn new things. Don't chase the top spot. Ask doubts and make mistakes!
            </p>
          </div>
          <div className="bg-yellow-50 rounded-2xl p-4 shadow-lg border-2 border-yellow-400">
            <div className="text-2xl">⏰</div>
            <div className="font-black text-yellow-800">Practical time only</div>
            <p className="text-sm text-yellow-900 mt-1">
              Stars are given only during the <b>practical session</b>.
            </p>
          </div>
        </div>

        {/* quick view */}
        <div className="bg-white/10 backdrop-blur rounded-2xl p-4 border border-white/20">
          <div className="text-white font-bold mb-2 text-center">⚡ Quick view</div>
          <div className="grid grid-cols-5 gap-2 text-center">
            {LEVELS.map(l => (
              <div key={l.stars} className={`rounded-xl bg-gradient-to-b ${l.color} py-2 shadow`}>
                <div className="text-xl">{l.emoji}</div>
                <div className="font-black text-white">{l.stars}⭐</div>
              </div>
            ))}
          </div>
        </div>

        {/* detailed levels */}
        {LEVELS.map(l => (
          <div key={l.stars} className="bg-white rounded-2xl shadow-lg overflow-hidden">
            <div className={`bg-gradient-to-r ${l.color} px-4 py-3 flex items-center gap-3`}>
              <div className="text-3xl">{l.emoji}</div>
              <div className="flex-1">
                <div className="text-white font-black text-lg leading-tight">{l.label}</div>
                <div className="text-white/90 text-xs">{'⭐'.repeat(l.stars)}</div>
              </div>
              <div className="bg-white/25 text-white font-black text-xl rounded-xl px-3 py-1">
                {l.stars} {l.stars === 1 ? 'star' : 'stars'}
              </div>
            </div>
            <ul className="p-4 space-y-2">
              {l.items.map(t => (
                <li key={t} className="flex gap-2 text-gray-700 text-sm">
                  <span className="text-green-500 font-black">✔</span>{t}
                </li>
              ))}
            </ul>
          </div>
        ))}

        <p className="text-center text-xs text-indigo-200">
          🧑‍🏫 The trainer decides the final star count for each answer.
        </p>
        <Link to="/" className="block text-center bg-white text-indigo-700 font-black py-3 rounded-xl shadow-lg">
          ← Back to Leaderboard
        </Link>
      </div>
    </div>
  );
}