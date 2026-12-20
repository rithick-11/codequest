const router = require('express').Router();
const crypto = require('crypto');
const { ADMIN_PASS } = require('../config');
const { Classroom, User, Assignment, Attempt } = require('../models');
const { auth, makeToken, safeEq, makePin } = require('../auth');
const { withTotals, validId, regKey, cleanName, findByReg, rateLimit } = require('../utils');
const { leaderboardChanged, onlineCount } = require('../socket');

// ----- Admin login -----
router.post(
    '/login',
    rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many login attempts. Try again in 15 minutes' }),
    (req, res) => {
        if (safeEq(req.body?.password, ADMIN_PASS)) {
            return res.json({ token: makeToken({ role: 'admin' }) });
        }
        res.status(401).json({ error: 'Incorrect password' });
    }
);

router.get('/verify', auth, (req, res) => res.json({ ok: true }));

// how many devices are connected right now (handy to watch on a small server)
router.get('/admin/online', auth, (req, res) => res.json({ connections: onlineCount() }));

// ----- Classrooms -----
router.get('/classrooms', async (req, res) => {
    const classrooms = await Classroom.find().sort({ createdAt: -1 }).lean();
    const counts = await User.aggregate([{ $group: { _id: '$classroom', n: { $sum: 1 } } }]);
    const map = Object.fromEntries(counts.map(c => [String(c._id), c.n]));
    res.json(classrooms.map(c => ({ ...c, studentCount: map[String(c._id)] || 0 })));
});

router.post('/classrooms', auth, async (req, res) => {
    const { name, dept, year, clg } = req.body || {};
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
    res.status(201).json(await Classroom.create({ name, dept, year, clg }));
});

// open / close self registration for one classroom
router.put('/classrooms/:id/registration', auth, validId, async (req, res) => {
    const c = await Classroom.findByIdAndUpdate(
        req.params.id,
        { registrationOpen: req.body?.open === true },
        { new: true }
    ).lean();
    if (!c) return res.status(404).json({ error: 'Classroom not found' });
    res.json({ registrationOpen: c.registrationOpen });
});

router.delete('/classrooms/:id', auth, validId, async (req, res) => {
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
router.get('/classrooms/:id/users', validId, async (req, res) => {
    const classroom = await Classroom.findById(req.params.id).lean();
    if (!classroom) return res.status(404).json({ error: 'Classroom not found' });
    const users = await User.find({ classroom: req.params.id }).lean();
    res.json({ classroom, users: withTotals(users) });
});

// admin adds a student manually
router.post('/classrooms/:id/users', auth, validId, async (req, res) => {
    const name = cleanName(req.body?.name);
    const regNo = String(req.body?.regNo ?? '').trim();
    if (!name) return res.status(400).json({ error: 'name is required' });
    if (!(await Classroom.exists({ _id: req.params.id }))) {
        return res.status(404).json({ error: 'Classroom not found' });
    }
    const taken = { error: `Register number ${regNo} already exists in this classroom` };
    if (regNo && (await findByReg(req.params.id, regNo))) return res.status(409).json(taken);

    try {
        const user = await User.create({
            name, regNo,
            regNoKey: regNo ? regKey(regNo) : undefined,
            classroom: req.params.id
        });
        leaderboardChanged(req.params.id);
        res.status(201).json(user);
    } catch (e) {
        if (e.code === 11000) return res.status(409).json(taken);
        throw e;
    }
});

// ----- Users -----
router.get('/users', async (req, res) => {
    const filter = {};
    if (req.query.classroom) {
        if (!require('mongoose').isValidObjectId(req.query.classroom)) {
            return res.status(400).json({ error: 'Invalid classroom id' });
        }
        filter.classroom = req.query.classroom;
    }
    res.json(withTotals(await User.find(filter).lean()));
});

router.post('/users/:id/stars', auth, validId, async (req, res) => {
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
    leaderboardChanged(user.classroom);
    res.json(user);
});

// generates a new login PIN (forgotten PIN, or a student the admin added manually)
router.post('/users/:id/reset-pin', auth, validId, async (req, res) => {
    const pin = String(crypto.randomInt(1000, 10000));
    const u = await User.findByIdAndUpdate(req.params.id, {
        ...(await makePin(pin)),
        failedLogins: 0,
        $unset: { lockedUntil: '' }
    });
    if (!u) return res.status(404).json({ error: 'User not found' });
    res.json({ pin });
});

router.delete('/users/:id', auth, validId, async (req, res) => {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    await Attempt.deleteMany({ user: req.params.id });
    leaderboardChanged(user.classroom);
    res.json({ ok: true });
});

module.exports = router;