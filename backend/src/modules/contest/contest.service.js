
const Contest = require('../../models/Contest');
const ContestParticipant = require('../../models/ContestParticipant');
const Problem = require('../../models/Problem');
const Submission = require('../../models/Submission');
const ContestFinish = require('../../models/ContestFinish');
const { query } = require('../../config/postgres');
const {
  BadRequestException,
  ResourceNotFoundException,
} = require('../../common/errors');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function getById(id) {
  const contest = await Contest.findById(id).catch(() => null);

  if (!contest) {
    throw ResourceNotFoundException.of('Contest', 'id', id);
  }

  return contest;
}

function timeState(contest) {
  const now = new Date();
  const started = now >= new Date(contest.startTime);
  const ended = now > new Date(contest.endTime);

  return {
    started,
    ended,
    live: started && !ended,
  };
}

async function getParticipant(contestId, userId) {
  return ContestParticipant.findOne({
    contestId,
    userId: String(userId),
  });
}

// Finalize an expired individual attempt.
// The database condition ensures only an active, expired attempt is changed.
async function expireAttempt(contestId, userId) {
  const now = new Date();

  const result = await ContestParticipant.updateOne(
    {
      contestId,
      userId: String(userId),
      attemptStatus: 'IN_PROGRESS',
      expiresAt: { $lte: now },
    },
    {
      $set: {
        attemptStatus: 'EXPIRED',
        finishReason: 'TIME_EXPIRED',
      },
    }
  );

  // Also ensure an already-expired attempt has a finish record.
  const participant = await getParticipant(contestId, userId);

  if (participant?.attemptStatus === 'EXPIRED') {
    await ContestFinish.updateOne(
      {
        contestId,
        userId: String(userId),
      },
      {
        $setOnInsert: {
          finishedAt: now,
        },
      },
      {
        upsert: true,
      }
    );
  }

  return result;
}

// ---------------------------------------------------------------------------
// Admin / trainer
// ---------------------------------------------------------------------------

async function create(request, creator) {
  if (!(new Date(request.endTime) > new Date(request.startTime))) {
    throw new BadRequestException(
      'Contest end time must be after the start time.'
    );
  }

  const durationMinutes = Number(request.durationMinutes || 60);

  if (!Number.isInteger(durationMinutes) || durationMinutes < 1) {
    throw new BadRequestException(
      'Contest duration must be at least 1 minute.'
    );
  }

  const problems = await Problem.find({
    _id: { $in: request.problemIds },
  });

  if (problems.length !== request.problemIds.length) {
    throw new BadRequestException(
      'One or more problem IDs are invalid.'
    );
  }

  return Contest.create({
    title: request.title,
    description: request.description,
    startTime: request.startTime,
    endTime: request.endTime,
    durationMinutes,
    negativeMarking: request.negativeMarking,
    createdById: creator.id,
    problemIds: problems.map((p) => p._id),
  });
}

// ---------------------------------------------------------------------------
// Student: list, detail, register
// ---------------------------------------------------------------------------

async function list(currentUser = null) {
  const contests = await Contest.find().sort({ startTime: -1 });

  return Promise.all(
    contests.map(async (c) => {
      const participant = currentUser
        ? await ContestParticipant.findOne({
            contestId: c._id,
            userId: String(currentUser.id),
          }).lean()
        : null;

      const participantCount =
        await ContestParticipant.countDocuments({
          contestId: c._id,
        });

      const attemptStatus =
        participant?.attemptStatus || 'REGISTERED';

      const expiresAt = participant?.expiresAt || null;

      const canResume =
        attemptStatus === 'IN_PROGRESS' &&
        expiresAt &&
        new Date(expiresAt) > new Date();

      return {
        id: c.id,
        title: c.title,
        startTime: c.startTime,
        endTime: c.endTime,
        durationMinutes: c.durationMinutes || 60,
        status: c.getStatus(),
        problemCount: c.problemIds.length,
        participantCount,

        registered: Boolean(participant),
        attemptStartedAt: participant?.attemptStartedAt || null,
        expiresAt,
        attemptStatus,
        canResume: Boolean(canResume),
        finished:
          attemptStatus === 'FINISHED' ||
          attemptStatus === 'EXPIRED',
      };
    })
  );
}

async function getDetail(contestId, currentUser) {
  const contest = await getById(contestId);
  const { started, live } = timeState(contest);

  let participant = currentUser
    ? await getParticipant(contest._id, currentUser.id)
    : null;

  const registered = Boolean(participant);

  const legacyFinished = currentUser
    ? Boolean(
        await ContestFinish.exists({
          contestId: contest._id,
          userId: String(currentUser.id),
        })
      )
    : false;

  // Finalize an expired attempt and reload its latest database state.
  if (
    participant?.attemptStatus === 'IN_PROGRESS' &&
    participant.expiresAt &&
    new Date(participant.expiresAt) <= new Date()
  ) {
    await expireAttempt(contest._id, currentUser.id);

    participant = await getParticipant(
      contest._id,
      currentUser.id
    );
  }

  const finished =
    legacyFinished ||
    participant?.attemptStatus === 'FINISHED' ||
    participant?.attemptStatus === 'EXPIRED';

  let problemSummaries = [];

  // Problems stay hidden until the global contest has started.
  if (started) {
    const problems = await Problem.find({
      _id: { $in: contest.problemIds },
    });

    let solvedIds = new Set();

    if (currentUser) {
      const solved = await Submission.find({
        contestId: String(contest._id),
        userId: String(currentUser.id),
        verdict: 'ACCEPTED',
      }).distinct('problemId');

      solvedIds = new Set(solved.map(String));
    }

    problemSummaries = problems.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      difficulty: p.difficulty,
      tags: p.tags,
      solved: solvedIds.has(String(p.id)),
      acceptanceRate: 0,
    }));
  }

  const attemptStatus =
    participant?.attemptStatus || 'REGISTERED';

  const expiresAt = participant?.expiresAt || null;

  const canResume =
    attemptStatus === 'IN_PROGRESS' &&
    !finished &&
    expiresAt &&
    new Date(expiresAt) > new Date();

  return {
    id: contest.id,
    title: contest.title,
    description: contest.description,
    startTime: contest.startTime,
    endTime: contest.endTime,
    durationMinutes: contest.durationMinutes || 60,
    negativeMarking: contest.negativeMarking,
    status: contest.getStatus(),
    problems: problemSummaries,
    problemCount: contest.problemIds.length,

    registered,
    finished,

    attemptStatus,
    attemptStartedAt: participant?.attemptStartedAt || null,
    expiresAt,

    remainingMs: canResume
      ? Math.max(0, new Date(expiresAt).getTime() - Date.now())
      : 0,

    canEnter:
      registered &&
      live &&
      !finished &&
      attemptStatus === 'REGISTERED',

    canResume: Boolean(canResume),
  };
}

async function register(contestId, user) {
  const contest = await getById(contestId);
  const { ended } = timeState(contest);

  if (ended) {
    throw new BadRequestException(
      'This contest has already ended.'
    );
  }

  const exists = await ContestParticipant.exists({
    contestId: contest._id,
    userId: String(user.id),
  });

  if (exists) return;

  await ContestParticipant.create({
    contestId: contest._id,
    userId: String(user.id),
    attemptStatus: 'REGISTERED',
  });
}

// ---------------------------------------------------------------------------
// Student arena
// ---------------------------------------------------------------------------

async function getArena(contestId, user) {
  const contest = await getById(contestId);

  let participant = await getParticipant(
    contest._id,
    user.id
  );

  if (!participant) {
    throw new BadRequestException(
      'Register for the contest to enter.'
    );
  }

  const now = new Date();

  // Start the individual timer only on the first actual arena entry.
  if (!participant.attemptStartedAt) {
    if (now < new Date(contest.startTime)) {
      throw new BadRequestException(
        'This contest has not started yet.'
      );
    }

    if (now > new Date(contest.endTime)) {
      throw new BadRequestException(
        'The contest registration window has closed.'
      );
    }

    const durationMinutes = Number(
      contest.durationMinutes || 60
    );

    participant = await ContestParticipant.findOneAndUpdate(
      {
        contestId: contest._id,
        userId: String(user.id),
        attemptStartedAt: null,
        attemptStatus: 'REGISTERED',
      },
      {
        $set: {
          attemptStartedAt: now,
          expiresAt: new Date(
            now.getTime() + durationMinutes * 60 * 1000
          ),
          attemptStatus: 'IN_PROGRESS',
        },
      },
      {
        new: true,
      }
    );

    // Another simultaneous request may have started the attempt.
    if (!participant) {
      participant = await getParticipant(
        contest._id,
        user.id
      );
    }
  }

  if (!participant) {
    throw new BadRequestException(
      'Unable to load your contest attempt.'
    );
  }

  if (participant.attemptStatus !== 'IN_PROGRESS') {
    throw new BadRequestException(
      'Your contest attempt has already finished.'
    );
  }

  if (
    !participant.expiresAt ||
    new Date(participant.expiresAt) <= new Date()
  ) {
    await expireAttempt(contest._id, user.id);

    throw new BadRequestException(
      'Your contest time has expired.'
    );
  }

  // Load the contest details, then verify the attempt again.
  // This avoids returning an active attempt if it expired or was
  // manually finished while the details were being loaded.
  const detail = await getDetail(contestId, user);

  participant = await getParticipant(
    contest._id,
    user.id
  );

  if (
    !participant ||
    participant.attemptStatus !== 'IN_PROGRESS'
  ) {
    throw new BadRequestException(
      'Your contest attempt has already finished.'
    );
  }

  if (
    !participant.expiresAt ||
    new Date(participant.expiresAt) <= new Date()
  ) {
    await expireAttempt(contest._id, user.id);

    throw new BadRequestException(
      'Your contest time has expired.'
    );
  }

  return {
    ...detail,
    durationMinutes: contest.durationMinutes || 60,
    attemptStartedAt: participant.attemptStartedAt,
    expiresAt: participant.expiresAt,
    attemptStatus: 'IN_PROGRESS',
    remainingMs: Math.max(
      0,
      new Date(participant.expiresAt).getTime() - Date.now()
    ),
    canEnter: false,
    canResume: true,
    finished: false,
  };
}

// ---------------------------------------------------------------------------
// Student finishes the contest manually
// ---------------------------------------------------------------------------

async function finish(contestId, user) {
  const contest = await getById(contestId);

  let participant = await getParticipant(
    contest._id,
    user.id
  );

  if (!participant) {
    throw new BadRequestException(
      'You are not registered for this contest.'
    );
  }

  if (
    participant.attemptStatus === 'FINISHED' ||
    participant.attemptStatus === 'EXPIRED'
  ) {
    return;
  }

  if (participant.attemptStatus !== 'IN_PROGRESS') {
    throw new BadRequestException(
      'Your contest attempt has not started.'
    );
  }

  const now = new Date();

  if (
    !participant.expiresAt ||
    new Date(participant.expiresAt) <= now
  ) {
    await expireAttempt(contest._id, user.id);
    return;
  }

  // Atomic check: the attempt must still be active and unexpired.
  const result = await ContestParticipant.updateOne(
    {
      contestId: contest._id,
      userId: String(user.id),
      attemptStatus: 'IN_PROGRESS',
      expiresAt: { $gt: new Date() },
    },
    {
      $set: {
        attemptStatus: 'FINISHED',
        finishReason: 'MANUAL',
      },
    }
  );

  if (result.modifiedCount === 1) {
    await ContestFinish.updateOne(
      {
        contestId: contest._id,
        userId: String(user.id),
      },
      {
        $setOnInsert: {
          finishedAt: new Date(),
        },
      },
      {
        upsert: true,
      }
    );

    return;
  }

  // The attempt may have expired between the initial read and update.
  participant = await getParticipant(
    contest._id,
    user.id
  );

  if (
    participant?.attemptStatus === 'IN_PROGRESS' &&
    (
      !participant.expiresAt ||
      new Date(participant.expiresAt) <= new Date()
    )
  ) {
    await expireAttempt(contest._id, user.id);
    return;
  }

  if (
    participant?.attemptStatus === 'FINISHED' ||
    participant?.attemptStatus === 'EXPIRED'
  ) {
    return;
  }

  throw new BadRequestException(
    'Unable to finish your contest attempt. Please reload the page.'
  );
}

// ---------------------------------------------------------------------------
// Submission guard
// ---------------------------------------------------------------------------

async function assertCanSubmit(contestId, user, problemId) {
  const contest = await getById(contestId);

  const participant = await getParticipant(
    contest._id,
    user.id
  );

  if (!participant) {
    throw new BadRequestException(
      'Register for the contest first.'
    );
  }

  if (participant.attemptStatus !== 'IN_PROGRESS') {
    throw new BadRequestException(
      'Your contest attempt is not active.'
    );
  }

  if (
    !participant.expiresAt ||
    new Date(participant.expiresAt) <= new Date()
  ) {
    await expireAttempt(contest._id, user.id);

    throw new BadRequestException(
      'Your contest time has expired.'
    );
  }

  const legacyFinished = await ContestFinish.exists({
    contestId: contest._id,
    userId: String(user.id),
  });

  if (legacyFinished) {
    throw new BadRequestException(
      'You have already submitted this contest.'
    );
  }

  const belongsToContest = contest.problemIds.some(
    (id) => String(id) === String(problemId)
  );

  if (!belongsToContest) {
    throw new BadRequestException(
      'This problem is not part of the contest.'
    );
  }

  // An active attempt is allowed to continue after global contest end.

  return contest;
}

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------

async function getContestLeaderboard(contestId) {
  const contest = await getById(contestId);
  const contestIdStr = String(contest._id);

  const accepted = await Submission.find({
    $or: [
      { contestId: contestIdStr },
      { contestId: String(contest.id) },
    ],
    verdict: 'ACCEPTED',
  }).sort({ createdAt: 1 });

  const participants = await ContestParticipant.find({
    contestId: contest._id,
  }).lean();

  const registeredUserIds = new Set(
    participants.map((p) => String(p.userId))
  );

  const byUserId = new Map();

  // Initialize registered participants.
  for (const uid of registeredUserIds) {
    byUserId.set(uid, {
      solvedProblems: new Set(),
      totalRuntimeMs: 0,
    });
  }

  // Record accepted submissions.
  for (const s of accepted) {
    const uid = String(s.userId);

    if (!byUserId.has(uid)) {
      byUserId.set(uid, {
        solvedProblems: new Set(),
        totalRuntimeMs: 0,
      });
    }

    const entry = byUserId.get(uid);
    const pid = String(s.problemId);

    // Count runtime only for the first accepted submission of each problem.
    if (!entry.solvedProblems.has(pid)) {
      entry.solvedProblems.add(pid);
      entry.totalRuntimeMs += s.runtimeMs || 0;
    }
  }

  const userIds = [...byUserId.keys()];
  const userMap = {};

  if (userIds.length > 0) {
    try {
      const res = await query(
        `SELECT id, name, email, college_id, branch, year
         FROM users
         WHERE id::text = ANY($1)`,
        [userIds]
      );

      res.rows.forEach((r) => {
        userMap[String(r.id)] = r;
      });
    } catch (err) {
      console.error(
        'Error fetching contest users from Postgres:',
        err.message
      );
    }
  }

  const standings = [...byUserId.entries()].map(
    ([userId, data]) => {
      const u = userMap[userId] || {};
      const solved = data.solvedProblems.size;

      return {
        userId,
        name: u.name || 'Student',
        email: u.email || 'N/A',
        collegeId: u.college_id || '—',
        branch: u.branch || '—',
        year: u.year || null,
        problemsSolved: solved,
        score: solved * 100,
        totalRuntimeMs: data.totalRuntimeMs,
      };
    }
  );

  // Score desc, then solved desc, then runtime asc.
  standings.sort(
    (a, b) =>
      b.score - a.score ||
      b.problemsSolved - a.problemsSolved ||
      a.totalRuntimeMs - b.totalRuntimeMs
  );

  standings.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });

  return {
    contestId: contest.id,
    contestTitle: contest.title,
    startTime: contest.startTime,
    endTime: contest.endTime,
    status: contest.getStatus(),
    totalProblems: contest.problemIds.length,
    standings,
  };
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

module.exports = {
  create,
  list,
  getDetail,
  register,
  getById,
  getContestLeaderboard,
  getArena,
  finish,
  assertCanSubmit,
};
