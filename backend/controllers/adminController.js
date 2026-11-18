const { db } = require('../db/database');

async function overview(req, res) {
  const totals = {
    youth: (await db.prepare("SELECT COUNT(*) AS total FROM profiles WHERE role = 'youth'").get()).total,
    staff: (await db.prepare("SELECT COUNT(*) AS total FROM profiles WHERE role = 'staff'").get()).total,
    admins: (await db.prepare("SELECT COUNT(*) AS total FROM profiles WHERE role = 'admin'").get()).total,
    published_opportunities: (await db.prepare("SELECT COUNT(*) AS total FROM opportunities WHERE publication_status = 'published'").get()).total,
    pending_opportunities: (await db.prepare("SELECT COUNT(*) AS total FROM opportunities WHERE verification_status = 'pending_verification'").get()).total,
    applications: (await db.prepare('SELECT COUNT(*) AS total FROM applications').get()).total,
    requests: (await db.prepare('SELECT COUNT(*) AS total FROM requests').get()).total
  };
  const recent_users = await db.prepare(`
    SELECT id, full_name, email, province, role, created_at
    FROM profiles ORDER BY created_at DESC LIMIT 6
  `).all();
  const recent_requests = await db.prepare(`
    SELECT requests.id, requests.title, requests.description, requests.category,
      requests.status, requests.created_at, requests.assigned_to,
      profiles.full_name, profiles.email, assignee.full_name AS assignee_name,
      (SELECT MAX(request_history.created_at) FROM request_history
        WHERE request_history.request_id = requests.id
          AND request_history.action = 'assignment_changed'
          AND request_history.new_value = requests.assigned_to) AS assigned_at
    FROM requests JOIN profiles ON profiles.id = requests.user_id
    LEFT JOIN profiles AS assignee ON assignee.id = requests.assigned_to
    ORDER BY requests.created_at DESC LIMIT 8
  `).all();
  const recent_activity = await db.prepare(`
    SELECT kind, title, status, created_at FROM (
      SELECT 'application' AS kind, opportunities.title AS title, applications.status AS status, applications.created_at AS created_at
      FROM applications JOIN opportunities ON opportunities.id = applications.opportunity_id
      UNION ALL
      SELECT 'request' AS kind, requests.title AS title, requests.status AS status, requests.created_at AS created_at
      FROM requests
    ) AS recent_activity ORDER BY created_at DESC LIMIT 8
  `).all();

  return res.json({ success: true, data: { totals, recent_users, recent_requests, recent_activity } });
}

module.exports = { overview };
