const mongoose = require('mongoose');
const { LETTERS } = require('./config');

const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;

const Classroom = mongoose.model('Classroom', new Schema({
    name: { type: String, required: true, trim: true },
    dept: { type: String, trim: true },
    year: Number,
    clg: { type: String, trim: true },
    registrationOpen: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now }
}));

const userSchema = new Schema({
    name: { type: String, required: true, trim: true },
    regNo: { type: String, trim: true },
    regNoKey: { type: String, select: false },          // normalised register number (unique per classroom)
    classroom: { type: ObjectId, ref: 'Classroom', index: true },
    year: Number,
    dept: String,
    clg: String,
    selfRegistered: Boolean,
    pinHash: { type: String, select: false },
    pinSalt: { type: String, select: false },
    failedLogins: { type: Number, default: 0, select: false },
    lockedUntil: { type: Date, select: false },
    stars: [{
        value: { type: Number, min: 1, max: 5 },
        at: { type: Date, default: Date.now },
        source: { type: String, enum: ['admin', 'quiz'], default: 'admin' },
        kind: { type: String, enum: ['award', 'participation', 'bonus'], default: 'award' },
        ref: ObjectId
    }]
});
// the same register number cannot exist twice in one classroom
userSchema.index(
    { classroom: 1, regNoKey: 1 },
    { unique: true, partialFilterExpression: { regNoKey: { $type: 'string' } } }
);
const User = mongoose.model('User', userSchema);

const Question = mongoose.model('Question', new Schema({
    text: { type: String, required: true, trim: true },
    code: String,
    language: String,
    options: [{ _id: false, id: String, text: String }],
    correct: { type: String, enum: LETTERS, required: true },
    explanation: String,
    tags: [String],
    difficulty: { type: Number, min: 1, max: 3, default: 1 },
    stars: { type: Number, min: 1, max: 5, default: 2 },
    textHash: { type: String, index: true },
    importBatch: { type: String, index: true },
    importedAt: Date,
    createdAt: { type: Date, default: Date.now }
}));

const assignmentSchema = new Schema({
    classroom: { type: ObjectId, ref: 'Classroom', required: true },
    question: { type: ObjectId, ref: 'Question', required: true },
    status: { type: String, enum: ['hidden', 'live', 'closed', 'revealed'], default: 'hidden' },
    publishedAt: Date,
    closesAt: Date,
    revealedAt: Date
});
assignmentSchema.index({ classroom: 1, question: 1 }, { unique: true });
const Assignment = mongoose.model('Assignment', assignmentSchema);

const attemptSchema = new Schema({
    assignment: { type: ObjectId, ref: 'Assignment', required: true },
    user: { type: ObjectId, ref: 'User', required: true },
    selected: { type: String, enum: LETTERS, required: true },
    submittedAt: { type: Date, default: Date.now },
    participationAwarded: { type: Boolean, default: false },
    graded: { type: Boolean, default: false },
    isCorrect: { type: Boolean, default: null },
    bonusStars: { type: Number, default: null }
});
attemptSchema.index({ assignment: 1, user: 1 }, { unique: true });
const Attempt = mongoose.model('Attempt', attemptSchema);

// build indexes before serving traffic (they stop duplicate register numbers and double attempts)
const initModels = () => Promise.all([User, Question, Assignment, Attempt].map(m => m.init()));

module.exports = { Classroom, User, Question, Assignment, Attempt, initModels };