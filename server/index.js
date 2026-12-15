require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();

// ---------- CORS ----------
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'https://dsu-leaderboard.vercel.app')
    .split(',').map(s => s.trim());

app.use(cors({
    origin: (origin, cb) => {
        // allow non-browser tools (no Origin header) and whitelisted origins
        if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
        cb(null, false);
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
    maxAge: 86400
}));

app.use(express.json());

// ---------- DB (cached across serverless invocations) ----------
let cached = global._mongoose;
if (!cached) cached = global._mongoose = { conn: null, promise: null };

async function connectDB() {
    if (cached.conn) return cached.conn;
    if (!cached.promise) {
        cached.promise = mongoose
            .connect(process.env.MONGO_URI, { bufferCommands: false, serverSelectionTimeoutMS: 8000 })
            .then(m => m);
    }
    try {
        cached.conn = await cached.promise;
    } catch (e) {
        cached.promise = null;
        throw e;
    }
    return cached.conn;
}

app.use(async (req, res, next) => {
    try { await connectDB(); next(); } catch (e) { next(e); }
});

// ---------- Model ----------
const User = mongoose.models.User || mongoose.model('User', new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    year: Number,
    dept: String,
    clg: String,
    stars: [{
        value: { type: Number, min: 1, max: 5 },
        at: { type: Date, default: Date.now }
    }]
}));

// ---------- Routes ----------
app.get('/', (req, res) => res.json({ ok: true }));

app.get('/api/users', async (req, res) => {
    const users = await User.find().lean();
    res.json(users
        .map(u => ({
            ...u,
            total: u.stars.reduce((s, x) => s + x.value, 0),
            lastAt: u.stars.at(-1)?.at || null
        }))
        .sort((a, b) => b.total - a.total));
});

app.post('/api/users', async (req, res) => {
    const { name, year, dept, clg } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name is required' });
    res.status(201).json(await User.create({ name, year, dept, clg }));
});

app.post('/api/users/:id/stars', async (req, res) => {
    const value = Number(req.body?.value);
    if (!Number.isInteger(value) || value < 1 || value > 5) {
        return res.status(400).json({ error: 'value must be an integer 1-5' });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ error: 'Invalid id' });
    }
    const user = await User.findByIdAndUpdate(
        req.params.id,
        { $push: { stars: { value } } },
        { new: true }
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
});

// ---------- 404 + error handlers (run after cors, so headers are kept) ----------
app.use((req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
});

if (require.main === module) {
    app.listen(process.env.PORT || 5000, () => console.log('Server running'));
}
module.exports = app;