const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { query } = require('../../config/postgres');
const RefreshToken = require('../../models/RefreshToken');
const Student = require('../../models/Student');
const Trainer = require('../../models/Trainer');
const userService = require('../user/user.service');
const { generateAccessToken, generateRefreshToken } = require('../../utils/jwt');
const { sendOtp } = require('../../utils/email');
const {
  BadRequestException,
  DuplicateResourceException,
  BadCredentialsException,
  UnauthorizedActionException,
} = require('../../common/errors');
const env = require('../../config/env');
const domainService = require('../admin/domain.service');

const BCRYPT_ROUNDS = 12;
const OTP_EXPIRY_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;
let otpTableEnsured = false;

async function ensureOtpTableOnce() {
  if (otpTableEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS password_reset_otps (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL,
      otp_hash VARCHAR(255) NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      attempts SMALLINT NOT NULL DEFAULT 0,
      used BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_password_reset_otps_email ON password_reset_otps(LOWER(email));
  `);
  otpTableEnsured = true;
}

function hashOtp(email, code) {
  return crypto
    .createHash('sha256')
    .update(`${String(email || '').toLowerCase().trim()}:${String(code || '').trim()}`)
    .digest('hex');
}

function hashesMatch(expectedHex, actualHex) {
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(actualHex, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function findUserByExactEmail(email) {
  const normalized = (email || '').toLowerCase().trim();
  if (!normalized) return null;

  try {
    const res = await query(
      `SELECT id, name, username, email, password_hash, role, enabled
       FROM users
       WHERE LOWER(email) = $1
       LIMIT 1`,
      [normalized]
    );
    if (res.rows.length > 0) return res.rows[0];
  } catch (err) {
    console.error('Error querying user by exact email:', err.message);
  }

  if (mongoose.connection && mongoose.connection.readyState === 1) {
    const student = await Student.findOne({ email: normalized }).catch(() => null);
    if (student) return student;
    const trainer = await Trainer.findOne({ email: normalized }).catch(() => null);
    if (trainer) return trainer;
  }

  return null;
}

/**
 * Register a new user in Neon PostgreSQL.
 * Passwords are encrypted with bcrypt (12 rounds).
 */
async function register(request) {
  const email = (request.email || '').toLowerCase().trim();
  if (!email) {
    throw new BadRequestException('Email is required.');
  }

  const emailDomain = email.includes('@') ? email.split('@')[1].toLowerCase().trim() : '';
  if (!emailDomain) {
    throw new BadRequestException('A valid email address is required.');
  }

  const isAllowed = await domainService.isDomainAllowed(emailDomain);
  if (!isAllowed) {
    throw new BadRequestException(`Registration with @${emailDomain} email is not accepted. Only approved domains are allowed.`);
  }

  if (await userService.existsByEmail(email)) {
    throw new DuplicateResourceException('An account with this email already exists.');
  }

  const name = (request.name || '').trim();
  if (!name) {
    throw new BadRequestException('Name is required.');
  }

  if (!request.password || request.password.length < 8) {
    throw new BadRequestException('Password must be at least 8 characters long.');
  }

  const passwordHash = await bcrypt.hash(request.password, BCRYPT_ROUNDS);
  const role = (() => {
    if (request.role === 'TRAINER') return 'TRAINER';
    if (request.role === 'ADMIN') {
      if (!request.adminSecretCode || request.adminSecretCode !== env.adminSecretCode) {
        throw new BadRequestException('Invalid admin secret code. Admin account creation is restricted.');
      }
      return 'ADMIN';
    }
    return 'STUDENT';
  })();
  const username = request.username ? request.username.trim().toLowerCase() : email.split('@')[0].toLowerCase();
  const college = request.college ? request.college.trim() : null;
  const collegeId = request.collegeId ? request.collegeId.trim() : null;
  const branch = request.branch ? request.branch.trim() : null;
  const year = request.year ? parseInt(request.year, 10) : null;
  const teachingDomain = request.teachingDomain ? request.teachingDomain.trim() : null;

  const insertResult = await query(
    `INSERT INTO users (name, username, email, password_hash, role, college, college_id, branch, year, teaching_domain, email_verified, enabled, approved, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, TRUE, TRUE, NOW(), NOW())
     RETURNING id, name, username, email, role, college, college_id, branch, year, teaching_domain, avatar_url, email_verified, enabled, approved, created_at, updated_at`,
    [name, username, email, passwordHash, role, college, collegeId, branch, year, teachingDomain]
  );

  return insertResult.rows[0];
}

/**
 * Login user via email or username against PostgreSQL.
 * Verifies bcrypt password hash and issues authenticated JWT tokens.
 */
async function login(request) {
  const identifier = (request.email || '').toLowerCase().trim();
  const password = request.password;

  if (!identifier || !password) {
    throw new BadCredentialsException('Invalid email or password.');
  }

  // 1. Query user from PostgreSQL
  let user = null;
  try {
    const res = await query(
      `SELECT * FROM users
       WHERE LOWER(email) = $1 OR LOWER(username) = $1 OR LOWER(name) = $1
       LIMIT 1`,
      [identifier]
    );
    if (res.rows.length > 0) {
      user = res.rows[0];
    }
  } catch (err) {
    console.error('Error querying user during login:', err.message);
  }

  // Fallback to legacy Mongo user if not in PostgreSQL
  if (!user) {
    user = await userService.getByEmail(identifier).catch(() => null);
  }

  if (!user) {
    // Timing-consistent failure to avoid user enumeration
    await bcrypt.compare(password, '$2a$12$e8YjG5iE1d70Z/nK8Csu6u39M8Nsm9Q/9QyO78nJ1a8uE2m3/d2ea');
    throw new BadCredentialsException('Invalid email or password.');
  }

  // 2. Verify password hash
  const storedHash = user.password_hash || user.passwordHash;
  let passwordMatches = false;

  if (storedHash) {
    passwordMatches = await bcrypt.compare(password, storedHash);
    // Legacy plaintext check (if any old dev accounts exist)
    if (!passwordMatches && storedHash === password) {
      passwordMatches = true;
      // Upgrade plaintext password to bcrypt in PostgreSQL
      if (user.id) {
        const upgradedHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
        await query('UPDATE users SET password_hash = $1 WHERE id = $2', [upgradedHash, user.id]).catch(() => {});
      }
    }
  }

  if (!passwordMatches) {
    throw new BadCredentialsException('Invalid email or password.');
  }

  // 3. Verify account enabled status
  if (user.enabled === false) {
    throw new UnauthorizedActionException('Your account has been disabled. Please contact support.');
  }

  return issueTokenPair(user);
}

/**
 * Exchange a valid refresh token for a new access & refresh token pair.
 */
async function refresh(request) {
  const token = request.refreshToken;
  if (!token) {
    throw new BadRequestException('Refresh token is required.');
  }

  // Check PostgreSQL refresh_tokens
  let stored = null;
  try {
    const res = await query(
      `SELECT * FROM refresh_tokens
       WHERE token = $1 AND revoked = FALSE AND expires_at > NOW()
       LIMIT 1`,
      [token]
    );
    if (res.rows.length > 0) {
      stored = res.rows[0];
    }
  } catch (err) {
    console.error('Error checking refresh token in PostgreSQL:', err.message);
  }

  // Fallback to Mongo RefreshToken collection if connected
  if (!stored && mongoose.connection && mongoose.connection.readyState === 1) {
    const mongoStored = await RefreshToken.findOne({ token }).catch(() => null);
    if (!mongoStored || mongoStored.revoked || mongoStored.isExpired()) {
      throw new BadRequestException('Refresh token expired or revoked. Please sign in again.');
    }
    const user = await userService.getById(mongoStored.userId);
    mongoStored.revoked = true;
    await mongoStored.save();
    return issueTokenPair(user);
  }

  if (!stored) {
    throw new BadRequestException('Refresh token expired or invalid. Please sign in again.');
  }

  // Rotate token in PostgreSQL
  await query('UPDATE refresh_tokens SET revoked = TRUE WHERE id = $1', [stored.id]);
  const user = await userService.getById(stored.user_id);
  return issueTokenPair(user);
}

/**
 * Logout: Revoke all active refresh tokens for the given user ID.
 */
async function logout(userId) {
  if (!userId) return;

  try {
    await query('UPDATE refresh_tokens SET revoked = TRUE WHERE user_id::text = $1', [String(userId)]);
  } catch (err) {
    // If not a valid UUID, ignore PG error
  }

  if (mongoose.connection && mongoose.connection.readyState === 1) {
    await RefreshToken.deleteMany({ userId }).catch(() => {});
  }
}

async function verifyOtp() {
  return { message: 'Email verification is complete.' };
}

async function forgotPassword(request) {
  const email = (request.email || '').toLowerCase().trim();
  if (!email) {
    throw new BadRequestException('Please enter a valid email address.');
  }

  await ensureOtpTableOnce();
  const user = await findUserByExactEmail(email);

  if (!user) {
    if (env.nodeEnv !== 'production') {
      throw new BadRequestException('No account found with that email address.');
    }
    return { message: 'If an account with that email exists, a 6-digit OTP has been sent.' };
  }

  if (user.enabled === false) {
    throw new UnauthorizedActionException('Your account has been disabled. Please contact support.');
  }

  const userId = String(user.id || user._id);
  const otp = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashOtp(email, otp);

  // Invalidate any previous unused OTPs for this email before issuing a fresh one.
  await query(
    `UPDATE password_reset_otps
     SET used = TRUE
     WHERE LOWER(email) = $1 AND used = FALSE`,
    [email]
  );

  await query(
    `INSERT INTO password_reset_otps (user_id, email, otp_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + ($4 || ' minutes')::interval)`,
    [userId, email, otpHash, String(OTP_EXPIRY_MINUTES)]
  );

  const emailResult = await sendOtp({
    to: user.email,
    name: user.name,
    otp,
    expiryMinutes: OTP_EXPIRY_MINUTES,
  });

  if (emailResult.sent) {
    return {
      message: 'A 6-digit OTP has been sent to your email.',
      emailSent: true,
    };
  }

  if (env.nodeEnv !== 'production') {
    return {
      message: '6-digit OTP generated. Check backend console or use the local dev OTP shown below.',
      emailSent: false,
      devOtp: otp,
    };
  }

  return {
    message: 'A 6-digit OTP has been sent to your email.',
    emailSent: true,
  };
}

async function verifyResetOtpRecord(request, { consume = false } = {}) {
  const email = (request.email || '').toLowerCase().trim();
  const code = String(request.code || '').trim();

  if (!email || !/^\d{6}$/.test(code)) {
    throw new BadRequestException('Please enter your email and a valid 6-digit OTP.');
  }

  await ensureOtpTableOnce();

  const res = await query(
    `SELECT id, user_id, otp_hash, expires_at, attempts
     FROM password_reset_otps
     WHERE LOWER(email) = $1 AND used = FALSE
     ORDER BY created_at DESC
     LIMIT 1`,
    [email]
  );

  if (res.rows.length === 0) {
    throw new BadRequestException('No active OTP found for this email. Please request a new OTP.');
  }

  const record = res.rows[0];

  if (new Date(record.expires_at).getTime() <= Date.now()) {
    await query('UPDATE password_reset_otps SET used = TRUE WHERE id = $1', [record.id]);
    throw new BadRequestException('OTP has expired. Please request a new OTP.');
  }

  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    await query('UPDATE password_reset_otps SET used = TRUE WHERE id = $1', [record.id]);
    throw new BadRequestException('Too many incorrect OTP attempts. Please request a new OTP.');
  }

  const actualHash = hashOtp(email, code);
  if (!hashesMatch(record.otp_hash, actualHash)) {
    const nextAttempts = record.attempts + 1;
    await query(
      'UPDATE password_reset_otps SET attempts = $1, used = $2 WHERE id = $3',
      [nextAttempts, nextAttempts >= MAX_OTP_ATTEMPTS, record.id]
    );
    const remaining = MAX_OTP_ATTEMPTS - nextAttempts;
    if (remaining <= 0) {
      throw new BadRequestException('Too many incorrect OTP attempts. Please request a new OTP.');
    }
    throw new BadRequestException(`Invalid OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`);
  }

  if (consume) {
    await query('UPDATE password_reset_otps SET used = TRUE WHERE id = $1', [record.id]);
  }

  return { valid: true, userId: record.user_id };
}

async function verifyResetOtp(request) {
  await verifyResetOtpRecord(request, { consume: false });
  return { verified: true };
}

async function resetPassword(request) {
  const email = (request.email || '').toLowerCase().trim();
  if (!request.newPassword || request.newPassword.length < 8) {
    throw new BadRequestException('New password must be at least 8 characters long.');
  }

  await verifyResetOtpRecord(request, { consume: true });

  const user = await findUserByExactEmail(email);
  if (!user) {
    throw new BadRequestException('Account not found.');
  }

  const passwordHash = await bcrypt.hash(request.newPassword, BCRYPT_ROUNDS);

  if (user.id) {
    await query(
      'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id::text = $2',
      [passwordHash, String(user.id)]
    );
    await query(
      'UPDATE refresh_tokens SET revoked = TRUE WHERE user_id::text = $1',
      [String(user.id)]
    ).catch(() => {});
  }

  if (user.save) {
    user.passwordHash = passwordHash;
    await user.save();
  }
}

// ---- Helper: issue JWT access & refresh token pair ----

async function issueTokenPair(user) {
  const userId = String(user.id || user._id);
  const userPayload = {
    id: userId,
    name: user.name,
    email: user.email,
    role: user.role,
  };

  const accessToken = generateAccessToken(userPayload);
  const refreshTokenValue = generateRefreshToken(userPayload);

  // Store refresh token in PostgreSQL
  try {
    const expiresAt = new Date(Date.now() + env.jwt.refreshTokenExpiryMs);
    await query(
      `INSERT INTO refresh_tokens (token, user_id, expires_at)
       VALUES ($1, $2::uuid, $3)`,
      [refreshTokenValue, userId, expiresAt]
    );
  } catch (_pgErr) {
    // Fallback to Mongo RefreshToken model if userId is non-UUID
    try {
      await RefreshToken.create({
        token: refreshTokenValue,
        userId,
        expiresAt: new Date(Date.now() + env.jwt.refreshTokenExpiryMs),
      });
    } catch (_mongoErr) {}
  }

  return {
    accessToken,
    refreshToken: refreshTokenValue,
    user: userService.toResponse(user),
  };
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  verifyOtp,
  forgotPassword,
  verifyResetOtp,
  resetPassword,
};
