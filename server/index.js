const dns = require('node:dns');
if (process.env.NODE_ENV !== 'production') dns.setServers(['8.8.8.8', '1.1.1.1']);

const http = require('http');
const mongoose = require('mongoose');
const { PORT } = require('./config');
const connectDB = require('./db');
const { initModels } = require('./models');
const app = require('./app');
const { initSocket, rearmExpiries, closeSocket } = require('./socket');

async function main() {
    await connectDB();
    await initModels();

    const server = http.createServer(app);
    initSocket(server);
    await rearmExpiries();

    server.listen(PORT, () => console.log(`Server running on port ${PORT}`));

    const shutdown = () => {
        console.log('Shutting down...');
        closeSocket(async () => {
            await mongoose.connection.close();
            process.exit(0);
        });
        setTimeout(() => process.exit(1), 8000).unref();
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
}

process.on('unhandledRejection', err => console.error('Unhandled rejection:', err));

main().catch(err => {
    console.error('Failed to start:', err);
    process.exit(1);
});