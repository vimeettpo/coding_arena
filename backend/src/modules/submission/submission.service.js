
const TestCase = require('../../models/TestCase');
const Submission = require('../../models/Submission');
const problemService = require('../problem/problem.service');
const contestService = require('../contest/contest.service');
const judgeService = require('./judge/dockerJudgeService');
const outputComparator = require('./judge/outputComparator');
const leaderboardService = require('../leaderboard/leaderboard.service');
const { broadcastLeaderboard } = require('../../websocket/socket');

// The Submission model stores languages as JAVA / PYTHON / CPP / C / JAVASCRIPT.
// The editor sends lowercase (python, cpp, ...), so normalise once here.
const normalizeLanguage = (language) => String(language || '').trim().toUpperCase();

/**
 * "Run" — executes against either the student's custom input or the
 * problem's first visible example. Nothing is persisted.
 *
 * For contest runs, the student's individual attempt must still be active.
 */
async function run(slug, language, code, customInput, user, contestId) {
  const problem = await problemService.getPublishedBySlug(slug);

  if (contestId) {
    await contestService.assertCanSubmit(contestId, user, problem._id);
  }

  let stdin = customInput;

  if (!stdin || !stdin.trim()) {
    const visible = await TestCase.find({
      problemId: problem._id,
      hidden: false,
    });

    stdin = visible.length ? visible[0].input : '';
  }

  const result = await judgeService.execute(
    normalizeLanguage(language),
    code,
    stdin,
    problem.timeLimitMs,
    problem.memoryLimitMb
  );

  const verdict = result.verdict === 'PENDING'
    ? 'ACCEPTED'
    : result.verdict;

  const output = result.verdict === 'PENDING'
    ? result.stdout
    : result.stderr;

  return {
    verdict,
    output,
    stderr: result.stderr,
    runtimeMs: result.runtimeMs,
  };
}

/**
 * "Submit" — runs every hidden + visible test case, persists the result,
 * and broadcasts the updated leaderboard.
 *
 * For contest submissions:
 *   - The student must have an active individual attempt.
 *   - The attempt must not have expired.
 *   - The problem must belong to the contest.
 *   - PRESENTATION_ERROR is treated as a pass.
 *
 * The attempt is checked both before judging and immediately before
 * persistence so an expired attempt cannot save a late submission.
 */
async function submit(slug, rawLanguage, code, user, contestId) {
  const language = normalizeLanguage(rawLanguage);
  const problem = await problemService.getPublishedBySlug(slug);

  if (contestId) {
    await contestService.assertCanSubmit(
      contestId,
      user,
      problem._id
    );
  }

  const testCases = await TestCase.find({
    problemId: problem._id,
  });

  let finalVerdict = 'ACCEPTED';
  let passed = 0;
  let maxRuntimeMs = 0;
  let failingOutput = null;

  for (const testCase of testCases) {
    const result = await judgeService.execute(
      language,
      code,
      testCase.input,
      problem.timeLimitMs,
      problem.memoryLimitMb
    );

    maxRuntimeMs = Math.max(maxRuntimeMs, result.runtimeMs);

    const caseVerdict = result.verdict === 'PENDING'
      ? outputComparator.compare(
          result.stdout,
          testCase.expectedOutput
        )
      : result.verdict;

    const casePassed =
      caseVerdict === 'ACCEPTED' ||
      (
        Boolean(contestId) &&
        caseVerdict === 'PRESENTATION_ERROR'
      );

    if (casePassed) {
      passed++;
    } else if (finalVerdict === 'ACCEPTED') {
      // Keep the first failure encountered as the submission's verdict.
      finalVerdict = caseVerdict;
      failingOutput = result.verdict === 'PENDING'
        ? result.stdout
        : result.stderr;
    }
  }

  // Re-check the individual attempt after judging and before saving.
  // This blocks submissions if the timer expired during execution.
  if (contestId) {
    await contestService.assertCanSubmit(
      contestId,
      user,
      problem._id
    );
  }

  const submission = await Submission.create({
    userId: user.id,
    problemId: problem._id,
    contestId: contestId ? String(contestId) : null,
    language,
    code,
    verdict: finalVerdict,
    runtimeMs: maxRuntimeMs,
    testCasesPassed: passed,
    testCasesTotal: testCases.length,
    judgeOutput: failingOutput,
  });

  await broadcastLeaderboardUpdate(contestId);

  return {
    submissionId: submission.id,
    verdict: finalVerdict,
    testCasesPassed: passed,
    testCasesTotal: testCases.length,
    runtimeMs: maxRuntimeMs,
    judgeOutput: failingOutput,
  };
}

async function history(slug, user, contestId) {
  const problem = await problemService.getPublishedBySlug(slug);

  const filter = {
    userId: user.id,
    problemId: problem._id,
  };

  if (contestId) {
    filter.contestId = String(contestId);
  }

  const submissions = await Submission.find(filter)
    .sort({ createdAt: -1 })
    .limit(20);

  return submissions.map((s) => ({
    id: s.id,
    language: s.language,
    verdict: s.verdict,
    runtimeMs: s.runtimeMs,
    testCasesPassed: s.testCasesPassed,
    testCasesTotal: s.testCasesTotal,
    createdAt: s.createdAt,
  }));
}

async function broadcastLeaderboardUpdate(contestId) {
  try {
    const entries = await leaderboardService.getLeaderboard(
      contestId || null
    );

    broadcastLeaderboard(contestId || null, entries);
  } catch (err) {
    console.warn(
      `Failed to broadcast leaderboard update for contest ${contestId}:`,
      err.message
    );
  }
}

module.exports = {
  run,
  submit,
  history,
};
