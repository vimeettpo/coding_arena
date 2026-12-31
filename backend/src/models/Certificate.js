const mongoose = require('mongoose');

// One certificate per student per contest. Issued the first time the student
// asks for it after the contest has ended, then frozen (rank/score never change).
const certificateSchema = new mongoose.Schema(
  {
    certId: { type: String, required: true, unique: true, index: true },
    contestId: { type: mongoose.Schema.Types.ObjectId, ref: 'Contest', required: true },
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    collegeId: { type: String, default: null },
    branch: { type: String, default: null },
    contestTitle: { type: String, required: true },
    contestEnd: { type: Date, required: true },
    rank: { type: Number, required: true },
    totalParticipants: { type: Number, required: true },
    problemsSolved: { type: Number, default: 0 },
    totalProblems: { type: Number, default: 0 },
    score: { type: Number, default: 0 },
    issuedAt: { type: Date, default: Date.now },
  },
  { collection: 'certificates' }
);

certificateSchema.index({ contestId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('Certificate', certificateSchema);
