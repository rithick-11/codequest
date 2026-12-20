const router = require('express').Router();
const { LETTERS } = require('../config');
const { Classroom, User, Question, Assignment, Attempt } = require('../models');
const { auth } = require('../auth');
const { validId, validIds, effectiveStatus } = require('../utils');
const { emitClass, leaderboardChanged, scheduleExpiry, cancelExpiry } = require('../socket');

// every bank question appears in every classroom; no assignment row = hidden
router.get('/classrooms/:id/assignments', auth, validId, async (req, res) => {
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

// hide / go live (optional timer) / close
router.put('/classrooms/:id/assignments/:qid', auth, validIds('id', 'qid'), async (req, res) => {
    const { status, minutes } = req.body || {};
    if (!['hidden', 'live', 'closed'].includes(status)) {
        return res.status(400).json({ error: 'status must be hidden, live or closed (use reveal to reveal)' });
    }
    const cid = req.params.id, qid = req.params.qid;

    const [cls, q] = await Promise.all([Classroom.exists({ _id: cid }), Question.exists({ _id: qid })]);
    if (!cls || !q) return res.status(404).json({ error: 'Classroom or question not found' });

    const filter = { classroom: cid, question: qid };
    const existing = await Assignment.findOne(filter).select('status').lean();
    if (existing?.status === 'revealed') {
        return res.status(409).json({ error: 'Answer already revealed. This question can no longer change' });
    }

    const update = { $set: { status } };
    let closesAt = null;

    if (status === 'live') {
        // only one live question per classroom: close any other
        const others = await Assignment.find({ classroom: cid, status: 'live', question: { $ne: qid } })
            .select('question').lean();
        if (others.length) {
            await Assignment.updateMany({ _id: { $in: others.map(o => o._id) } }, { status: 'closed' });
            others.forEach(o => cancelExpiry(cid, o.question));
        }

        update.$set.publishedAt = new Date();
        const m = Number(minutes);
        if (m > 0 && m <= 240) {
            closesAt = new Date(Date.now() + m * 60000);
            update.$set.closesAt = closesAt;
        } else {
            update.$unset = { closesAt: '' };
        }
    }

    await Assignment.updateOne(filter, update, { upsert: true });

    if (closesAt) scheduleExpiry(cid, qid, closesAt);
    else cancelExpiry(cid, qid);

    emitClass(cid, 'quiz:changed');
    res.json({ ok: true });
});

// grade every submitted attempt once (safe to call twice); in batches to go easy on the database
async function gradeAssignment(assignment, question) {
    const pending = await Attempt.find({ assignment: assignment._id, graded: false }).lean();
    let graded = 0;

    for (let i = 0; i < pending.length; i += 25) {
        await Promise.all(pending.slice(i, i + 25).map(async a => {
            const isCorrect = a.selected === question.correct;
            const bonus = isCorrect ? question.stars : 0;
            // atomic claim: only one request can grade (and pay) each attempt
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
    }
    return graded;
}

router.post('/classrooms/:id/assignments/:qid/reveal', auth, validIds('id', 'qid'), async (req, res) => {
    const cid = req.params.id, qid = req.params.qid;
    const a = await Assignment.findOne({ classroom: cid, question: qid });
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

    cancelExpiry(cid, qid);
    emitClass(cid, 'quiz:changed');
    leaderboardChanged(cid);
    res.json({ ok: true, graded });
});

router.get('/classrooms/:id/assignments/:qid/results', auth, validIds('id', 'qid'), async (req, res) => {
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

module.exports = router;