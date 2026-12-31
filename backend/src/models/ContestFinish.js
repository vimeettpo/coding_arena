const mongoose = require('mongoose');

// One row per student who pressed "Submit Contest" (finished the contest early).
const contestFinishSchema = new mongoose.Schema(
  {
    contestId: { type: mongoose.Schema.Types.ObjectId, ref: 'Contest', required: true, index: true },
    userId: { type: String, required: true },
    finishedAt: { type: Date, default: Date.now },
  },
  { collection: 'contest_finishes' }
);

contestFinishSchema.index({ contestId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('ContestFinish', contestFinishSchema);
