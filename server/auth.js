const crypto = require('crypto');
const { SECRET, ADMIN_TTL_MS } = require('./config');

// ---------- Stateless signed tokens ----------
const sign = p => crypto.createHmac('sha256', SECRET).update(p).digest('base64url');

const makeToken = (data, ttl = ADMIN_TTL_MS) => {
    const p = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + ttl })).toString('base64url');
    return `${p}.${sign(p)}`;
};

const readToken = token => {
    if (!token) return null;
    const [p, sig] = String(token).split('.');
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

// ---------- Student PINs (scrypt) ----------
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

module.exports = { makeToken, readToken, auth, studentAuth, safeEq, makePin, checkPin };