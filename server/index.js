const dns = require('node:dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

require('dotenv').config();
const express = require('express'), mongoose = require('mongoose');
const cors = require('cors'), crypto = require('crypto');
const app = express(); app.use(cors(), express.json());

app.use(cors());
app.use(express.json());

let conn;
app.use(async (req, res, next) => {
    if (!conn) conn = mongoose.connect(process.env.MONGO_URI);
    await conn;
    next();
});

const User = mongoose.model('User', new mongoose.Schema({
    name: String, year: Number, dept: String, clg: String,
    stars: [{
        value: { type: Number, min: 1, max: 5 },
        at: { type: Date, default: Date.now }
    }]
}));

const tokens = new Set();
const auth = (req, res, next) =>
    tokens.has(req.headers.authorization) ? next() : res.sendStatus(401);

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    if (username === process.env.ADMIN_USER && password === process.env.ADMIN_PASS) {
        const t = crypto.randomUUID(); tokens.add(t);
        return res.json({ token: t });
    }
    res.sendStatus(401);
});

app.get('/api/users', async (req, res) => {
    const users = await User.find().lean();
    res.json(users.map(u => ({
        ...u,
        total: u.stars.reduce((s, x) => s + x.value, 0),
        lastAt: u.stars.at(-1)?.at || null
    })).sort((a, b) => b.total - a.total));
});

app.post('/api/users', auth, async (req, res) =>
    res.json(await User.create(req.body)));

app.post('/api/users/:id/stars', auth, async (req, res) => {
    const value = Number(req.body.value);
    if (!(value >= 1 && value <= 5)) return res.sendStatus(400);
    res.json(await User.findByIdAndUpdate(req.params.id,
        { $push: { stars: { value } } }, { new: true }));
});

if (require.main === module) app.listen(5000, () => console.log('Server on 5000'));
module.exports = app;