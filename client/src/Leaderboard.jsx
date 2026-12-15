import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

export const API = import.meta.env.VITE_API_URL;

const RECENT_MS = 15000;
const GRADIENTS = [
  'from-pink-500 to-rose-500', 'from-cyan-400 to-blue-500', 'from-emerald-400 to-teal-500',
  'from-orange-400 to-amber-500', 'from-violet-500 to-fuchsia-500', 'from-lime-400 to-green-500',
];
const gradientFor = (name = '') =>
  GRADIENTS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % GRADIENTS.length];

const levelOf = total => {
  const lvl = Math.floor(total / 10) + 1;
  const titles = ['Rookie', 'Challenger', 'Pro', 'Master', 'Legend'];
  return { lvl, title: titles[Math.min(lvl - 1, titles.length - 1)], xp: (total % 10) * 10 };
};

function useCountUp(target, duration = 900) {
  const [val, setVal] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const from = prev.current, start = performance.now();
    let raf;
    const tick = now => {
      const p = Math.min((now - start) / duration, 1);
      setVal(Math.round(from + (target - from) * p));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    prev.current = target;
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return val;
}

const Score = ({ value, className = '' }) => {
  const v = useCountUp(value);
  return <span className={className}>{v}</span>;
};

const Avatar = ({ name, size = 'w-12 h-12 text-lg', ring = '' }) => (
  <div className={`${size} ${ring} rounded-full bg-gradient-to-br ${gradientFor(name)}
    flex items-center justify-center font-black text-white shadow-lg shrink-0`}>
    {name?.[0]?.toUpperCase() || '?'}
  </div>
);

const GainBadge = ({ amount }) =>
  amount ? (
    <span className="animate-float-up absolute -top-2 right-2 z-20 pointer-events-none
      text-xl font-black text-yellow-300 drop-shadow-[0_0_8px_rgba(250,204,21,.9)]">
      +{amount} ⭐
    </span>
  ) : null;

const LiveTag = () => (
  <span className="text-[10px] font-black tracking-wider bg-red-500 text-white px-2 py-0.5 rounded-full animate-pulse">
    ● LIVE
  </span>
);

function PodiumSpot({ user, place, recent, gain }) {
  if (!user) return <div className="flex-1" />;
  const cfg = {
    1: { h: 'h-40', bar: 'from-yellow-300 to-amber-500', icon: '👑', size: 'w-20 h-20 text-3xl', ring: 'ring-4 ring-yellow-300' },
    2: { h: 'h-28', bar: 'from-slate-200 to-slate-400', icon: '🥈', size: 'w-16 h-16 text-2xl', ring: 'ring-4 ring-slate-300' },
    3: { h: 'h-20', bar: 'from-orange-300 to-orange-600', icon: '🥉', size: 'w-16 h-16 text-2xl', ring: 'ring-4 ring-orange-400' },
  }[place];
  return (
    <div className="flex-1 flex flex-col items-center animate-slide-in" style={{ animationDelay: `${place * 120}ms` }}>
      <div className="relative flex flex-col items-center mb-2">
        <GainBadge amount={gain} />
        <span className={`text-3xl ${place === 1 ? 'animate-float' : ''}`}>{cfg.icon}</span>
        <Avatar name={user.name} size={cfg.size} ring={`${cfg.ring} ${recent ? 'animate-glow' : ''}`} />
        <div className="mt-2 font-bold text-white text-center truncate max-w-[110px]">{user.name}</div>
        <div className="text-[11px] text-indigo-200">{user.dept} · Y{user.year}</div>
        {recent && <div className="mt-1"><LiveTag /></div>}
      </div>
      <div className={`${cfg.h} w-full rounded-t-2xl bg-gradient-to-b ${cfg.bar} flex flex-col items-center justify-start pt-3 shadow-2xl`}>
        <div className="text-3xl font-black text-slate-900"><Score value={user.total} /></div>
        <div className="text-xs font-bold text-slate-800">STARS ⭐</div>
      </div>
    </div>
  );
}

export default function Leaderboard() {
  const [users, setUsers] = useState([]);
  const [gains, setGains] = useState({});
  const [, setTick] = useState(0);
  const prevTotals = useRef(null);

  const load = async () => {
    const data = await fetch(`${API}/users`).then(r => r.json());
    if (prevTotals.current) {
      const newGains = {};
      data.forEach(u => {
        const before = prevTotals.current[u._id] ?? 0;
        if (u.total > before) newGains[u._id] = u.total - before;
      });
      if (Object.keys(newGains).length) {
        setGains(g => ({ ...g, ...newGains }));
        setTimeout(() => setGains(g => {
          const c = { ...g }; Object.keys(newGains).forEach(k => delete c[k]); return c;
        }), 2500);
      }
    }
    prevTotals.current = Object.fromEntries(data.map(u => [u._id, u.total]));
    setUsers(data);
  };

  useEffect(() => {
    load();
    // const a = setInterval(load, 5000);
    // const b = setInterval(() => setTick(t => t + 1), 1000); // expires "recent" state
    // return () => { clearInterval(a); clearInterval(b); };
  }, []);

  const isRecent = d => d && Date.now() - new Date(d) < RECENT_MS;
  const top = users[0]?.total || 1;
  const totalStars = users.reduce((s, u) => s + u.total, 0);
  const rest = users.slice(3);

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 text-white px-4 py-8">
      {/* animated background */}
      <div className="absolute -top-20 -left-20 w-96 h-96 bg-fuchsia-600/40 rounded-full blur-3xl animate-blob" />
      <div className="absolute top-1/3 -right-24 w-96 h-96 bg-indigo-600/40 rounded-full blur-3xl animate-blob" style={{ animationDelay: '3s' }} />
      <div className="absolute bottom-0 left-1/3 w-96 h-96 bg-cyan-500/30 rounded-full blur-3xl animate-blob" style={{ animationDelay: '6s' }} />
      {[...Array(14)].map((_, i) => (
        <span key={i} className="absolute animate-twinkle text-yellow-200 pointer-events-none"
          style={{ top: `${(i * 37) % 95}%`, left: `${(i * 61) % 98}%`, animationDelay: `${i * 0.3}s`, fontSize: 10 + (i % 3) * 6 }}>✦</span>
      ))}

      <div className="relative max-w-2xl mx-auto">
        {/* header */}
        <div className="text-center mb-6">
          <div className="text-5xl animate-float inline-block">🏆</div>
          <h1 className="text-4xl sm:text-5xl font-black shimmer-text">CLASS LEADERBOARD</h1>
          <div className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-yellow-400/15 border border-yellow-300/40 text-yellow-200 font-semibold">
            <span className="animate-float">🎁</span> Top scorer on the last day wins a surprise gift!
          </div>
        </div>

        {/* stats */}
        <div className="grid grid-cols-3 gap-3 mb-8">
          {[
            ['🎮', users.length, 'Players'],
            ['⭐', totalStars, 'Stars earned'],
            ['🔥', users[0]?.name || '—', 'Leading now'],
          ].map(([icon, val, label]) => (
            <div key={label} className="rounded-2xl bg-white/10 backdrop-blur border border-white/10 p-3 text-center">
              <div className="text-xl">{icon}</div>
              <div className="font-black text-lg truncate">{val}</div>
              <div className="text-[11px] text-indigo-200 uppercase tracking-wide">{label}</div>
            </div>
          ))}
        </div>

        {users.length === 0 && (
          <div className="text-center text-indigo-200 py-16">
            <div className="text-5xl animate-float">🚀</div>
            <p className="mt-3 font-semibold">No players yet. Answer a question to join!</p>
          </div>
        )}

        {/* podium: 2nd, 1st, 3rd */}
        {users.length > 0 && (
          <div className="flex items-end gap-2 sm:gap-4 mb-8 px-2">
            {[1, 0, 2].map(i => (
              <PodiumSpot key={users[i]?._id || i} user={users[i]} place={i + 1}
                recent={isRecent(users[i]?.lastAt)} gain={gains[users[i]?._id]} />
            ))}
          </div>
        )}

        {/* rest of the players */}
        <div className="space-y-3">
          {rest.map((u, idx) => {
            const recent = isRecent(u.lastAt);
            const { lvl, title, xp } = levelOf(u.total);
            const last = u.stars.at(-1)?.value;
            return (
              <div key={u._id} style={{ animationDelay: `${idx * 80}ms` }}
                className={`animate-slide-in relative rounded-2xl p-3 border backdrop-blur transition-all duration-500
                  ${recent ? 'bg-yellow-400/20 border-yellow-300 animate-glow scale-[1.03]' : 'bg-white/10 border-white/10'}`}>
                <GainBadge amount={gains[u._id]} />
                <div className="flex items-center gap-3">
                  <div className="w-9 text-center font-black text-xl text-indigo-200">#{idx + 4}</div>
                  <Avatar name={u.name} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold truncate">{u.name}</span>
                      {recent && <LiveTag />}
                    </div>
                    <div className="text-[11px] text-indigo-200 truncate">{u.dept} · Year {u.year} · {u.clg}</div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-violet-500/80">LV {lvl} · {title}</span>
                      <div className="flex-1 h-2 rounded-full bg-black/30 overflow-hidden">
                        <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 transition-all duration-1000"
                          style={{ width: `${xp || (u.total ? 100 : 0)}%` }} />
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-black text-yellow-300">
                      <Score value={u.total} /> <span className={recent ? 'inline-block animate-bounce' : ''}>⭐</span>
                    </div>
                    {recent && last && <div className="text-[11px] text-yellow-200 font-bold">+{last} just now!</div>}
                  </div>
                </div>
                {/* progress vs leader */}
                <div className="mt-2 h-1 rounded-full bg-black/20 overflow-hidden">
                  <div className="h-full bg-yellow-300/80 transition-all duration-1000" style={{ width: `${(u.total / top) * 100}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-center text-yellow-200 mt-2 mb-2">
          🌱 Learn first, stars are just for fun!
        </p>
        <Link to="/rules" className="block text-center text-sm text-white underline mb-6">
          📜 How to earn stars
        </Link>

        <p className="text-center text-xs text-indigo-300 mt-8">Live board · updates while refresh</p>
      </div>
    </div>
  );
}