require('dotenv').config();

const required = ['MONGO_URI', 'ADMIN_PASS', 'TOKEN_SECRET'];
const missing = required.filter(k => !process.env[k]);
if (missing.length) {
    console.error(`Missing environment variables: ${missing.join(', ')}`);
    process.exit(1);
}

const minutes = n => n * 60 * 1000;

module.exports = {
    PORT: Number(process.env.PORT) || 5000,
    MONGO_URI: process.env.MONGO_URI,
    ADMIN_PASS: process.env.ADMIN_PASS,
    SECRET: process.env.TOKEN_SECRET,
    allowedOrigins: (process.env.ALLOWED_ORIGINS || 'https://dsu-leaderboard.vercel.app,http://localhost:5173')
        .split(',').map(s => s.trim()).filter(Boolean),

    ADMIN_TTL_MS: minutes(12 * 60),
    STUDENT_TTL_MS: minutes(30 * 24 * 60),
    MAX_FAILED: 5,
    LOCK_MS: minutes(10),
    MAX_PER_CLASS: 200,
    MAX_BULK: 100,
    LETTERS: ['A', 'B', 'C', 'D']
};