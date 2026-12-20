const { Server } = require('socket.io');
const mongoose = require('mongoose');
const { allowedOrigins } = require('./config');
const { readToken } = require('./auth');
const { Assignment } = require('./models');

let io = null;
const room = id => `class:${id}`;

function initSocket(server) {
    io = new Server(server, {
        cors: { origin: allowedOrigins, methods: ['GET', 'POST'] },
        maxHttpBufferSize: 1e4,
        pingInterval: 25000,
        pingTimeout: 20000
    });

    io.on('connection', socket => {
        // admins also receive live submission counts
        if (readToken(socket.handshake.auth?.token)?.role === 'admin') socket.join('admins');

        // students and the public join one classroom room; events carry no private data
        socket.on('watch', cid => {
            if (typeof cid !== 'string' || !mongoose.isValidObjectId(cid)) return;
            socket.data.watches = (socket.data.watches || 0) + 1;
            if (socket.data.watches > 20) return; // ignore abuse
            [...socket.rooms].filter(r => r.startsWith('class:')).forEach(r => socket.leave(r));
            socket.join(room(cid));
        });
        socket.on('unwatch', cid => socket.leave(room(String(cid))));
    });
}

const emitClass = (cid, event) => io?.to(room(cid)).emit(event);
const emitAdmins = (event, payload) => io?.to('admins').emit(event, payload);

// many changes at once (70 registrations, a reveal) become one event per class per 2 seconds
const lbTimers = new Map();
function leaderboardChanged(cid) {
    cid = String(cid);
    if (!io || lbTimers.has(cid)) return;
    lbTimers.set(cid, setTimeout(() => {
        lbTimers.delete(cid);
        emitClass(cid, 'leaderboard:changed');
    }, 2000));
}

// when a question's timer ends, tell everyone (the server stays running, so it can schedule this)
const expiryTimers = new Map();
function scheduleExpiry(cid, qid, closesAt) {
    const key = `${cid}:${qid}`;
    clearTimeout(expiryTimers.get(key));
    expiryTimers.delete(key);
    if (!closesAt) return;

    const ms = new Date(closesAt).getTime() - Date.now();
    if (ms <= 0 || ms > 2 ** 31 - 1) return;

    const t = setTimeout(() => {
        expiryTimers.delete(key);
        emitClass(cid, 'quiz:changed');
        emitAdmins('quiz:expired', { classroomId: String(cid), questionId: String(qid) });
    }, ms + 500);
    t.unref();
    expiryTimers.set(key, t);
}
const cancelExpiry = (cid, qid) => scheduleExpiry(cid, qid, null);

// after a restart, set timers again for questions that are still live
async function rearmExpiries() {
    const live = await Assignment.find({ status: 'live', closesAt: { $gt: new Date() } })
        .select('classroom question closesAt').lean();
    live.forEach(a => scheduleExpiry(a.classroom, a.question, a.closesAt));
}

const onlineCount = () => io?.engine?.clientsCount ?? 0;
const closeSocket = cb => (io ? io.close(cb) : cb());

module.exports = {
    initSocket, emitClass, emitAdmins, leaderboardChanged,
    scheduleExpiry, cancelExpiry, rearmExpiries, onlineCount, closeSocket
};

