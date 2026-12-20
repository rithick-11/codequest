const { io } = require('socket.io-client');
const [, , url, classId] = process.argv;
const s = io(url, { transports: ['websocket'] });
s.on('connect', () => { console.log('connected', s.id); s.emit('watch', classId); });
['quiz:changed', 'leaderboard:changed'].forEach(e =>
  s.on(e, () => console.log(new Date().toISOString(), e)));