const mongoose = require('mongoose');
const { MONGO_URI } = require('./config');

module.exports = async function connectDB() {
    await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 8000, maxPoolSize: 20 });
    console.log('MongoDB connected');
};