const router = require('express').Router();
const { LETTERS, MAX_PER_CLASS, MAX_FAILED, LOCK_MS, STUDENT_TTL_MS } = require('../config');
const { Classroom, User, Question, Assignment, Attempt } = require('../models');
const { makeToken, studentAuth, makePin, checkPin } = require('../auth');
const {
    validId, validIds, regKey, REG_RE, PIN_RE, cleanName, findByReg, effectiveStatus, seededOrder
} = require('../utils');
const { leaderboardChanged, emitAdmins } = require('../socket');

const studentToken = (user, cid) =>
    makeToken({ role: 'student', uid: String(user._id), cid: String(cid) }, STUDENT_TTL_MS);

// ----- Register -----
router.post('/classrooms/:id/register', validId, async (req, res) => {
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

    leaderboardChanged(req.params.id);
    res.status(201).json({
        token: studentToken(user, req.params.id),
        student: { _id: user._id, name: user.name, regNo: user.regNo }
    });
});

// ----- Login -----
router.post('/classrooms/:id/student-login', validId, async (req, res) => {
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
        token: studentToken(user, req.params.id),
        student: { _id: user._id, name: user.name, regNo: user.regNo }
    });
});

// ----- What this student sees -----
// scope=current  -> the most recently started question (any state)
// scope=previous -> every question before that one
// the correct answer is only included once a question is revealed
router.get('/classrooms/:id/quiz', validId, studentAuth, async (req, res) => {
    if (req.student.cid !== req.params.id) {
        return res.status(401).json({ error: 'Please log in to this classroom' });
    }
    const user = await User.findOne({ _id: req.student.uid, classroom: req.params.id }).select('name').lean();
    if (!user) return res.status(401).json({ error: 'Your account was not found. Please log in again' });

    const scope = req.query.scope === 'previous' ? 'previous' : 'current';

    const all = await Assignment.find({ classroom: req.params.id, status: { $ne: 'hidden' } })
        .sort({ publishedAt: -1 }).lean();

    const currentA = all[0];
    const previousCount = Math.max(0, all.length - 1);
    const asg = scope === 'current' ? (currentA ? [currentA] : []) : all.slice(1);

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

// ----- Submit an answer (once, no grading information returned) -----
router.post('/assignments/:aid/attempt', validIds('aid'), studentAuth, async (req, res) => {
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

    emitAdmins('submission', { classroomId: String(a.classroom), questionId: String(a.question) });
    res.status(201).json({ submitted: true, selected });
});

module.exports = router;