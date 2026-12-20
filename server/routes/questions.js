const router = require('express').Router();
const crypto = require('crypto');
const { LETTERS, MAX_BULK } = require('../config');
const { Question, Assignment, Attempt } = require('../models');
const { auth } = require('../auth');
const { validId, escapeRegex } = require('../utils');

router.use('/questions', auth); // every question route is admin only

// ---------- Validation (shared by the manual form and bulk import) ----------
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

// dry run: split a list into valid / invalid / duplicates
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

// questions that already have student attempts are locked
async function lockedQuestionIds(questionIds) {
    const asg = await Assignment.find({ question: { $in: questionIds } }).select('_id question').lean();
    if (!asg.length) return new Set();
    const attempted = new Set(
        (await Attempt.distinct('assignment', { assignment: { $in: asg.map(a => a._id) } })).map(String)
    );
    return new Set(asg.filter(a => attempted.has(String(a._id))).map(a => String(a.question)));
}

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

// ---------- Bank ----------
router.get('/questions', async (req, res) => {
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

router.post('/questions', async (req, res) => {
    const v = validateQuestion(req.body);
    if (v.errors.length) return res.status(400).json({ error: v.errors.join('; '), errors: v.errors });
    res.status(201).json(await Question.create(v.data));
});

// ---------- Bulk import (declared before the /:id routes) ----------
router.get('/questions/imports', async (req, res) => {
    res.json(await Question.aggregate([
        { $match: { importBatch: { $ne: null } } },
        { $group: { _id: '$importBatch', count: { $sum: 1 }, importedAt: { $first: '$importedAt' } } },
        { $sort: { importedAt: -1 } },
        { $limit: 10 }
    ]));
});

router.post('/questions/bulk/validate', async (req, res) => {
    const list = bulkList(req, res);
    if (!list) return;
    res.json({ total: list.length, ...(await analyse(list)) });
});

router.post('/questions/bulk', async (req, res) => {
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

// undo an import (questions that already have attempts are kept)
router.delete('/questions/bulk/:batchId', async (req, res) => {
    const qs = await Question.find({ importBatch: req.params.batchId }).select('_id').lean();
    if (!qs.length) return res.status(404).json({ error: 'Import not found' });
    const locked = await lockedQuestionIds(qs.map(q => q._id));
    const removable = qs.map(q => q._id).filter(id => !locked.has(String(id)));
    await Assignment.deleteMany({ question: { $in: removable } });
    await Question.deleteMany({ _id: { $in: removable } });
    res.json({ removed: removable.length, kept: qs.length - removable.length });
});

// ---------- Edit / delete one ----------
router.put('/questions/:id', validId, async (req, res) => {
    const q = await Question.findById(req.params.id);
    if (!q) return res.status(404).json({ error: 'Question not found' });

    const locked = (await lockedQuestionIds([q._id])).has(String(q._id));
    // once students have answered, only the explanation and tags may change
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

router.delete('/questions/:id', validId, async (req, res) => {
    if ((await lockedQuestionIds([req.params.id])).size) {
        return res.status(409).json({ error: 'Students already answered this question, so it cannot be deleted' });
    }
    const q = await Question.findByIdAndDelete(req.params.id);
    if (!q) return res.status(404).json({ error: 'Question not found' });
    await Assignment.deleteMany({ question: req.params.id });
    res.json({ ok: true });
});

module.exports = router;