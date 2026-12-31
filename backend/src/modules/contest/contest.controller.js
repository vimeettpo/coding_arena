
const ApiResponse = require('../../common/ApiResponse');
const contestService = require('./contest.service');
const trainerDashboardService = require('./trainerDashboard.service');

async function dashboard(req, res) {
  const data = await trainerDashboardService.getDashboard(req.principal.id);
  res.json(ApiResponse.ok(data));
}

async function list(req, res) {
  const data = await contestService.list(req.user || null);
  res.json(ApiResponse.ok(data));
}

async function detail(req, res) {
  const data = await contestService.getDetail(
    req.params.id,
    req.user || null
  );

  res.json(ApiResponse.ok(data));
}

async function arena(req, res) {
  const data = await contestService.getArena(
    req.params.id,
    req.user
  );

  res.json(ApiResponse.ok(data));
}

async function finish(req, res) {
  await contestService.finish(req.params.id, req.user);
  res.json(ApiResponse.message('Contest submitted.'));
}

async function register(req, res) {
  await contestService.register(req.params.id, req.user);
  res.json(ApiResponse.message('Registered for the contest.'));
}

async function create(req, res) {
  await contestService.create(req.body, req.user);
  res.json(ApiResponse.message('Contest created.'));
}

async function leaderboard(req, res) {
  const data = await contestService.getContestLeaderboard(
    req.params.id
  );

  res.json(ApiResponse.ok(data));
}

module.exports = {
  dashboard,
  list,
  detail,
  arena,
  register,
  finish,
  create,
  leaderboard,
};
