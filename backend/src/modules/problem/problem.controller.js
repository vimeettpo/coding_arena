const ApiResponse = require('../../common/ApiResponse');
const problemService = require('./problem.service');
const submissionService = require('../submission/submission.service');

async function list(req, res) {
  const { difficulty, page = 0, size = 20 } = req.query;
  const data = await problemService.list(difficulty, parseInt(page, 10), parseInt(size, 10), req.user || null);
  res.json(ApiResponse.ok(data));
}

async function detail(req, res) {
  const data = await problemService.getDetail(req.params.slug);
  res.json(ApiResponse.ok(data));
}

async function run(req, res) {
  const { language, code, customInput } = req.body;
  const { contestId } = req.query;
  const data = await submissionService.run(req.params.slug, language, code, customInput, req.user, contestId || null);
  res.json(ApiResponse.ok(data));
}

async function submit(req, res) {
  const { language, code } = req.body;
  const { contestId } = req.query;
  const data = await submissionService.submit(req.params.slug, language, code, req.user, contestId || null);
  res.json(ApiResponse.ok(data));
}

async function submissions(req, res) {
  const { contestId } = req.query;
  const data = await submissionService.history(req.params.slug, req.user, contestId || null);
  res.json(ApiResponse.ok(data));
}

async function create(req, res) {
  await problemService.create(req.body, req.user);
  res.json(ApiResponse.message('Problem created. Publish it once it\'s reviewed.'));
}

async function compile(req, res) {
  const { language, code, stdin, customInput } = req.body;
  const input = stdin !== undefined ? stdin : customInput;
  const judgeService = require('../submission/judge/dockerJudgeService');
  const result = await judgeService.execute(language, code, input || '', 5000, 256);
  res.json(ApiResponse.ok({
    verdict: result.verdict === 'PENDING' ? 'ACCEPTED' : result.verdict,
    output: result.stdout || result.stderr || '',
    stderr: result.stderr || '',
    runtimeMs: result.runtimeMs || 0,
  }));
}

async function compileStream(req, res) {
  const { language, code } = req.body;
  const universalCompiler = require('../submission/judge/universalCompiler');

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  let closed = false;
  let activeSessionId = null;

  const sendEvent = (event, data) => {
    if (event === 'session' && data?.sessionId) {
      activeSessionId = data.sessionId;
    }
    if (closed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    if (event === 'done') {
      closed = true;
      res.end();
    }
  };

  res.on('close', () => {
    if (closed) return;
    closed = true;
    if (activeSessionId) {
      universalCompiler.stopSession(activeSessionId);
    }
  });

  activeSessionId = await universalCompiler.startInteractiveSession({
    language,
    code,
    emit: sendEvent,
  });
}

async function compileInput(req, res) {
  const { sessionId, input } = req.body;
  const universalCompiler = require('../submission/judge/universalCompiler');
  const accepted = universalCompiler.sendSessionInput(sessionId, input);
  res.json(ApiResponse.ok({ accepted }));
}

async function compileEof(req, res) {
  const { sessionId } = req.body;
  const universalCompiler = require('../submission/judge/universalCompiler');
  const accepted = universalCompiler.endSessionInput(sessionId);
  res.json(ApiResponse.ok({ accepted }));
}

async function compileStop(req, res) {
  const { sessionId } = req.body;
  const universalCompiler = require('../submission/judge/universalCompiler');
  const stopped = universalCompiler.stopSession(sessionId);
  res.json(ApiResponse.ok({ stopped }));
}

module.exports = {
  list,
  detail,
  run,
  submit,
  submissions,
  create,
  compile,
  compileStream,
  compileInput,
  compileEof,
  compileStop,
};
