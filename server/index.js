const dns = require('node:dns');
if (process.env.NODE_ENV !== 'production') dns.setServers(['8.8.8.8', '1.1.1.1']);

require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const crypto = require('crypto');

const app = express();
const { ObjectId } = mongoose.Types;

// ---------- CORS ----------
const allowedOrigins = (
    process.env.ALLOWED_ORIGINS || 'https://dsu-leaderboard.vercel.app,http://localhost:5173'
).split(',').map(s => s.trim());

app.use(cors({
    origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400
}));

app.use(express.json({ limit: '1mb' }));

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

// make sure unique indexes exist (they stop duplicate register numbers and double attempts)
let ready;
app.use(async (req, res, next) => {
    try {
        await connectDB();
        ready ||= Promise.all([User.init(), Question.init(), Assignment.init(), Attempt.init()]);
        await ready;
        next();
    } catch (e) {
        ready = null;
        next(e);
    }
});

// ---------- Models ----------
const LETTERS = ['A', 'B', 'C', 'D'];

const Classroom = mongoose.models.Classroom || mongoose.model('Classroom', new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    dept: { type: String, trim: true },
    year: Number,
    clg: { type: String, trim: true },
    registrationOpen: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now }
}));

const userSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    regNo: { type: String, trim: true },
    regNoKey: { type: String, select: false },            // normalised register number (unique per classroom)
    classroom: { type: mongoose.Schema.Types.ObjectId, ref: 'Classroom', index: true },
    year: Number,
    dept: String,
    clg: String,
    selfRegistered: Boolean,
    pinHash: { type: String, select: false },
    pinSalt: { type: String, select: false },
    failedLogins: { type: Number, default: 0, select: false },
    lockedUntil: { type: Date, select: false },
    stars: [{
        value: { type: Number, min: 1, max: 5 },
        at: { type: Date, default: Date.now },
        source: { type: String, enum: ['admin', 'quiz'], default: 'admin' },
        kind: { type: String, enum: ['award', 'participation', 'bonus'], default: 'award' },
        ref: mongoose.Schema.Types.ObjectId
    }]
});
// same register number cannot exist twice in one classroom
userSchema.index(
    { classroom: 1, regNoKey: 1 },
    { unique: true, partialFilterExpression: { regNoKey: { $type: 'string' } } }
);
const User = mongoose.models.User || mongoose.model('User', userSchema);

const Question = mongoose.models.Question || mongoose.model('Question', new mongoose.Schema({
    text: { type: String, required: true, trim: true },
    code: String,
    language: String,
    options: [{ _id: false, id: String, text: String }],
    correct: { type: String, enum: LETTERS, required: true },
    explanation: String,
    tags: [String],
    difficulty: { type: Number, min: 1, max: 3, default: 1 },
    stars: { type: Number, min: 1, max: 5, default: 2 },
    textHash: { type: String, index: true },
    importBatch: { type: String, index: true },
    importedAt: Date,
    createdAt: { type: Date, default: Date.now }
}));

const assignmentSchema = new mongoose.Schema({
    classroom: { type: ObjectId, ref: 'Classroom', required: true },
    question: { type: ObjectId, ref: 'Question', required: true },
    status: { type: String, enum: ['hidden', 'live', 'closed', 'revealed'], default: 'hidden' },
    publishedAt: Date,
    closesAt: Date,
    revealedAt: Date
});
assignmentSchema.index({ classroom: 1, question: 1 }, { unique: true });
const Assignment = mongoose.models.Assignment || mongoose.model('Assignment', assignmentSchema);

const attemptSchema = new mongoose.Schema({
    assignment: { type: ObjectId, ref: 'Assignment', required: true },
    user: { type: ObjectId, ref: 'User', required: true },
    selected: { type: String, enum: LETTERS, required: true },
    submittedAt: { type: Date, default: Date.now },
    participationAwarded: { type: Boolean, default: false },
    graded: { type: Boolean, default: false },
    isCorrect: { type: Boolean, default: null },
    bonusStars: { type: Number, default: null }
});
attemptSchema.index({ assignment: 1, user: 1 }, { unique: true });
const Attempt = mongoose.models.Attempt || mongoose.model('Attempt', attemptSchema);

// ---------- Auth (stateless signed tokens, work on serverless) ----------
const SECRET = process.env.TOKEN_SECRET;
const ADMIN_TTL_MS = 12 * 60 * 60 * 1000;
const STUDENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const sign = p => crypto.createHmac('sha256', SECRET).update(p).digest('base64url');

const makeToken = (data, ttl = ADMIN_TTL_MS) => {
    const p = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + ttl })).toString('base64url');
    return `${p}.${sign(p)}`;
};

const readToken = token => {
    if (!token || !SECRET) return null;
    const [p, sig] = token.split('.');
    if (!p || !sig) return null;
    const a = Buffer.from(sig), b = Buffer.from(sign(p));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
        const data = JSON.parse(Buffer.from(p, 'base64url').toString());
        return data.exp > Date.now() ? data : null;
    } catch { return null; }
};

const bearer = req => (req.headers.authorization || '').replace(/^Bearer\s+/i, '');

const auth = (req, res, next) =>
    readToken(bearer(req))?.role === 'admin'
        ? next()
        : res.status(401).json({ error: 'Please log in again' });

const studentAuth = (req, res, next) => {
    const t = readToken(bearer(req));
    if (t?.role !== 'student') return res.status(401).json({ error: 'Please log in to join the quiz' });
    req.student = { uid: t.uid, cid: t.cid };
    next();
};

const hash = v => crypto.createHash('sha256').update(String(v ?? '')).digest();
const safeEq = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

// ---------- Student PINs ----------
const PIN_RE = /^\d{4,6}$/;
const MAX_FAILED = 5;
const LOCK_MS = 10 * 60 * 1000;
const MAX_PER_CLASS = 200;

const scrypt = (pin, salt) => new Promise((resolve, reject) =>
    crypto.scrypt(String(pin), salt, 32, (err, key) => (err ? reject(err) : resolve(key))));

const makePin = async pin => {
    const pinSalt = crypto.randomBytes(16).toString('hex');
    return { pinSalt, pinHash: (await scrypt(pin, pinSalt)).toString('hex') };
};

const checkPin = async (pin, salt, hashHex) => {
    const key = await scrypt(pin, salt);
    const expected = Buffer.from(hashHex, 'hex');
    return key.length === expected.length && crypto.timingSafeEqual(key, expected);
};

// ---------- Register numbers ----------
const regKey = v => String(v ?? '').replace(/\s+/g, '').toUpperCase();
const REG_RE = /^[A-Z0-9][A-Z0-9\-_/.]{1,19}$/;
const cleanName = v => String(v ?? '').replace(/\s+/g, ' ').trim();

// finds a student in a classroom by register number (case-insensitive); also catches
// older students that were added before register numbers were normalised
const findByReg = (classroom, regNo) =>
    User.findOne({
        classroom,
        $or: [{ regNoKey: regKey(regNo) }, { regNo: String(regNo).trim() }]
    }).collation({ locale: 'en', strength: 2 });

// ---------- Helpers ----------
const withTotals = users =>
    users
        .map(u => ({
            ...u,
            total: u.stars.reduce((s, x) => s + x.value, 0),
            lastAt: u.stars.at(-1)?.at || null
        }))
        .sort((a, b) => b.total - a.total);

const validIds = (...names) => (req, res, next) =>
    names.every(n => mongoose.isValidObjectId(req.params[n]))
        ? next()
        : res.status(400).json({ error: 'Invalid id' });
const validId = validIds('id');

const escapeRegex = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const effectiveStatus = a =>
    a.status === 'live' && a.closesAt && new Date(a.closesAt) < new Date() ? 'closed' : a.status;

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
// same student + same question always gives the same order, different students get different orders
const seededOrder = (options, seed) =>
    options
        .map(o => ({ o, k: sha(seed + o.id) }))
        .sort((a, b) => (a.k < b.k ? -1 : 1))
        .map(x => x.o);

async function lockedQuestionIds(questionIds) {
    const asg = await Assignment.find({ question: { $in: questionIds } }).select('_id question').lean();
    if (!asg.length) return new Set();
    const attempted = new Set(
        (await Attempt.distinct('assignment', { assignment: { $in: asg.map(a => a._id) } })).map(String)
    );
    return new Set(asg.filter(a => attempted.has(String(a._id))).map(a => String(a.question)));
}

// ---------- Question validation (shared by manual form + bulk import) ----------
const MAX_BULK = 100;
const KNOWN_FIELDS = new Set(['text', 'code', 'language', 'options', 'answer', 'explanation', 'tags', 'difficulty', 'stars']);
const norm = s => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const hashOf = s => crypto.createHash('sha256').update(norm(s)).digest('hex');

function validateQuestion(raw) {
    const errors = [], warnings = [];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { errors: ['must be an object'], warnings };
    }

    const unknown = Object.keys(raw).filter(k => !KNOWN_FIELDS.has(k));
    if (unknown.length) warnings.push(`Ignored unknown field(s): ${unknown.join(', ')}`);

    const text = typeof raw.text === 'string' ? raw.text.trim() : '';
    if (!text) errors.push('text is required');
    else if (text.length > 1000) errors.push('text must be at most 1000 characters');

    let options = [];
    if (!Array.isArray(raw.options) || raw.options.length !== 4) {
        errors.push(`options must contain exactly 4 items${Array.isArray(raw.options) ? ` (found ${raw.options.length})` : ''}`);
    } else {
        options = raw.options.map(o => (typeof o === 'string' ? o.trim() : ''));
        if (options.some(o => !o)) errors.push('every option must be a non-empty string');
        else if (options.some(o => o.length > 300)) errors.push('each option must be at most 300 characters');
        else if (new Set(options.map(norm)).size !== 4) errors.push('options must all be different');
    }

    const answer = typeof raw.answer === 'string' ? raw.answer.trim().toUpperCase() : '';
    if (!LETTERS.includes(answer)) errors.push('answer must be A, B, C or D');

    const optionalText = (field, max) => {
        const v = raw[field];
        if (v == null || v === '') return '';
        if (typeof v !== 'string') { errors.push(`${field} must be text`); return ''; }
        if (v.length > max) { errors.push(`${field} must be at most ${max} characters`); return ''; }
        return field === 'code' ? v.trimEnd() : v.trim();
    };
    const code = optionalText('code', 2000);
    const language = optionalText('language', 30);
    const explanation = optionalText('explanation', 1000);

    const whole = (field, min, max, def) => {
        const v = raw[field];
        if (v == null || v === '') return def;
        if (!Number.isInteger(v) || v < min || v > max) {
            errors.push(`${field} must be a whole number from ${min} to ${max}`);
            return def;
        }
        return v;
    };
    const difficulty = whole('difficulty', 1, 3, 1);
    const stars = whole('stars', 1, 5, 2);

    let tags = [];
    if (raw.tags != null) {
        if (!Array.isArray(raw.tags) || raw.tags.length > 5 ||
            raw.tags.some(t => typeof t !== 'string' || !t.trim() || t.trim().length > 20)) {
            errors.push('tags must be up to 5 short strings (max 20 characters each)');
        } else {
            tags = [...new Set(raw.tags.map(t => t.trim().toLowerCase()))];
        }
    }

    if (errors.length) return { errors, warnings };

    return {
        errors,
        warnings,
        data: {
            text, code, language, explanation, tags, difficulty, stars,
            options: options.map((t, i) => ({ id: LETTERS[i], text: t })),
            correct: answer,
            textHash: hashOf(text)
        }
    };
}

async function analyse(list) {
    const results = list.map((raw, i) => ({ index: i + 1, raw, ...validateQuestion(raw) }));
    const hashes = results.filter(r => !r.errors.length).map(r => r.data.textHash);
    const inBank = new Set(
        (await Question.find({ textHash: { $in: hashes } }).select('textHash').lean()).map(q => q.textHash)
    );

    const valid = [], invalid = [], duplicates = [], warnings = [];
    const seen = new Set();

    for (const r of results) {
        if (r.warnings.length) warnings.push({ index: r.index, messages: r.warnings });
        if (r.errors.length) {
            invalid.push({
                index: r.index,
                errors: r.errors,
                text: typeof r.raw?.text === 'string' ? r.raw.text.slice(0, 120) : ''
            });
            continue;
        }
        const h = r.data.textHash;
        if (seen.has(h)) {
            duplicates.push({ index: r.index, reason: 'Repeated in this file', question: r.data });
        } else if (inBank.has(h)) {
            seen.add(h);
            duplicates.push({ index: r.index, reason: 'Already in your question bank', question: r.data });
        } else {
            seen.add(h);
            valid.push({ index: r.index, question: r.data });
        }
    }
    return { valid, invalid, duplicates, warnings };
}

// ---------- Routes ----------
app.get('/', (req, res) => res.json({ ok: true }));

// ----- Admin auth -----
app.post('/api/login', (req, res) => {
    if (!SECRET || !process.env.ADMIN_PASS) {
        return res.status(500).json({ error: 'Auth is not configured on the server' });
    }
    if (safeEq(req.body?.password, process.env.ADMIN_PASS)) {
        return res.json({ token: makeToken({ role: 'admin' }) });
    }
    res.status(401).json({ error: 'Incorrect password' });
});

app.get('/api/verify', auth, (req, res) => res.json({ ok: true }));

// ----- Classrooms -----
app.get('/api/classrooms', async (req, res) => {
    const classrooms = await Classroom.find().sort({ createdAt: -1 }).lean();
    const counts = await User.aggregate([{ $group: { _id: '$classroom', n: { $sum: 1 } } }]);
    const map = Object.fromEntries(counts.map(c => [String(c._id), c.n]));
    res.json(classrooms.map(c => ({ ...c, studentCount: map[String(c._id)] || 0 })));
});

app.post('/api/classrooms', auth, async (req, res) => {
    const { name, dept, year, clg } = req.body || {};
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
    res.status(201).json(await Classroom.create({ name, dept, year, clg }));
});

// open / close self registration for one classroom
app.put('/api/classrooms/:id/registration', auth, validId, async (req, res) => {
    const c = await Classroom.findByIdAndUpdate(
        req.params.id,
        { registrationOpen: req.body?.open === true },
        { new: true }
    ).lean();
    if (!c) return res.status(404).json({ error: 'Classroom not found' });
    res.json({ registrationOpen: c.registrationOpen });
});

app.delete('/api/classrooms/:id', auth, validId, async (req, res) => {
    const classroom = await Classroom.findByIdAndDelete(req.params.id);
    if (!classroom) return res.status(404).json({ error: 'Classroom not found' });
    const asgIds = (await Assignment.find({ classroom: req.params.id }).select('_id').lean()).map(a => a._id);
    await Promise.all([
        User.deleteMany({ classroom: req.params.id }),
        Attempt.deleteMany({ assignment: { $in: asgIds } }),
        Assignment.deleteMany({ classroom: req.params.id })
    ]);
    res.json({ ok: true });
});

// ----- Students of a classroom -----
app.get('/api/classrooms/:id/users', validId, async (req, res) => {
    const classroom = await Classroom.findById(req.params.id).lean();
    if (!classroom) return res.status(404).json({ error: 'Classroom not found' });
    const users = await User.find({ classroom: req.params.id }).lean();
    res.json({ classroom, users: withTotals(users) });
});

// admin adds a student manually
app.post('/api/classrooms/:id/users', auth, validId, async (req, res) => {
    const name = cleanName(req.body?.name);
    const regNo = String(req.body?.regNo ?? '').trim();
    if (!name) return res.status(400).json({ error: 'name is required' });
    if (!(await Classroom.exists({ _id: req.params.id }))) {
        return res.status(404).json({ error: 'Classroom not found' });
    }
    if (regNo && (await findByReg(req.params.id, regNo))) {
        return res.status(409).json({ error: `Register number ${regNo} already exists in this classroom` });
    }
    try {
        res.status(201).json(await User.create({
            name, regNo,
            regNoKey: regNo ? regKey(regNo) : undefined,
            classroom: req.params.id
        }));
    } catch (e) {
        if (e.code === 11000) {
            return res.status(409).json({ error: `Register number ${regNo} already exists in this classroom` });
        }
        throw e;
    }
});

// ----- Users -----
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

app.post('/api/users/:id/stars', auth, validId, async (req, res) => {
    const value = Number(req.body?.value);
    if (!Number.isInteger(value) || value < 1 || value > 5) {
        return res.status(400).json({ error: 'value must be an integer 1-5' });
    }
    const user = await User.findByIdAndUpdate(
        req.params.id,
        { $push: { stars: { value, source: 'admin', kind: 'award' } } },
        { new: true }
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
});

// admin generates a new login PIN for a student (forgotten PIN, or manually added student)
app.post('/api/users/:id/reset-pin', auth, validId, async (req, res) => {
    const pin = String(crypto.randomInt(1000, 10000));
    const u = await User.findByIdAndUpdate(req.params.id, {
        ...(await makePin(pin)),
        failedLogins: 0,
        $unset: { lockedUntil: '' }
    });
    if (!u) return res.status(404).json({ error: 'User not found' });
    res.json({ pin });
});

app.delete('/api/users/:id', auth, validId, async (req, res) => {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    await Attempt.deleteMany({ user: req.params.id });
    res.json({ ok: true });
});

// ================= STUDENT SELF-SERVICE =================
app.post('/api/classrooms/:id/register', validId, async (req, res) => {
    const cls = await Classroom.findById(req.params.id).select('registrationOpen').lean();
    if (!cls) return res.status(404).json({ error: 'Classroom not found' });
    if (!cls.registrationOpen) {
        return res.status(403).json({ error: 'Registration is closed for this classroom. Ask your trainer to open it' });
    }

    const name = cleanName(req.body?.name);
    const key = regKey(req.body?.regNo);
    const pin = String(req.body?.pin ?? '');

    if (name.length < 2 || name.length > 60) {
        return res.status(400).json({ error: 'Enter your name (2 to 60 characters)' });
    }
    if (!REG_RE.test(key)) {
        return res.status(400).json({ error: 'Enter a valid register number (letters, numbers, - _ / . only)' });
    }
    if (!PIN_RE.test(pin)) return res.status(400).json({ error: 'PIN must be 4 to 6 digits' });

    if ((await User.countDocuments({ classroom: req.params.id })) >= MAX_PER_CLASS) {
        return res.status(403).json({ error: 'This classroom is full' });
    }

    const taken = {
        error: `Register number ${key} is already registered in this classroom. If that is you, use "I already registered"`
    };
    if (await findByReg(req.params.id, key)) return res.status(409).json(taken);

    let user;
    try {
        user = await User.create({
            name, regNo: key, regNoKey: key,
            classroom: req.params.id,
            selfRegistered: true,
            ...(await makePin(pin))
        });
    } catch (e) {
        if (e.code === 11000) return res.status(409).json(taken);
        throw e;
    }

    res.status(201).json({
        token: makeToken({ role: 'student', uid: String(user._id), cid: String(req.params.id) }, STUDENT_TTL_MS),
        student: { _id: user._id, name: user.name, regNo: user.regNo }
    });
});

app.post('/api/classrooms/:id/student-login', validId, async (req, res) => {
    const key = regKey(req.body?.regNo);
    const pin = String(req.body?.pin ?? '');
    if (!key || !pin) return res.status(400).json({ error: 'Enter your register number and PIN' });

    const user = await findByReg(req.params.id, key)
        .select('+pinHash +pinSalt +failedLogins +lockedUntil');
    const bad = () => res.status(401).json({ error: 'Incorrect register number or PIN' });

    if (!user) return bad();
    if (!user.pinHash) {
        return res.status(403).json({ error: 'No PIN is set for this account. Ask your trainer to set one' });
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
        const mins = Math.ceil((user.lockedUntil - Date.now()) / 60000);
        return res.status(429).json({ error: `Too many wrong attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}` });
    }

    if (!(await checkPin(pin, user.pinSalt, user.pinHash))) {
        const fails = (user.failedLogins || 0) + 1;
        await User.updateOne(
            { _id: user._id },
            fails >= MAX_FAILED
                ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) }
                : { failedLogins: fails }
        );
        return bad();
    }

    if (user.failedLogins || user.lockedUntil) {
        await User.updateOne({ _id: user._id }, { failedLogins: 0, $unset: { lockedUntil: '' } });
    }
    res.json({
        token: makeToken({ role: 'student', uid: String(user._id), cid: String(req.params.id) }, STUDENT_TTL_MS),
        student: { _id: user._id, name: user.name, regNo: user.regNo }
    });
});

// what this student sees: only live / closed / revealed questions, correct answer stripped until reveal
app.get('/api/classrooms/:id/quiz', validId, studentAuth, async (req, res) => {
    if (req.student.cid !== req.params.id) {
        return res.status(401).json({ error: 'Please log in to this classroom' });
    }
    const user = await User.findOne({ _id: req.student.uid, classroom: req.params.id }).select('name').lean();
    if (!user) return res.status(401).json({ error: 'Your account was not found. Please log in again' });

    const scope = req.query.scope === 'previous' ? 'previous' : 'current';

    const all = await Assignment.find({ classroom: req.params.id, status: { $ne: 'hidden' } })
        .sort({ publishedAt: -1 }).lean();

    // current = the most recently started question (live, closed or revealed)
    const currentA = all[0];
    const previousCount = Math.max(0, all.length - 1);

    const asg = scope === 'current'
        ? (currentA ? [currentA] : [])
        : all.slice(1);

    if (!asg.length) return res.json({ student: user, items: [], previousCount });

    const revealedIds = asg.filter(a => a.status === 'revealed').map(a => a._id);
    const [questions, attempts, dist] = await Promise.all([
        Question.find({ _id: { $in: asg.map(a => a.question) } }).lean(),
        Attempt.find({ assignment: { $in: asg.map(a => a._id) }, user: user._id }).lean(),
        Attempt.aggregate([
            { $match: { assignment: { $in: revealedIds } } },
            { $group: { _id: { a: '$assignment', s: '$selected' }, n: { $sum: 1 } } }
        ])
    ]);

    const qMap = Object.fromEntries(questions.map(q => [String(q._id), q]));
    const mine = Object.fromEntries(attempts.map(t => [String(t.assignment), t]));
    const countsBy = {};
    dist.forEach(d => {
        (countsBy[String(d._id.a)] ||= Object.fromEntries(LETTERS.map(l => [l, 0])))[d._id.s] = d.n;
    });

    const items = asg.flatMap(a => {
        const q = qMap[String(a.question)];
        if (!q) return [];
        const status = effectiveStatus(a);
        const attempt = mine[String(a._id)];
        const item = {
            assignmentId: a._id,
            status,
            closesAt: a.closesAt || null,
            text: q.text,
            code: q.code || '',
            bonusStars: q.stars,
            options: seededOrder(q.options, `${user._id}:${q._id}`).map(o => ({ id: o.id, text: o.text })),
            selected: attempt?.selected || null
        };
        if (status === 'revealed') {
            const counts = countsBy[String(a._id)] || Object.fromEntries(LETTERS.map(l => [l, 0]));
            item.result = {
                correct: q.correct,
                explanation: q.explanation || '',
                isCorrect: attempt?.isCorrect ?? null,
                bonusStars: attempt?.bonusStars ?? null,
                counts,
                total: Object.values(counts).reduce((s, n) => s + n, 0)
            };
        }
        return [item];
    });

    res.json({ student: user, items, previousCount });
});

// submit once; no grading information is returned
app.post('/api/assignments/:aid/attempt', validIds('aid'), studentAuth, async (req, res) => {
    const a = await Assignment.findById(req.params.aid).lean();
    if (!a || String(a.classroom) !== req.student.cid) {
        return res.status(404).json({ error: 'Question not found' });
    }
    if (effectiveStatus(a) !== 'live') {
        return res.status(409).json({ error: 'This question is not accepting answers' });
    }
    const q = await Question.findById(a.question).select('options').lean();
    const selected = String(req.body?.selected || '');
    if (!q || !q.options.some(o => o.id === selected)) {
        return res.status(400).json({ error: 'Choose one of the options' });
    }
    if (!(await User.exists({ _id: req.student.uid, classroom: req.student.cid }))) {
        return res.status(401).json({ error: 'Your account was not found. Please log in again' });
    }

    let attempt;
    try {
        attempt = await Attempt.create({ assignment: a._id, user: req.student.uid, selected });
    } catch (e) {
        if (e.code === 11000) return res.status(409).json({ error: 'You already answered this question' });
        throw e;
    }

    // +1 for taking part; identical for every answer so it reveals nothing
    const claimed = await Attempt.findOneAndUpdate(
        { _id: attempt._id, participationAwarded: false },
        { participationAwarded: true }
    );
    if (claimed) {
        await User.updateOne(
            { _id: req.student.uid },
            { $push: { stars: { value: 1, source: 'quiz', kind: 'participation', ref: a._id } } }
        );
    }
    res.status(201).json({ submitted: true, selected });
});

// ================= QUESTION BANK (admin only) =================
app.get('/api/questions', auth, async (req, res) => {
    const filter = req.query.q ? { text: new RegExp(escapeRegex(req.query.q), 'i') } : {};
    const questions = await Question.find(filter).sort({ createdAt: -1 }).lean();
    const ids = questions.map(q => q._id);
    const [locked, assigned] = await Promise.all([
        lockedQuestionIds(ids),
        Assignment.aggregate([
            { $match: { question: { $in: ids }, status: { $ne: 'hidden' } } },
            { $group: { _id: '$question', n: { $sum: 1 } } }
        ])
    ]);
    const aMap = Object.fromEntries(assigned.map(a => [String(a._id), a.n]));
    res.json(questions.map(q => ({
        ...q,
        usedIn: aMap[String(q._id)] || 0,
        locked: locked.has(String(q._id))
    })));
});

app.post('/api/questions', auth, async (req, res) => {
    const v = validateQuestion(req.body);
    if (v.errors.length) return res.status(400).json({ error: v.errors.join('; '), errors: v.errors });
    res.status(201).json(await Question.create(v.data));
});

// ----- Bulk import (declared before /:id routes) -----
app.get('/api/questions/imports', auth, async (req, res) => {
    res.json(await Question.aggregate([
        { $match: { importBatch: { $ne: null } } },
        { $group: { _id: '$importBatch', count: { $sum: 1 }, importedAt: { $first: '$importedAt' } } },
        { $sort: { importedAt: -1 } },
        { $limit: 10 }
    ]));
});

const bulkList = (req, res) => {
    const list = Array.isArray(req.body) ? req.body : req.body?.questions;
    if (!Array.isArray(list) || !list.length) {
        res.status(400).json({ error: 'Expected a non-empty "questions" array' });
        return null;
    }
    if (list.length > MAX_BULK) {
        res.status(400).json({ error: `Too many questions (${list.length}). Maximum is ${MAX_BULK} per file` });
        return null;
    }
    return list;
};

app.post('/api/questions/bulk/validate', auth, async (req, res) => {
    const list = bulkList(req, res);
    if (!list) return;
    res.json({ total: list.length, ...(await analyse(list)) });
});

app.post('/api/questions/bulk', auth, async (req, res) => {
    const list = bulkList(req, res);
    if (!list) return;

    const { include, allowDuplicates = false } = req.body;
    const wanted = new Set(Array.isArray(include) ? include.map(Number) : list.map((_, i) => i + 1));

    const r = await analyse(list);
    const pool = [...r.valid, ...(allowDuplicates ? r.duplicates : [])].filter(x => wanted.has(x.index));
    if (!pool.length) return res.status(400).json({ error: 'Nothing to import' });

    const batchId = crypto.randomUUID();
    const now = new Date();
    const docs = await Question.insertMany(
        pool.map(x => ({ ...x.question, importBatch: batchId, importedAt: now })),
        { ordered: false }
    );

    res.status(201).json({
        batchId,
        imported: docs.length,
        invalid: r.invalid.length,
        duplicatesSkipped: allowDuplicates ? 0 : r.duplicates.filter(d => wanted.has(d.index)).length
    });
});

app.delete('/api/questions/bulk/:batchId', auth, async (req, res) => {
    const qs = await Question.find({ importBatch: req.params.batchId }).select('_id').lean();
    if (!qs.length) return res.status(404).json({ error: 'Import not found' });
    const locked = await lockedQuestionIds(qs.map(q => q._id));
    const removable = qs.map(q => q._id).filter(id => !locked.has(String(id)));
    await Assignment.deleteMany({ question: { $in: removable } });
    await Question.deleteMany({ _id: { $in: removable } });
    res.json({ removed: removable.length, kept: qs.length - removable.length });
});

app.put('/api/questions/:id', auth, validId, async (req, res) => {
    const q = await Question.findById(req.params.id);
    if (!q) return res.status(404).json({ error: 'Question not found' });

    const locked = (await lockedQuestionIds([q._id])).has(String(q._id));
    const raw = locked
        ? {
            text: q.text, code: q.code, language: q.language,
            options: q.options.map(o => o.text), answer: q.correct,
            difficulty: q.difficulty, stars: q.stars,
            explanation: req.body?.explanation ?? q.explanation,
            tags: req.body?.tags ?? q.tags
        }
        : req.body;

    const v = validateQuestion(raw);
    if (v.errors.length) return res.status(400).json({ error: v.errors.join('; '), errors: v.errors });

    if (locked) {
        q.explanation = v.data.explanation;
        q.tags = v.data.tags;
    } else {
        q.set(v.data);
    }
    await q.save();
    res.json(q);
});

app.delete('/api/questions/:id', auth, validId, async (req, res) => {
    if ((await lockedQuestionIds([req.params.id])).size) {
        return res.status(409).json({ error: 'Students already answered this question, so it cannot be deleted' });
    }
    const q = await Question.findByIdAndDelete(req.params.id);
    if (!q) return res.status(404).json({ error: 'Question not found' });
    await Assignment.deleteMany({ question: req.params.id });
    res.json({ ok: true });
});

// ================= PER-CLASSROOM QUIZ CONTROL (admin only) =================
app.get('/api/classrooms/:id/assignments', auth, validId, async (req, res) => {
    if (!(await Classroom.exists({ _id: req.params.id }))) {
        return res.status(404).json({ error: 'Classroom not found' });
    }
    const [questions, asg] = await Promise.all([
        Question.find().sort({ createdAt: -1 }).lean(),
        Assignment.find({ classroom: req.params.id }).lean()
    ]);
    const counts = await Attempt.aggregate([
        { $match: { assignment: { $in: asg.map(a => a._id) } } },
        { $group: { _id: '$assignment', n: { $sum: 1 } } }
    ]);
    const cMap = Object.fromEntries(counts.map(c => [String(c._id), c.n]));
    const aMap = Object.fromEntries(asg.map(a => [String(a.question), a]));

    res.json(questions.map(q => {
        const a = aMap[String(q._id)];
        return {
            question: q,
            status: a ? effectiveStatus(a) : 'hidden',
            closesAt: a?.closesAt || null,
            submissions: a ? cMap[String(a._id)] || 0 : 0
        };
    }));
});

app.put('/api/classrooms/:id/assignments/:qid', auth, validIds('id', 'qid'), async (req, res) => {
    const { status, minutes } = req.body || {};
    if (!['hidden', 'live', 'closed'].includes(status)) {
        return res.status(400).json({ error: 'status must be hidden, live or closed (use reveal to reveal)' });
    }
    const [cls, q] = await Promise.all([
        Classroom.exists({ _id: req.params.id }),
        Question.exists({ _id: req.params.qid })
    ]);
    if (!cls || !q) return res.status(404).json({ error: 'Classroom or question not found' });

    const filter = { classroom: req.params.id, question: req.params.qid };
    const existing = await Assignment.findOne(filter).select('status').lean();
    if (existing?.status === 'revealed') {
        return res.status(409).json({ error: 'Answer already revealed. This question can no longer change' });
    }

    const update = { $set: { status } };
    if (status === 'live') {
        update.$set.publishedAt = new Date();
        const m = Number(minutes);
        if (m > 0 && m <= 240) update.$set.closesAt = new Date(Date.now() + m * 60000);
        else update.$unset = { closesAt: '' };
    }
    await Assignment.updateOne(filter, update, { upsert: true });
    res.json({ ok: true });
});

async function gradeAssignment(assignment, question) {
    const pending = await Attempt.find({ assignment: assignment._id, graded: false }).lean();
    let graded = 0;
    await Promise.all(pending.map(async a => {
        const isCorrect = a.selected === question.correct;
        const bonus = isCorrect ? question.stars : 0;
        const claimed = await Attempt.findOneAndUpdate(
            { _id: a._id, graded: false },
            { graded: true, isCorrect, bonusStars: bonus }
        );
        if (!claimed) return;
        graded++;
        if (bonus) {
            await User.updateOne(
                { _id: a.user },
                { $push: { stars: { value: bonus, source: 'quiz', kind: 'bonus', ref: assignment._id } } }
            );
        }
    }));
    return graded;
}

app.post('/api/classrooms/:id/assignments/:qid/reveal', auth, validIds('id', 'qid'), async (req, res) => {
    const a = await Assignment.findOne({ classroom: req.params.id, question: req.params.qid });
    if (!a || a.status === 'hidden') {
        return res.status(409).json({ error: 'Make the question live before revealing it' });
    }
    const q = await Question.findById(a.question).lean();
    if (!q) return res.status(404).json({ error: 'Question not found' });

    await Assignment.updateOne(
        { _id: a._id, status: { $ne: 'revealed' } },
        { status: 'revealed', revealedAt: new Date() }
    );
    const graded = await gradeAssignment(a, q);
    res.json({ ok: true, graded });
});

app.get('/api/classrooms/:id/assignments/:qid/results', auth, validIds('id', 'qid'), async (req, res) => {
    const a = await Assignment.findOne({ classroom: req.params.id, question: req.params.qid }).lean();
    if (!a) return res.status(404).json({ error: 'Not assigned yet' });

    const [attempts, users] = await Promise.all([
        Attempt.find({ assignment: a._id }).lean(),
        User.find({ classroom: req.params.id }).select('name regNo').lean()
    ]);
    const byUser = Object.fromEntries(attempts.map(t => [String(t.user), t]));
    const counts = Object.fromEntries(LETTERS.map(l => [l, 0]));
    attempts.forEach(t => { counts[t.selected]++; });

    res.json({
        status: effectiveStatus(a),
        submitted: attempts.length,
        total: users.length,
        counts,
        students: users.map(u => {
            const t = byUser[String(u._id)];
            return {
                _id: u._id, name: u.name, regNo: u.regNo,
                answered: !!t, selected: t?.selected || null, isCorrect: t?.isCorrect ?? null
            };
        })
    });
});

// ---------- 404 + error handlers ----------
app.use((req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'File is too large (max 1 MB)' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
});

if (require.main === module) {
    app.listen(process.env.PORT || 5000, () => console.log('Server running'));
}
module.exports = app;