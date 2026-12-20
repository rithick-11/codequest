const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { allowedOrigins } = require('./config');

const app = express();
app.set('trust proxy', 1); // behind Caddy, so req.ip is the real client
app.disable('x-powered-by');

app.use(cors({
    origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400
}));
app.use(express.json({ limit: '1mb' }));

app.get('/', (req, res) => res.json({ ok: true }));
app.get('/health', (req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1 }));

app.use('/api', require('./routes/admin'));
app.use('/api', require('./routes/student'));
app.use('/api', require('./routes/questions'));
app.use('/api', require('./routes/quiz'));

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'File is too large (max 1 MB)' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;