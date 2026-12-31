const mongoose = require('mongoose');

const contestParticipantSchema = new mongoose.Schema(
  {
    contestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contest',
      required: true,
    },

    userId: {
      type: String,
      required: true,
    },

    // Timer starts only when the student first enters the arena.
    attemptStartedAt: {
      type: Date,
      default: null,
    },

    // Fixed deadline. It must never be recalculated on refresh.
    expiresAt: {
      type: Date,
      default: null,
    },

    attemptStatus: {
      type: String,
      enum: ['REGISTERED', 'IN_PROGRESS', 'FINISHED', 'EXPIRED'],
      default: 'REGISTERED',
    },

    finishReason: {
      type: String,
      enum: ['MANUAL', 'TIME_EXPIRED', null],
      default: null,
    },
  },
  {
    timestamps: {
      createdAt: 'createdAt',
      updatedAt: 'updatedAt',
    },
    collection: 'contest_participants',
  }
);

contestParticipantSchema.index(
  { contestId: 1, userId: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  'ContestParticipant',
  contestParticipantSchema
);