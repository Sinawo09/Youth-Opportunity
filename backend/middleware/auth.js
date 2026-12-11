const { db, hashToken } = require('../db/database');

function isSupportTeamEmail(email) {
  return typeof email === 'string' && /@teammember\.co\.za$/i.test(email);
}

function bearerToken(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '');
  return match ? match[1].trim() : null;
}

async function attachUser(req, token) {
  const row = await db.prepare(`
    SELECT profiles.*, sessions.id AS session_id
    FROM sessions JOIN profiles ON profiles.id = sessions.user_id
    WHERE sessions.access_token_hash = ? AND sessions.access_expires_at > ?
  `).get(hashToken(token), Date.now());
  if (!row || (row.role === 'staff' && !isSupportTeamEmail(row.email))) return false;
  if (row.role === 'youth' && !row.email_verified) return false;
  req.user = row;
  req.sessionId = row.session_id;
  return true;
}

async function authenticate(req, res, next) {
  const token = bearerToken(req);
  if (!token) {
    return res.status(401).json({ success: false, error: { code: 'AUTH_REQUIRED', message: 'A bearer access token is required.' } });
  }
  try {
    if (!await attachUser(req, token)) {
      return res.status(401).json({ success: false, error: { code: 'INVALID_TOKEN', message: 'The access token is invalid or expired.' } });
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

async function optionalAuthenticate(req, res, next) {
  const token = bearerToken(req);
  if (!token) return next();
  try {
    if (!await attachUser(req, token)) {
      return res.status(401).json({ success: false, error: { code: 'INVALID_TOKEN', message: 'The access token is invalid or expired.' } });
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

function authorize(...roles) {
  return function roleCheck(req, res, next) {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Your account does not have permission to perform this action.' } });
    }
    return next();
  };
}

module.exports = { authenticate, authorize, isSupportTeamEmail, optionalAuthenticate };
