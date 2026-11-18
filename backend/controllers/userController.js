const { db } = require('../db/database');

function publicUser(user) {
  return {
    id: user.id,
    full_name: user.full_name,
    email: user.email,
    province: user.province,
    role: user.role,
    created_at: user.created_at
  };
}

async function listUsers(req, res) {
  const users = await db.prepare('SELECT id, full_name, email, province, role, created_at FROM profiles ORDER BY created_at DESC').all();
  return res.json({ success: true, data: { users } });
}

function forbidRoleChange(req, res) {
  return res.status(403).json({
    success: false,
    error: { code: 'ROLE_CHANGES_FORBIDDEN', message: 'Account roles can only be assigned by a trusted system operator.' }
  });
}

module.exports = { forbidRoleChange, listUsers, publicUser };
