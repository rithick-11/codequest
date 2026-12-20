const crypto = require('crypto');
const mongoose = require('mongoose');
const { User } = require('./models');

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

// a live question whose timer ran out counts as closed
const effectiveStatus = a =>
    a.status === 'live' && a.closesAt && new Date(a.closesAt) < new Date() ? 'closed' : a.status;

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
// same student + same question = same order; different students get different orders
const seededOrder = (options, seed) =>
    options
        .map(o => ({ o, k: sha(seed + o.id) }))
        .sort((a, b) => (a.k < b.k ? -1 : 1))
        .map(x => x.o);

// ---------- Register numbers ----------
const regKey = v => String(v ?? '').replace(/\s+/g, '').toUpperCase();
const REG_RE = /^[A-Z0-9][A-Z0-9\-_/.]{1,19}$/;
const PIN_RE = /^\d{4,6}$/;
const cleanName = v => String(v ?? '').replace(/\s+/g, ' ').trim();

// finds a student by register number (case-insensitive); also catches older students
// that were added before register numbers were normalised
const findByReg = (classroom, regNo) =>
    User.findOne({
        classroom,
        $or: [{ regNoKey: regKey(regNo) }, { regNo: String(regNo).trim() }]
    }).collation({ locale: 'en', strength: 2 });

// ---------- Simple in-memory rate limiter (fine: one server process) ----------
function rateLimit({ windowMs, max, message }) {
    const hits = new Map();
    setInterval(() => {
        const now = Date.now();
        for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    }, windowMs).unref();

    return (req, res, next) => {
        const now = Date.now();
        let h = hits.get(req.ip);
        if (!h || h.reset <= now) h = { n: 0, reset: now + windowMs };
        h.n++;
        hits.set(req.ip, h);
        if (h.n > max) {
            res.set('Retry-After', String(Math.ceil((h.reset - now) / 1000)));
            return res.status(429).json({ error: message });
        }
        next();
    };
}

module.exports = {
    withTotals, validIds, validId, escapeRegex, effectiveStatus, seededOrder,
    regKey, REG_RE, PIN_RE, cleanName, findByReg, rateLimit
};