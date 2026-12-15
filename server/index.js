const dns = require('node:dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();

// ---------- CORS ----------
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'https://dsu-leaderboard.vercel.app')
    .split(',').map(s => s.trim());

app.use(cors());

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

// ---------- Models ----------
const Classroom = mongoose.models.Classroom || mongoose.model('Classroom', new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    dept: { type: String, trim: true },
    year: Number,
    clg: { type: String, trim: true },
    createdAt: { type: Date, default: Date.now }
}));

const User = mongoose.models.User || mongoose.model('User', new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    regNo: { type: String, trim: true },
    classroom: { type: mongoose.Schema.Types.ObjectId, ref: 'Classroom', index: true },
    // legacy fields (kept so old data still loads)
    year: Number,
    dept: String,
    clg: String,
    stars: [{
        value: { type: Number, min: 1, max: 5 },
        at: { type: Date, default: Date.now }
    }]
}));

// ---------- Helpers ----------
const withTotals = users =>
    users
        .map(u => ({
            ...u,
            total: u.stars.reduce((s, x) => s + x.value, 0),
            lastAt: u.stars.at(-1)?.at || null
        }))
        .sort((a, b) => b.total - a.total);

const validId = (req, res, next) =>
    mongoose.isValidObjectId(req.params.id)
        ? next()
        : res.status(400).json({ error: 'Invalid id' });

// ---------- Routes ----------
app.get('/', (req, res) => res.json({ ok: true }));

// ----- Classrooms -----
app.get('/api/classrooms', async (req, res) => {
    const classrooms = await Classroom.find().sort({ createdAt: -1 }).lean();
    const counts = await User.aggregate([{ $group: { _id: '$classroom', n: { $sum: 1 } } }]);
    const map = Object.fromEntries(counts.map(c => [String(c._id), c.n]));
    res.json(classrooms.map(c => ({ ...c, studentCount: map[String(c._id)] || 0 })));
});

app.post('/api/classrooms', async (req, res) => {
    const { name, dept, year, clg } = req.body || {};
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
    const classroom = await Classroom.create({ name, dept, year, clg });
    res.status(201).json(classroom);
});

app.delete('/api/classrooms/:id', validId, async (req, res) => {
    const classroom = await Classroom.findByIdAndDelete(req.params.id);
    if (!classroom) return res.status(404).json({ error: 'Classroom not found' });
    await User.deleteMany({ classroom: req.params.id }); // remove its students too
    res.json({ ok: true });
});

// ----- Students of a classroom -----
app.get('/api/classrooms/:id/users', validId, async (req, res) => {
    const classroom = await Classroom.findById(req.params.id).lean();
    if (!classroom) return res.status(404).json({ error: 'Classroom not found' });
    const users = await User.find({ classroom: req.params.id }).lean();
    res.json({ classroom, users: withTotals(users) });
});

app.post('/api/classrooms/:id/users', validId, async (req, res) => {
    const { name, regNo } = req.body || {};
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
    const exists = await Classroom.exists({ _id: req.params.id });
    if (!exists) return res.status(404).json({ error: 'Classroom not found' });
    const user = await User.create({ name, regNo, classroom: req.params.id });
    res.status(201).json(user);
});

// ----- Users (all / optional filter) -----
app.get('/api/users', async (req, res) => {
    const filter = {};
    if (req.query.classroom) {
        if (!mongoose.isValidObjectId(req.query.classroom)) {
            return res.status(400).json({ error: 'Invalid classroom id' });
        }
        filter.classroom = req.query.classroom;
    }
    res.json(withTotals(await User.find(filter).lean()));
});

app.post('/api/users/:id/stars', validId, async (req, res) => {
    const value = Number(req.body?.value);
    if (!Number.isInteger(value) || value < 1 || value > 5) {
        return res.status(400).json({ error: 'value must be an integer 1-5' });
    }
    const user = await User.findByIdAndUpdate(
        req.params.id,
        { $push: { stars: { value } } },
        { new: true }
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
});

app.delete('/api/users/:id', validId, async (req, res) => {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ ok: true });
});

// ---------- 404 + error handlers ----------
app.use((req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
});

if (require.main === module) {
    app.listen(process.env.PORT || 5000, () => console.log('Server running'));
}
module.exports = app;          