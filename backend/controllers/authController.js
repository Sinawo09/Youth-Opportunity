const { randomBytes, scrypt: scryptCallback, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const { db, hashToken, newId, now, transaction } = require('../db/database');
const { isSupportTeamEmail } = require('../middleware/auth');
const emailService = require('../services/emailService');

const scrypt = promisify(scryptCallback);
const ACCESS_TOKEN_TTL = 15 * 60 * 1000;
const REFRESH_TOKEN_TTL = 30 * 24 * 60 * 60 * 1000;
const VERIFICATION_TOKEN_TTL = 60 * 60 * 1000;

function safeUser(user) {
  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    province: user.province,
    role: user.role,
    email_verified: Boolean(user.email_verified),
    email_verification_required: user.role === 'youth' && !user.email_verified,
    created_at: user.created_at
  };
}

function sessionTokens(accessToken, refreshToken) {
  return { access_token: accessToken, refresh_token: refreshToken, expires_in: ACCESS_TOKEN_TTL / 1000, token_type: 'bearer' };
}

async function issueSession(userId) {
  const accessToken = randomBytes(32).toString('base64url');
  const refreshToken = randomBytes(32).toString('base64url');
  await db.prepare(`
    INSERT INTO sessions (id, user_id, access_token_hash, refresh_token_hash, access_expires_at, refresh_expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(newId(), userId, hashToken(accessToken), hashToken(refreshToken), Date.now() + ACCESS_TOKEN_TTL, Date.now() + REFRESH_TOKEN_TTL, now());
  return sessionTokens(accessToken, refreshToken);
}

async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const hash = await scrypt(password, salt, 64);
  return { salt, hash: hash.toString('hex') };
}

async function passwordMatches(password, salt, expectedHash) {
  const actual = await scrypt(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function unauthorized(res) {
  return res.status(401).json({
    success: false,
    error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' }
  });
}

function verificationUrl(token) {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5500';
  const url = new URL('account.html', frontendUrl.endsWith('/') ? frontendUrl : `${frontendUrl}/`);
  url.searchParams.set('verify', token);
  return url.toString();
}

async function createVerificationToken(userId) {
  const token = randomBytes(32).toString('base64url');
  const timestamp = now();
  const expiresAt = Date.now() + VERIFICATION_TOKEN_TTL;
  await transaction(async () => {
    const existing = await db.prepare(
      'SELECT id FROM email_verification_tokens WHERE user_id = ?'
    ).get(userId);
    if (existing) {
      await db.prepare(`
        UPDATE email_verification_tokens
        SET token_hash = ?, expires_at = ?, created_at = ?
        WHERE user_id = ?
      `).run(hashToken(token), expiresAt, timestamp, userId);
    } else {
      await db.prepare(`
        INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(newId(), userId, hashToken(token), expiresAt, timestamp);
    }
  });
  return token;
}

async function sendVerification(user) {
  const token = await createVerificationToken(user.id);
  await emailService.sendVerificationEmail({
    email: user.email,
    fullName: user.full_name,
    verificationUrl: verificationUrl(token)
  });
}

function emailDeliveryFailed(res) {
  return res.status(503).json({
    success: false,
    error: {
      code: 'EMAIL_DELIVERY_FAILED',
      message: 'Your account was created, but the verification email could not be sent. Check the email service configuration and request another verification email.'
    }
  });
}

async function register(req, res) {
  const password = await hashPassword(req.body.password);
  const user = {
    id: newId(),
    full_name: req.body.full_name.trim(),
    email: req.body.email.trim().toLowerCase(),
    password_salt: password.salt,
    password_hash: password.hash,
    province: req.body.province.trim(),
    role: 'youth',
    email_verified: 0,
    created_at: now()
  };

  try {
    await transaction(async () => {
      await db.prepare(`
        INSERT INTO profiles (id, full_name, email, password_salt, password_hash, province, role, email_verified, created_at)
        VALUES (@id, @full_name, @email, @password_salt, @password_hash, @province, @role, @email_verified, @created_at)
      `).run(user);
    });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        error: { code: 'EMAIL_ALREADY_REGISTERED', message: 'An account with this email already exists. Sign in instead.' }
      });
    }
    throw error;
  }

  try {
    await sendVerification(user);
  } catch (error) {
    console.error(`Could not send verification email to ${user.email}: ${error.message}`);
    return emailDeliveryFailed(res);
  }

  return res.status(201).json({
    success: true,
    data: {
      email: user.email,
      user: safeUser(user),
      email_verification_required: true,
      message: 'Account created. Check your email for a verification link before signing in.'
    }
  });
}

async function login(req, res) {
  const user = await db.prepare('SELECT * FROM profiles WHERE LOWER(email) = LOWER(?)').get(req.body.email.trim());
  if (!user || !await passwordMatches(req.body.password, user.password_salt, user.password_hash)) return unauthorized(res);
  if (user.role === 'staff' && !isSupportTeamEmail(user.email)) return unauthorized(res);
  if (user.role === 'youth' && !user.email_verified) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'EMAIL_VERIFICATION_REQUIRED',
        message: 'Verify your email address before signing in.'
      }
    });
  }
  return res.json({ success: true, data: { user: safeUser(user), session: await issueSession(user.id) } });
}

async function verifyEmail(req, res) {
  const record = await db.prepare(`
    SELECT email_verification_tokens.user_id, profiles.email_verified
    FROM email_verification_tokens
    JOIN profiles ON profiles.id = email_verification_tokens.user_id
    WHERE email_verification_tokens.token_hash = ? AND email_verification_tokens.expires_at > ?
  `).get(hashToken(req.body.token), Date.now());
  if (!record) {
    await db.prepare('DELETE FROM email_verification_tokens WHERE expires_at <= ?').run(Date.now());
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_VERIFICATION_TOKEN', message: 'This verification link is invalid or expired. Request a new verification email.' }
    });
  }
  await transaction(async () => {
    await db.prepare('UPDATE profiles SET email_verified = 1 WHERE id = ?').run(record.user_id);
    await db.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(record.user_id);
  });
  return res.json({ success: true, data: { message: 'Email verified. You can now sign in.' } });
}

async function resendVerification(req, res) {
  const email = req.body.email.trim().toLowerCase();
  const user = await db.prepare('SELECT id, email, full_name, role, email_verified FROM profiles WHERE LOWER(email) = LOWER(?)').get(email);
  if (!user || user.role !== 'youth' || user.email_verified) {
    return res.json({ success: true, data: { message: 'If that account needs verification, a verification email has been sent.' } });
  }
  try {
    await sendVerification(user);
  } catch (error) {
    console.error(`Could not resend verification email for ${user.email}: ${error.message}`);
    return emailDeliveryFailed(res);
  }
  return res.json({ success: true, data: { message: 'If that account needs verification, a verification email has been sent.' } });
}

async function refresh(req, res) {
  const row = await db.prepare(`
    SELECT sessions.id AS session_id, profiles.*
    FROM sessions JOIN profiles ON profiles.id = sessions.user_id
    WHERE sessions.refresh_token_hash = ? AND sessions.refresh_expires_at > ?
  `).get(hashToken(req.body.refresh_token), Date.now());
  if (!row || (row.role === 'staff' && !isSupportTeamEmail(row.email))) return unauthorized(res);
  if (row.role === 'youth' && !row.email_verified) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'EMAIL_VERIFICATION_REQUIRED',
        message: 'Verify your email address before continuing.'
      }
    });
  }

  const accessToken = randomBytes(32).toString('base64url');
  const refreshToken = randomBytes(32).toString('base64url');
  await db.prepare(`
    UPDATE sessions
    SET access_token_hash = ?, refresh_token_hash = ?, access_expires_at = ?, refresh_expires_at = ?
    WHERE id = ?
  `).run(hashToken(accessToken), hashToken(refreshToken), Date.now() + ACCESS_TOKEN_TTL, Date.now() + REFRESH_TOKEN_TTL, row.session_id);
  return res.json({ success: true, data: { user: safeUser(row), session: sessionTokens(accessToken, refreshToken) } });
}

async function logout(req, res) {
  await db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionId);
  return res.json({ success: true, data: { message: 'Session ended.' } });
}

function currentUser(req, res) {
  return res.json({ success: true, data: { user: safeUser(req.user) } });
}

async function updateProfile(req, res) {
  const updates = {};
  if (req.body.full_name !== undefined) updates.full_name = req.body.full_name.trim();
  if (req.body.province !== undefined) updates.province = req.body.province.trim();
  const assignments = Object.keys(updates).map((field) => `${field} = @${field}`).join(', ');
  if (assignments) await db.prepare(`UPDATE profiles SET ${assignments} WHERE id = @id`).run({ ...updates, id: req.user.id });
  const user = await db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.user.id);
  return res.json({ success: true, data: { user: safeUser(user) } });
}

module.exports = { currentUser, login, logout, refresh, register, resendVerification, updateProfile, verifyEmail };
