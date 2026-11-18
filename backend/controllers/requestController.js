const { db, newId, now, transaction } = require('../db/database');

const staffRoles = ['admin', 'staff'];

function isStaff(user) {
  return staffRoles.includes(user.role);
}

function canManageRequest(user, request) {
  return user.role === 'admin' || (user.role === 'staff' && request.assigned_to === user.id);
}

function addHistory(requestId, actorId, action, field = null, oldValue = null, newValue = null) {
  return db.prepare(`
    INSERT INTO request_history (id, request_id, actor_id, action, field, old_value, new_value, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(newId(), requestId, actorId, action, field, oldValue, newValue, now());
}

async function withPublicUpdates(requests) {
  const updates = db.prepare(`
    SELECT request_updates.id, request_updates.request_id, request_updates.content, request_updates.created_at,
      profiles.full_name AS author, profiles.role AS author_role
    FROM request_updates LEFT JOIN profiles ON profiles.id = request_updates.actor_id
    WHERE request_updates.request_id = ? AND request_updates.visibility = 'public'
    ORDER BY request_updates.created_at ASC
  `);
  return Promise.all(requests.map(async (request) => ({
    ...request,
    public_updates: await updates.all(request.id)
  })));
}

async function withStaffUpdates(requests) {
  const updates = db.prepare(`
    SELECT request_updates.id, request_updates.visibility, request_updates.content, request_updates.created_at,
      profiles.full_name AS author, profiles.role AS author_role
    FROM request_updates LEFT JOIN profiles ON profiles.id = request_updates.actor_id
    WHERE request_updates.request_id = ?
    ORDER BY request_updates.created_at ASC
  `);
  return Promise.all(requests.map(async (request) => ({
    ...request,
    updates: await updates.all(request.id)
  })));
}

function buildRequestFilters(req) {
  const filters = [];
  const values = {};
  const search = req.query.search?.trim();
  if (search) {
    filters.push('(requests.title LIKE @search ESCAPE \'!\' OR requests.description LIKE @search ESCAPE \'!\' OR requests.category LIKE @search ESCAPE \'!\' OR profiles.full_name LIKE @search ESCAPE \'!\' OR profiles.email LIKE @search ESCAPE \'!\')');
    values.search = `%${search.replace(/[!%_]/g, '!$&')}%`;
  }
  if (req.query.status) {
    filters.push('requests.status = @status');
    values.status = req.query.status;
  }
  if (req.query.priority) {
    filters.push('requests.priority = @priority');
    values.priority = req.query.priority;
  }
  if (req.user.role === 'staff') {
    filters.push('requests.assigned_to = @userId');
    values.userId = req.user.id;
  } else if (req.user.role === 'admin') {
    if (req.query.assigned === 'mine') {
      filters.push('requests.assigned_to = @userId');
      values.userId = req.user.id;
    } else if (req.query.assigned === 'unassigned') {
      filters.push('requests.assigned_to IS NULL');
    }
  } else {
    filters.push('requests.user_id = @userId');
    values.userId = req.user.id;
  }
  return { filters, values };
}

function requestSelect(filters) {
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  return `
    SELECT requests.*, profiles.full_name AS requester_name, profiles.email AS requester_email,
      assignee.full_name AS assignee_name,
      (SELECT MAX(request_history.created_at) FROM request_history
        WHERE request_history.request_id = requests.id
          AND request_history.action = 'assignment_changed'
          AND request_history.new_value = requests.assigned_to) AS assigned_at
    FROM requests
    JOIN profiles ON profiles.id = requests.user_id
    LEFT JOIN profiles AS assignee ON assignee.id = requests.assigned_to
    ${where}
    ORDER BY
      CASE requests.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
      requests.created_at DESC
  `;
}

async function listRequests(req, res) {
  const { filters, values } = buildRequestFilters(req);
  const requests = await db.prepare(requestSelect(filters)).all(values);
  return res.json({
    success: true,
    data: { requests: isStaff(req.user) ? await withStaffUpdates(requests) : await withPublicUpdates(requests), total: requests.length }
  });
}

async function listMyRequests(req, res) {
  const requests = await db.prepare(requestSelect(['requests.user_id = @userId'])).all({ userId: req.user.id });
  return res.json({ success: true, data: { requests: await withPublicUpdates(requests), total: requests.length } });
}

async function listStaff(req, res) {
  const staff = await db.prepare(`
    SELECT id, full_name, email FROM profiles WHERE role = 'staff' ORDER BY full_name
  `).all();
  return res.json({ success: true, data: { staff } });
}

async function createRequest(req, res) {
  const timestamp = now();
  const request = {
    id: newId(), user_id: req.user.id, title: req.body.title,
    description: req.body.description, category: req.body.category,
    status: 'pending', priority: 'normal', assigned_to: null, resolution: '',
    created_at: timestamp, updated_at: timestamp
  };
  await transaction(async () => {
    await db.prepare(`
      INSERT INTO requests (id, user_id, title, description, category, status, resolution, created_at, updated_at)
      VALUES (@id, @user_id, @title, @description, @category, @status, @resolution, @created_at, @updated_at)
    `).run(request);
    await addHistory(request.id, req.user.id, 'created');
  });
  return res.status(201).json({ success: true, data: { request } });
}

async function updateRequest(req, res) {
  const current = await db.prepare('SELECT * FROM requests WHERE id = ? AND user_id = ? AND status = \'pending\'')
    .get(req.params.id, req.user.id);
  if (!current) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Request was not found or is no longer editable.' } });
  }
  const updates = {};
  for (const field of ['title', 'description', 'category']) {
    if (req.body[field] !== undefined && req.body[field] !== current[field]) updates[field] = req.body[field];
  }
  if (!Object.keys(updates).length) {
    return res.json({ success: true, data: { request: current } });
  }
  updates.updated_at = now();
  const assignments = Object.keys(updates).map((field) => `${field} = @${field}`).join(', ');
  await transaction(async () => {
    await db.prepare(`UPDATE requests SET ${assignments} WHERE id = @id`).run({ ...updates, id: req.params.id });
    for (const [field, value] of Object.entries(updates)) {
      if (field !== 'updated_at') await addHistory(current.id, req.user.id, 'updated', field, current[field], value);
    }
  });
  const request = await db.prepare('SELECT * FROM requests WHERE id = ?').get(req.params.id);
  return res.json({ success: true, data: { request } });
}

async function deleteRequest(req, res) {
  const result = await db.prepare('DELETE FROM requests WHERE id = ? AND (user_id = ? OR ? = \'admin\')')
    .run(req.params.id, req.user.id, req.user.role);
  if (!result.changes) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Request was not found.' } });
  }
  return res.json({ success: true, data: { message: 'Request deleted.' } });
}

async function updateRequestField(req, res, field, action) {
  const current = await db.prepare('SELECT * FROM requests WHERE id = ?').get(req.params.id);
  if (!current || !canManageRequest(req.user, current)) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Request was not found.' } });
  }
  const value = req.body[field];
  if (value !== current[field]) {
    await transaction(async () => {
      await db.prepare(`UPDATE requests SET ${field} = ?, updated_at = ? WHERE id = ?`).run(value, now(), current.id);
      await addHistory(current.id, req.user.id, action, field, current[field], value);
    });
  }
  const request = await db.prepare('SELECT * FROM requests WHERE id = ?').get(current.id);
  return res.json({ success: true, data: { request } });
}

async function assignRequest(req, res) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Only administrators can assign requests.' } });
  }
  const assignedTo = req.body.assigned_to;
  if (assignedTo) {
    const staffMember = await db.prepare('SELECT id FROM profiles WHERE id = ? AND role = \'staff\'').get(assignedTo);
    if (!staffMember) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_ASSIGNEE', message: 'Requests can only be assigned to an active support team member.' } });
    }
  }
  return updateRequestField({ ...req, body: { assigned_to: assignedTo } }, res, 'assigned_to', 'assignment_changed');
}

async function updatePriority(req, res) {
  return updateRequestField(req, res, 'priority', 'priority_changed');
}

async function reviewRequest(req, res) {
  return updateRequestField(req, res, 'status', 'status_changed');
}

async function updateResolution(req, res) {
  return updateRequestField(req, res, 'resolution', 'resolution_recorded');
}

async function addUpdate(req, res) {
  const request = await db.prepare('SELECT id, user_id, assigned_to, status FROM requests WHERE id = ?').get(req.params.id);
  const isCandidateOwner = req.user.role === 'youth' && request?.user_id === req.user.id;
  if (!request || (!isCandidateOwner && !canManageRequest(req.user, request))) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Request was not found.' } });
  }
  if (isCandidateOwner && ['approved', 'rejected', 'resolved'].includes(request.status)) {
    return res.status(409).json({ success: false, error: { code: 'REQUEST_CLOSED', message: 'This request is closed and can no longer receive replies.' } });
  }
  const visibility = isCandidateOwner ? 'public' : req.body.visibility;
  const update = {
    id: newId(),
    request_id: request.id,
    actor_id: req.user.id,
    visibility,
    content: req.body.content,
    created_at: now()
  };
  await transaction(async () => {
    await db.prepare(`
      INSERT INTO request_updates (id, request_id, actor_id, visibility, content, created_at)
      VALUES (@id, @request_id, @actor_id, @visibility, @content, @created_at)
    `).run(update);
    await addHistory(request.id, req.user.id, 'update_added', update.visibility, null, update.content);
  });
  return res.status(201).json({ success: true, data: { update } });
}

async function listHistory(req, res) {
  const request = await db.prepare('SELECT id, assigned_to FROM requests WHERE id = ?').get(req.params.id);
  if (!request || !canManageRequest(req.user, request)) {
    return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Request was not found.' } });
  }
  const history = await db.prepare(`
    SELECT request_history.id, request_history.action, request_history.field,
      CASE WHEN request_history.field = 'assigned_to'
        THEN COALESCE(old_assignee.full_name, 'Unassigned') ELSE request_history.old_value END AS old_value,
      CASE WHEN request_history.field = 'assigned_to'
        THEN COALESCE(new_assignee.full_name, 'Unassigned') ELSE request_history.new_value END AS new_value,
      request_history.created_at,
      profiles.full_name AS actor_name, profiles.email AS actor_email
    FROM request_history LEFT JOIN profiles ON profiles.id = request_history.actor_id
    LEFT JOIN profiles AS old_assignee ON old_assignee.id = request_history.old_value
    LEFT JOIN profiles AS new_assignee ON new_assignee.id = request_history.new_value
    WHERE request_history.request_id = ?
    ORDER BY request_history.created_at DESC, request_history.id DESC
  `).all(request.id);
  return res.json({ success: true, data: { history } });
}

async function listNotifications(req, res) {
  if (!isStaff(req.user)) {
    return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Support team access is required.' } });
  }
  const notifications = await db.prepare(`
    SELECT request_history.id, request_history.request_id, requests.title,
      request_history.action, request_history.field, request_history.created_at,
      profiles.full_name AS actor_name
    FROM request_history
    JOIN requests ON requests.id = request_history.request_id
    LEFT JOIN profiles ON profiles.id = request_history.actor_id
    WHERE requests.assigned_to = @userId
      AND (
        (request_history.action = 'assignment_changed' AND request_history.new_value = @userId)
        OR (request_history.action IN ('update_added', 'priority_changed', 'status_changed', 'resolution_recorded', 'updated')
          AND (request_history.actor_id IS NULL OR request_history.actor_id != @userId))
      )
    ORDER BY request_history.created_at DESC, request_history.id DESC
    LIMIT 20
  `).all({ userId: req.user.id });
  return res.json({ success: true, data: { notifications, total: notifications.length } });
}

module.exports = {
  addUpdate,
  assignRequest,
  createRequest,
  deleteRequest,
  listHistory,
  listMyRequests,
  listNotifications,
  listRequests,
  listStaff,
  reviewRequest,
  updatePriority,
  updateRequest,
  updateResolution
};
