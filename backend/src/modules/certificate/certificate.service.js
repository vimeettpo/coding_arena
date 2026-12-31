const crypto = require('crypto');
const Contest = require('../../models/Contest');
const ContestParticipant = require('../../models/ContestParticipant');
const ContestFinish = require('../../models/ContestFinish');
const Submission = require('../../models/Submission');
const Certificate = require('../../models/Certificate');
const contestService = require('../contest/contest.service');
const { BadRequestException, ResourceNotFoundException } = require('../../common/errors');
const { generateCertificatePdf } = require('./certificatePdf');

const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');

const newCertId = () => `CA-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

function toDto(cert) {
  return {
    status: 'ISSUED',
    certId: cert.certId,
    contestId: String(cert.contestId),
    contestTitle: cert.contestTitle,
    name: cert.name,
    rank: cert.rank,
    totalParticipants: cert.totalParticipants,
    problemsSolved: cert.problemsSolved,
    totalProblems: cert.totalProblems,
    score: cert.score,
    contestEnd: cert.contestEnd,
    issuedAt: cert.issuedAt,
    achievement: cert.rank <= 3 && cert.problemsSolved > 0,
  };
}

/**
 * "Attended" = registered AND actually took part: made at least one
 * submission in the contest, or pressed "Submit Contest".
 */
async function attended(contest, user) {
  const uid = String(user.id);
  const registered = await ContestParticipant.exists({ contestId: contest._id, userId: user.id });
  if (!registered) return false;
  if (await Submission.exists({ contestId: String(contest._id), userId: uid })) return true;
  return Boolean(await ContestFinish.exists({ contestId: contest._id, userId: uid }));
}

async function ensureCertificate(contest, user) {
  const uid = String(user.id);
  const existing = await Certificate.findOne({ contestId: contest._id, userId: uid });
  if (existing) return existing;

  const board = await contestService.getContestLeaderboard(contest.id);
  const me = board.standings.find((s) => String(s.userId) === uid);
  if (!me) throw new BadRequestException('Could not find your result for this contest.');

  const data = {
    contestId: contest._id,
    userId: uid,
    name: (me.name && me.name !== 'Student' ? me.name : user.name || user.fullName) || 'Student',
    collegeId: me.collegeId && me.collegeId !== '—' ? me.collegeId : null,
    branch: me.branch && me.branch !== '—' ? me.branch : null,
    contestTitle: contest.title,
    contestEnd: contest.endTime,
    rank: me.rank,
    totalParticipants: board.standings.length,
    problemsSolved: me.problemsSolved,
    totalProblems: board.totalProblems,
    score: me.score,
  };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await Certificate.create({ ...data, certId: newCertId() });
    } catch (err) {
      if (err.code !== 11000) throw err;
      // Duplicate: either the same student was issued in parallel, or the random id collided.
      const again = await Certificate.findOne({ contestId: contest._id, userId: uid });
      if (again) return again;
    }
  }
  throw new BadRequestException('Could not issue the certificate. Please try again.');
}

/** All certificates (and upcoming ones) for the logged-in student. */
async function listMine(user) {
  const participations = await ContestParticipant.find({ userId: user.id }).lean();
  const contests = await Contest.find({ _id: { $in: participations.map((p) => p.contestId) } }).sort({ endTime: -1 });
  const now = new Date();

  const items = [];
  for (const contest of contests) {
    const ended = now > new Date(contest.endTime);
    const didAttend = await attended(contest, user);

    if (!didAttend) {
      if (ended) {
        items.push({
          status: 'NOT_ELIGIBLE',
          contestId: contest.id,
          contestTitle: contest.title,
          contestEnd: contest.endTime,
          message: 'You registered but did not attempt any problem, so no certificate was issued.',
        });
      }
      continue;
    }

    if (!ended) {
      items.push({
        status: 'PENDING',
        contestId: contest.id,
        contestTitle: contest.title,
        contestEnd: contest.endTime,
        message: 'Your certificate will be available once the contest ends.',
      });
      continue;
    }

    items.push(toDto(await ensureCertificate(contest, user)));
  }
  return items;
}

/** Public: anyone scanning the QR code can check a certificate. */
async function verify(certId) {
  const cert = await Certificate.findOne({ certId: String(certId).trim().toUpperCase() });
  if (!cert) throw ResourceNotFoundException.of('Certificate', 'id', certId);
  return { valid: true, ...toDto(cert), collegeId: cert.collegeId, branch: cert.branch };
}

/** PDF for the owner of the certificate. */
async function getPdf(certId, user) {
  const cert = await Certificate.findOne({ certId: String(certId).trim().toUpperCase() });
  if (!cert) throw ResourceNotFoundException.of('Certificate', 'id', certId);
  if (cert.userId !== String(user.id)) {
    throw new BadRequestException('This certificate belongs to another student.');
  }
  const dto = toDto(cert);
  const buffer = await generateCertificatePdf(dto, `${FRONTEND_URL}/verify/${cert.certId}`);
  return { buffer, filename: `Certificate-${cert.certId}.pdf` };
}

module.exports = { listMine, verify, getPdf };
