process.env.NODE_ENV = 'test';
process.env.SQLITE_DB_PATH = ':memory:';
process.env.FRONTEND_ORIGIN = 'http://localhost:5500,http://127.0.0.1:5500';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { after, before, test } = require('node:test');
const { db, setRoleAsOperator } = require('../db/database');
const emailService = require('../services/emailService');
const app = require('../src/app');
app.set('trust proxy', 'loopback');

let server;
let baseUrl;
let registrationAddress = 1;
let sentVerificationUrl;

emailService.sendVerificationEmail = async ({ verificationUrl }) => {
  sentVerificationUrl = verificationUrl;
};

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test('new users must verify email before signing in', async () => {
  const email = `no-verify-${Date.now()}@example.test`;
  const created = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      full_name: 'No Verify User',
      email,
      password: 'a-unique-password',
      province: 'Gauteng'
    })
  });
  assert.equal(created.response.status, 201);
  assert.equal(created.payload.data.email_verification_required, true);
  assert.equal(created.payload.data.user.email_verified, false);
  assert.equal(created.payload.data.session, undefined);

  const blockedLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'a-unique-password' })
  });
  assert.equal(blockedLogin.response.status, 403);
  assert.equal(blockedLogin.payload.error.code, 'EMAIL_VERIFICATION_REQUIRED');

  const verificationToken = new URL(sentVerificationUrl).searchParams.get('verify');
  const verification = await request('/api/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token: verificationToken })
  });
  assert.equal(verification.response.status, 200);

  const login = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'a-unique-password' })
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.payload.data.user.email, email);
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  db.close();
});

async function request(path, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  return { response, payload: await response.json().catch(() => ({})) };
}

async function register(email) {
  const created = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      full_name: 'Ayo Example',
      email,
      password: 'a-unique-password',
      province: 'Gauteng'
    }),
    headers: { 'X-Forwarded-For': `198.51.100.${registrationAddress++}` }
  });
  if (created.response.status !== 201) return created;
  db.prepare('UPDATE profiles SET email_verified = 1 WHERE email = ?').run(email);
  const login = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'a-unique-password' })
  });
  const session = login.payload.data.session;
  created.payload.data.session = session;
  return created;
}

test('SQLite health, validation, empty opportunity results, and not-found responses', async () => {
  const health = await request('/api/health');
  assert.equal(health.response.status, 200);
  assert.deepEqual(health.payload, { success: true, data: { status: 'ok' } });

  const preflight = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:5500',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type'
    }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:5500');

  for (const origin of [
    'http://127.0.0.1:5501',
    'http://localhost:5501',
    'http://localhost:3000'
  ]) {
    const localPreflight = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type'
      }
    });
    assert.equal(localPreflight.status, 204);
    assert.equal(localPreflight.headers.get('access-control-allow-origin'), origin);
  }

  const githubPagesPreflight = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://sinawo09.github.io',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type'
    }
  });
  assert.equal(githubPagesPreflight.status, 204);
  assert.equal(githubPagesPreflight.headers.get('access-control-allow-origin'), 'https://sinawo09.github.io');

  const config = await request('/api/public-config');
  assert.equal(config.response.status, 200);
  assert.equal(config.payload.data.database, 'mysql');

  const publicOpportunities = await request('/api/opportunities');
  assert.equal(publicOpportunities.response.status, 200);
  assert.deepEqual(publicOpportunities.payload.data.opportunities, []);

  const missingAuth = await request('/api/auth/me');
  assert.equal(missingAuth.response.status, 401);
  assert.equal(missingAuth.payload.error.code, 'AUTH_REQUIRED');

  const invalidRegistration = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ full_name: 'A', email: 'bad', password: 'short', province: '' })
  });
  assert.equal(invalidRegistration.response.status, 400);
  assert.equal(invalidRegistration.payload.error.code, 'VALIDATION_ERROR');

  const invalidRole = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ full_name: 'Ayo Example', email: 'ayo@example.test', password: 'a-unique-password', province: 'Gauteng', role: 'admin' })
  });
  assert.equal(invalidRole.response.status, 400);
  assert.equal(invalidRole.payload.error.code, 'VALIDATION_ERROR');
  const invalidStaffRole = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ full_name: 'Ayo Example', email: 'staff@example.test', password: 'a-unique-password', province: 'Gauteng', role: 'staff' })
  });
  assert.equal(invalidStaffRole.response.status, 400);
  const publicSupportSignup = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ full_name: 'Support Member', email: 'support@teammember.co.za', password: 'a-unique-password', province: 'Gauteng' })
  });
  assert.equal(publicSupportSignup.response.status, 400);
  assert.match(publicSupportSignup.payload.error.details[0].message, /provisioned by an administrator/);

  const missingRoute = await request('/api/does-not-exist');
  assert.equal(missingRoute.response.status, 404);
  assert.equal(missingRoute.payload.error.code, 'NOT_FOUND');
});

test('registration, login, password hashing, refresh rotation, and logout', async () => {
  const email = `user-${Date.now()}@example.test`;
  const created = await register(email);
  assert.equal(created.response.status, 201);
  assert.equal(created.payload.data.user.email, email);
  assert.ok(created.payload.data.session.access_token);
  assert.ok(created.payload.data.session.refresh_token);
  assert.equal(Object.hasOwn(created.payload.data.user, 'password_hash'), false);

  const stored = db.prepare('SELECT password_hash FROM profiles WHERE email = ?').get(email);
  assert.ok(stored.password_hash);
  assert.notEqual(stored.password_hash, 'a-unique-password');

  const duplicate = await register(email);
  assert.equal(duplicate.response.status, 409);
  assert.equal(duplicate.payload.error.code, 'EMAIL_ALREADY_REGISTERED');

  const badLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'incorrect-password' })
  });
  assert.equal(badLogin.response.status, 401);

  const login = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'a-unique-password' })
  });
  assert.equal(login.response.status, 200);
  assert.ok(login.payload.data.session.refresh_token);

  const refresh = await request('/api/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: login.payload.data.session.refresh_token })
  });
  assert.equal(refresh.response.status, 200);
  assert.notEqual(refresh.payload.data.session.refresh_token, login.payload.data.session.refresh_token);

  const currentUser = await request('/api/auth/me', { token: refresh.payload.data.session.access_token });
  assert.equal(currentUser.response.status, 200);
  assert.equal(currentUser.payload.data.user.email, email);
  const roleEdit = await request('/api/auth/me', {
    method: 'PATCH', token: refresh.payload.data.session.access_token,
    body: JSON.stringify({ role: 'admin' })
  });
  assert.equal(roleEdit.response.status, 403);
  assert.equal(roleEdit.payload.error.code, 'ROLE_CHANGES_FORBIDDEN');

  for (let attempt = 0; attempt < 22; attempt += 1) {
    const profile = await request('/api/auth/me', { token: refresh.payload.data.session.access_token });
    assert.equal(profile.response.status, 200);
  }

  const logout = await request('/api/auth/logout', { method: 'POST', token: refresh.payload.data.session.access_token });
  assert.equal(logout.response.status, 200);
  const revoked = await request('/api/auth/me', { token: refresh.payload.data.session.access_token });
  assert.equal(revoked.response.status, 401);
});

test('verified accounts can use the portal', async () => {
  const email = `no-confirmation-${Date.now()}@example.test`;
  const created = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ full_name: 'Immediate Access User', email, password: 'a-unique-password', province: 'Gauteng' })
  });
  assert.equal(created.response.status, 201);
  assert.equal(created.payload.data.email_verification_required, true);
  assert.equal(created.payload.data.session, undefined);
  db.prepare('UPDATE profiles SET email_verified = 1 WHERE email = ?').run(email);

  const login = await request('/api/auth/login', {
    method: 'POST', body: JSON.stringify({ email, password: 'a-unique-password' })
  });
  assert.equal(login.response.status, 200);
  const currentUser = await request('/api/auth/me', { token: login.payload.data.session.access_token });
  assert.equal(currentUser.response.status, 200);
});

test('email verification blocks youth but not support roles', async () => {
  const youth = await register(`unverified-youth-${Date.now()}@example.test`);
  db.prepare('UPDATE profiles SET email_verified = 0 WHERE id = ?').run(youth.payload.data.user.id);

  const youthLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: youth.payload.data.user.email, password: 'a-unique-password' })
  });
  assert.equal(youthLogin.response.status, 403);
  assert.equal(youthLogin.payload.error.code, 'EMAIL_VERIFICATION_REQUIRED');

  const staff = await register(`unverified-staff-${Date.now()}@example.test`);
  const staffEmail = `unverified-staff-${Date.now()}@teammember.co.za`;
  db.prepare('UPDATE profiles SET email_verified = 0 WHERE id = ?').run(staff.payload.data.user.id);
  setRoleAsOperator(staff.payload.data.user.email, 'staff', staffEmail);
  const staffLogin = await request('/api/auth/login', {
    method: 'POST', body: JSON.stringify({ email: staffEmail, password: 'a-unique-password' })
  });
  assert.equal(staffLogin.response.status, 200);
  assert.equal(staffLogin.payload.data.user.role, 'staff');
  assert.equal(staffLogin.payload.data.user.email_verified, false);
  assert.equal(staffLogin.payload.data.user.email_verification_required, false);
  const staffDashboardApi = await request('/api/requests?assigned=mine', { token: staffLogin.payload.data.session.access_token });
  assert.equal(staffDashboardApi.response.status, 200);
  const staffRefresh = await request('/api/auth/refresh', {
    method: 'POST', body: JSON.stringify({ refresh_token: staffLogin.payload.data.session.refresh_token })
  });
  assert.equal(staffRefresh.response.status, 200);
  const admin = await register(`unverified-admin-${Date.now()}@example.test`);
  setRoleAsOperator(admin.payload.data.user.email, 'admin');
  db.prepare('UPDATE profiles SET email_verified = 0 WHERE id = ?').run(admin.payload.data.user.id);
  const adminLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: admin.payload.data.user.email, password: 'a-unique-password' })
  });
  assert.equal(adminLogin.response.status, 200);
  assert.equal(adminLogin.payload.data.user.role, 'admin');
  assert.equal(adminLogin.payload.data.user.email_verified, false);
  assert.equal(adminLogin.payload.data.user.email_verification_required, false);
  const adminDashboardApi = await request('/api/admin/overview', { token: adminLogin.payload.data.session.access_token });
  assert.equal(adminDashboardApi.response.status, 200);
  const adminRefresh = await request('/api/auth/refresh', {
    method: 'POST', body: JSON.stringify({ refresh_token: adminLogin.payload.data.session.refresh_token })
  });
  assert.equal(adminRefresh.response.status, 200);
});

test('requests, saved opportunities, and applications enforce ownership and uniqueness', async () => {
  const suffix = Date.now();
  const owner = await register(`owner-${suffix}@example.test`);
  const other = await register(`other-${suffix}@example.test`);
  const ownerToken = owner.payload.data.session.access_token;
  const otherToken = other.payload.data.session.access_token;
  const opportunityAdmin = await register(`opportunity-admin-${Date.now()}@example.test`);
  setRoleAsOperator(opportunityAdmin.payload.data.user.email, 'admin');
  const createdOpportunity = await request('/api/opportunities', {
    method: 'POST', token: opportunityAdmin.payload.data.session.access_token,
    body: JSON.stringify({
      title: 'Test opportunity record', organisation: 'Test organisation',
      description: 'This record exists only as an integration-test fixture.',
      category: 'internship', listing_type: 'specific_opportunity', province: 'Gauteng', application_deadline: '2030-01-01',
      deadline_status: 'confirmed', source_is_specific_notice: true, application_url_confirmed: true,
      source_url: 'https://example.test/opportunities/test-internship',
      application_url: 'https://example.test/apply/test-internship',
      minimum_qualification: 'Test fixture only', eligibility: ['Integration-test fixture']
    })
  });
  assert.equal(createdOpportunity.response.status, 201);
  const opportunity = createdOpportunity.payload.data.opportunity;
  const submission = await request(`/api/opportunities/${opportunity.id}/submit`, {
    method: 'POST', token: opportunityAdmin.payload.data.session.access_token
  });
  assert.equal(submission.response.status, 200);
  const opportunityReview = await request(`/api/opportunities/${opportunity.id}/review`, {
    method: 'PATCH', token: opportunityAdmin.payload.data.session.access_token,
    body: JSON.stringify({
      official_organisation_confirmed: true,
      official_source_confirmed: true,
      application_url_confirmed: true,
      eligibility_confirmed: true,
      listing_type_confirmed: true
    })
  });
  assert.equal(opportunityReview.response.status, 200);
  const verification = await request(`/api/opportunities/${opportunity.id}/verify`, {
    method: 'POST', token: opportunityAdmin.payload.data.session.access_token,
    body: JSON.stringify({ confirmed: true })
  });
  assert.equal(verification.response.status, 200);
  const publication = await request(`/api/opportunities/${opportunity.id}/publish`, {
    method: 'POST', token: opportunityAdmin.payload.data.session.access_token
  });
  assert.equal(publication.response.status, 200);

  const createdRequest = await request('/api/requests', {
    method: 'POST', token: ownerToken,
    body: JSON.stringify({ title: 'Training support', description: 'I need help with this application.', category: 'Support' })
  });
  assert.equal(createdRequest.response.status, 201);

  const ownerRequests = await request('/api/requests/mine', { token: ownerToken });
  assert.equal(ownerRequests.payload.data.requests.length, 1);
  const otherRequests = await request('/api/requests/mine', { token: otherToken });
  assert.equal(otherRequests.payload.data.requests.length, 0);

  const ownerRequestList = await request('/api/requests', { token: ownerToken });
  assert.equal(ownerRequestList.payload.data.requests.length, 1);
  const otherRequestList = await request('/api/requests', { token: otherToken });
  assert.equal(otherRequestList.payload.data.requests.length, 0);

  const forbiddenReview = await request(`/api/requests/${createdRequest.payload.data.request.id}/review`, {
    method: 'PATCH', token: otherToken, body: JSON.stringify({ status: 'approved' })
  });
  assert.equal(forbiddenReview.response.status, 403);

  const forbiddenOwnerEdit = await request(`/api/requests/${createdRequest.payload.data.request.id}`, {
    method: 'PATCH', token: otherToken, body: JSON.stringify({ title: 'Changed by another user' })
  });
  assert.equal(forbiddenOwnerEdit.response.status, 404);

  const forbiddenStatusEdit = await request(`/api/requests/${createdRequest.payload.data.request.id}`, {
    method: 'PATCH', token: ownerToken, body: JSON.stringify({ status: 'approved' })
  });
  assert.equal(forbiddenStatusEdit.response.status, 400);

  const saved = await request('/api/saved-opportunities', {
    method: 'POST', token: ownerToken,
    body: JSON.stringify({ opportunity_id: opportunity.id })
  });
  assert.equal(saved.response.status, 201);
  const savedList = await request('/api/saved-opportunities', { token: ownerToken });
  assert.equal(savedList.payload.data.saved_opportunities[0].opportunity.id, opportunity.id);
  const otherSaved = await request('/api/saved-opportunities', { token: otherToken });
  assert.equal(otherSaved.payload.data.saved_opportunities.length, 0);

  const application = await request('/api/applications', {
    method: 'POST', token: ownerToken,
    body: JSON.stringify({ opportunity_id: opportunity.id })
  });
  assert.equal(application.response.status, 201);
  const duplicateApplication = await request('/api/applications', {
    method: 'POST', token: ownerToken,
    body: JSON.stringify({ opportunity_id: opportunity.id })
  });
  assert.equal(duplicateApplication.response.status, 409);
  const reviewedApplication = await request(`/api/applications/${application.payload.data.application.id}/review`, {
    method: 'PATCH', token: opportunityAdmin.payload.data.session.access_token,
    body: JSON.stringify({ status: 'reviewing' })
  });
  assert.equal(reviewedApplication.response.status, 200);
  assert.equal(reviewedApplication.payload.data.application.status, 'reviewing');
  const deletedReviewedApplication = await request(`/api/applications/${application.payload.data.application.id}`, {
    method: 'DELETE', token: ownerToken
  });
  assert.equal(deletedReviewedApplication.response.status, 200);

  const reapplied = await request('/api/applications', {
    method: 'POST', token: ownerToken,
    body: JSON.stringify({ opportunity_id: opportunity.id })
  });
  assert.equal(reapplied.response.status, 201);
  const withdrawnApplication = await request(`/api/applications/${reapplied.payload.data.application.id}`, {
    method: 'PATCH', token: ownerToken,
    body: JSON.stringify({ status: 'withdrawn' })
  });
  assert.equal(withdrawnApplication.response.status, 200);
  assert.equal(withdrawnApplication.payload.data.application.status, 'withdrawn');
  const forbiddenReviewOfWithdrawn = await request(`/api/applications/${reapplied.payload.data.application.id}/review`, {
    method: 'PATCH', token: opportunityAdmin.payload.data.session.access_token,
    body: JSON.stringify({ status: 'accepted' })
  });
  assert.equal(forbiddenReviewOfWithdrawn.response.status, 404);
  const deletedWithdrawnApplication = await request(`/api/applications/${reapplied.payload.data.application.id}`, {
    method: 'DELETE', token: ownerToken
  });
  assert.equal(deletedWithdrawnApplication.response.status, 200);

  const finalApplication = await request('/api/applications', {
    method: 'POST', token: ownerToken,
    body: JSON.stringify({ opportunity_id: opportunity.id })
  });
  assert.equal(finalApplication.response.status, 201);
  const applications = await request('/api/applications/me', { token: ownerToken });
  assert.equal(applications.payload.data.applications[0].opportunities.title, opportunity.title);

  const removed = await request(`/api/opportunities/${opportunity.id}`, { method: 'DELETE', token: opportunityAdmin.payload.data.session.access_token });
  assert.equal(removed.response.status, 200);
  const protectedDelete = await request(`/api/opportunities/${opportunity.id}/permanent`, {
    method: 'DELETE', token: opportunityAdmin.payload.data.session.access_token
  });
  assert.equal(protectedDelete.response.status, 409);
  assert.equal(protectedDelete.payload.error.code, 'OPPORTUNITY_HAS_REFERENCES');
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM applications WHERE opportunity_id = ?').get(opportunity.id).total, 1);
  const savedAfterRemoval = await request('/api/saved-opportunities', { token: ownerToken });
  assert.equal(savedAfterRemoval.payload.data.saved_opportunities.length, 0);
});

test('admin authorization and opportunity management use SQLite', async () => {
  const suffix = Date.now();
  const admin = await register(`admin-${suffix}@example.test`);
  const youth = await register(`youth-${suffix}@example.test`);
  setRoleAsOperator(admin.payload.data.user.email, 'admin');
  const adminToken = admin.payload.data.session.access_token;
  const youthToken = youth.payload.data.session.access_token;

  const forbiddenUsers = await request('/api/users', { token: youthToken });
  assert.equal(forbiddenUsers.response.status, 403);
  const users = await request('/api/users', { token: adminToken });
  assert.equal(users.response.status, 200);
  assert.ok(users.payload.data.users.some((user) => user.email === youth.payload.data.user.email));
  const forbiddenAllOpportunities = await request('/api/opportunities?include_all=true', { token: youthToken });
  assert.equal(forbiddenAllOpportunities.response.status, 403);

  const incompleteDraft = await request('/api/opportunities', {
    method: 'POST', token: adminToken,
    body: JSON.stringify({
      title: 'Platform review fixture', organisation: 'Test Organisation',
      description: 'This incomplete platform listing must remain private until reviewed.',
      category: 'Skills programme', listing_type: 'opportunity_platform', province: 'Gauteng',
      deadline_status: 'requires_verification', minimum_qualification: 'Open access',
      eligibility: ['Integration-test fixture'], source_url: '', application_url: ''
    })
  });
  assert.equal(incompleteDraft.response.status, 201);
  const incomplete = incompleteDraft.payload.data.opportunity;
  assert.equal(incomplete.category, 'skills-programme');
  assert.equal(incomplete.category_label, 'Skills programme');
  assert.equal(incomplete.listing_type, 'opportunity_platform');
  assert.equal(incomplete.publication_status, 'private');
  const youthArchive = await request(`/api/opportunities/${incomplete.id}/archive`, { method: 'POST', token: youthToken });
  assert.equal(youthArchive.response.status, 403);
  const youthRestore = await request(`/api/opportunities/${incomplete.id}/restore`, { method: 'POST', token: youthToken });
  assert.equal(youthRestore.response.status, 403);
  const youthPermanentDelete = await request(`/api/opportunities/${incomplete.id}/permanent`, { method: 'DELETE', token: youthToken });
  assert.equal(youthPermanentDelete.response.status, 403);
  assert.ok(incomplete.review_flags.includes('Missing or invalid official source link'));
  assert.ok(incomplete.review_flags.includes('Missing or invalid application link'));
  assert.ok(incomplete.review_flags.includes('Missing closing date · Date requires verification'));
  const changedIncompleteLink = await request(`/api/opportunities/${incomplete.id}`, {
    method: 'PATCH', token: adminToken,
    body: JSON.stringify({ application_url: 'https://example.test/new-destination', application_url_confirmed: true })
  });
  assert.equal(changedIncompleteLink.response.status, 200);
  assert.equal(changedIncompleteLink.payload.data.opportunity.application_url_confirmed, false);
  const incompletePublish = await request(`/api/opportunities/${incomplete.id}/publish`, {
    method: 'POST', token: adminToken
  });
  assert.equal(incompletePublish.response.status, 409);

  const directPublish = await request('/api/opportunities', {
    method: 'POST', token: adminToken,
    body: JSON.stringify({
      title: 'Unverified Test Listing', organisation: 'Test Organisation',
      description: 'The API must reject attempts to directly publish a listing.',
      category: 'internship', listing_type: 'specific_opportunity', province: 'Gauteng', application_deadline: '2030-01-01',
      deadline_status: 'confirmed', source_is_specific_notice: true, application_url_confirmed: true,
      source_url: 'https://example.test/opportunities/unverified',
      application_url: 'https://example.test/apply/unverified',
      minimum_qualification: 'Test fixture only', eligibility: ['Integration-test fixture'], is_published: true
    })
  });
  assert.equal(directPublish.response.status, 400);

  const created = await request('/api/opportunities', {
    method: 'POST', token: adminToken,
    body: JSON.stringify({
      title: 'SQLite Test Opportunity',
      organisation: 'Test Organisation',
      description: 'This opportunity is created by the SQLite integration test.',
      category: 'internship',
      listing_type: 'specific_opportunity',
      province: 'Gauteng',
      application_deadline: '2030-01-01',
      deadline_status: 'confirmed', source_is_specific_notice: true, application_url_confirmed: true,
      source_url: 'https://example.test/opportunities/sqlite-test',
      application_url: 'https://example.test/apply/sqlite-test',
      minimum_qualification: 'Test fixture only', eligibility: ['SQLite test fixture']
    })
  });
  assert.equal(created.response.status, 201);
  assert.equal(created.payload.data.opportunity.is_published, false);
  assert.equal(created.payload.data.opportunity.verification_status, 'draft');

  const invalidUrl = await request('/api/opportunities', {
    method: 'POST', token: adminToken,
    body: JSON.stringify({
      title: 'Invalid URL Listing', organisation: 'Test Organisation',
      description: 'The API must reject a non-web application URL.',
      category: 'internship', listing_type: 'specific_opportunity', province: 'Gauteng', application_deadline: '2030-01-01',
      deadline_status: 'confirmed', source_is_specific_notice: true, application_url_confirmed: true,
      source_url: 'https://example.test/opportunities/invalid', application_url: 'javascript:alert(1)',
      minimum_qualification: 'Test fixture only', eligibility: ['Integration-test fixture']
    })
  });
  assert.equal(invalidUrl.response.status, 400);

  const duplicate = await request('/api/opportunities', {
    method: 'POST', token: adminToken,
    body: JSON.stringify({
      title: 'Duplicate Test Opportunity', organisation: 'Test Organisation',
      description: 'This duplicate official source must be rejected.',
      category: 'internship', listing_type: 'specific_opportunity', province: 'Gauteng', application_deadline: '2030-01-01',
      deadline_status: 'confirmed', source_is_specific_notice: true, application_url_confirmed: true,
      source_url: 'HTTPS://EXAMPLE.TEST/opportunities/SQLITE-test',
      application_url: 'https://example.test/apply/duplicate',
      minimum_qualification: 'Test fixture only', eligibility: ['Integration-test fixture']
    })
  });
  assert.equal(duplicate.response.status, 409);

  const unpublishedList = await request('/api/opportunities');
  assert.equal(unpublishedList.payload.data.opportunities.some((item) => item.id === created.payload.data.opportunity.id), false);

  const submitted = await request(`/api/opportunities/${created.payload.data.opportunity.id}/submit`, {
    method: 'POST', token: adminToken
  });
  assert.equal(submitted.response.status, 200);
  assert.equal(submitted.payload.data.opportunity.verification_status, 'pending_verification');
  const pendingOverview = await request('/api/admin/overview', { token: adminToken });
  assert.equal(pendingOverview.payload.data.totals.pending_opportunities, 1);

  const unconfirmed = await request(`/api/opportunities/${created.payload.data.opportunity.id}/verify`, {
    method: 'POST', token: adminToken, body: JSON.stringify({ confirmed: false })
  });
  assert.equal(unconfirmed.response.status, 400);
  const checklistRequired = await request(`/api/opportunities/${created.payload.data.opportunity.id}/verify`, {
    method: 'POST', token: adminToken, body: JSON.stringify({ confirmed: true })
  });
  assert.equal(checklistRequired.response.status, 400);
  const savedReview = await request(`/api/opportunities/${created.payload.data.opportunity.id}/review`, {
    method: 'PATCH', token: adminToken,
    body: JSON.stringify({
      official_organisation_confirmed: true,
      official_source_confirmed: true,
      application_url_confirmed: true,
      eligibility_confirmed: true,
      listing_type_confirmed: true,
      review_notes: 'Integration test confirms each required review item.'
    })
  });
  assert.equal(savedReview.response.status, 200);
  assert.equal(savedReview.payload.data.opportunity.review_notes, 'Integration test confirms each required review item.');
  const forbiddenReviewSave = await request(`/api/opportunities/${created.payload.data.opportunity.id}/review`, {
    method: 'PATCH', token: youthToken, body: JSON.stringify({ review_notes: 'Not authorised' })
  });
  assert.equal(forbiddenReviewSave.response.status, 403);

  const verified = await request(`/api/opportunities/${created.payload.data.opportunity.id}/verify`, {
    method: 'POST', token: adminToken,
    body: JSON.stringify({ confirmed: true })
  });
  assert.equal(verified.response.status, 200);
  assert.equal(verified.payload.data.opportunity.verification_status, 'verified');
  assert.ok(verified.payload.data.opportunity.date_checked);
  assert.equal(verified.payload.data.opportunity.is_published, false);
  assert.equal(verified.payload.data.opportunity.publication_status, 'private');
  const verifiedOverview = await request('/api/admin/overview', { token: adminToken });
  assert.equal(verifiedOverview.payload.data.totals.pending_opportunities, 0);
  const privateAfterVerification = await request('/api/opportunities');
  assert.equal(privateAfterVerification.payload.data.opportunities.some((item) => item.id === created.payload.data.opportunity.id), false);

  const published = await request(`/api/opportunities/${created.payload.data.opportunity.id}/publish`, {
    method: 'POST', token: adminToken
  });
  assert.equal(published.response.status, 200);
  assert.equal(published.payload.data.opportunity.verification_status, 'verified');
  assert.equal(published.payload.data.opportunity.publication_status, 'published');
  assert.equal(published.payload.data.opportunity.is_published, true);
  const publishedList = await request('/api/opportunities');
  assert.equal(publishedList.payload.data.opportunities.some((item) => item.id === created.payload.data.opportunity.id), true);

  const edited = await request(`/api/opportunities/${created.payload.data.opportunity.id}`, {
    method: 'PATCH', token: adminToken, body: JSON.stringify({ title: 'Updated SQLite Test Opportunity' })
  });
  assert.equal(edited.response.status, 200);
  assert.equal(edited.payload.data.opportunity.verification_status, 'draft');
  assert.equal(edited.payload.data.opportunity.publication_status, 'private');
  assert.equal(edited.payload.data.opportunity.is_published, false);

  const verifiedAgain = await request(`/api/opportunities/${created.payload.data.opportunity.id}/verify`, {
    method: 'POST', token: adminToken, body: JSON.stringify({ confirmed: true })
  });
  assert.equal(verifiedAgain.response.status, 409);
  const submittedAgain = await request(`/api/opportunities/${created.payload.data.opportunity.id}/submit`, {
    method: 'POST', token: adminToken
  });
  assert.equal(submittedAgain.response.status, 200);
  const savedReviewAgain = await request(`/api/opportunities/${created.payload.data.opportunity.id}/review`, {
    method: 'PATCH', token: adminToken,
    body: JSON.stringify({
      official_organisation_confirmed: true,
      official_source_confirmed: true,
      application_url_confirmed: true,
      eligibility_confirmed: true,
      listing_type_confirmed: true
    })
  });
  assert.equal(savedReviewAgain.response.status, 200);
  const verifiedAgainAfterSubmission = await request(`/api/opportunities/${created.payload.data.opportunity.id}/verify`, {
    method: 'POST', token: adminToken, body: JSON.stringify({ confirmed: true })
  });
  assert.equal(verifiedAgainAfterSubmission.response.status, 200);
  const republished = await request(`/api/opportunities/${created.payload.data.opportunity.id}/publish`, {
    method: 'POST', token: adminToken
  });
  assert.equal(republished.response.status, 200);
  const expired = await request(`/api/opportunities/${created.payload.data.opportunity.id}/expire`, {
    method: 'POST', token: adminToken
  });
  assert.equal(expired.response.status, 200);
  assert.equal(expired.payload.data.opportunity.verification_status, 'verified');
  assert.equal(expired.payload.data.opportunity.publication_status, 'archived');
  assert.equal(expired.payload.data.opportunity.archive_reason, 'expired');
  const activeAfterExpiry = await request('/api/opportunities');
  assert.equal(activeAfterExpiry.payload.data.opportunities.some((item) => item.id === created.payload.data.opportunity.id), false);
  const expiredHistory = await request('/api/opportunities?include_expired=true');
  const expiredRecord = expiredHistory.payload.data.opportunities.find((item) => item.id === created.payload.data.opportunity.id);
  assert.equal(expiredRecord.verification_status, 'verified');
  assert.equal(expiredRecord.publication_status, 'archived');
  assert.equal(expiredRecord.archive_reason, 'expired');
  assert.equal(expiredRecord.expired, true);
  const republishExpired = await request(`/api/opportunities/${created.payload.data.opportunity.id}/publish`, {
    method: 'POST', token: adminToken
  });
  assert.equal(republishExpired.response.status, 409);

  const archived = await request(`/api/opportunities/${created.payload.data.opportunity.id}`, {
    method: 'DELETE', token: adminToken
  });
  assert.equal(archived.response.status, 200);
  assert.equal(archived.payload.data.opportunity.verification_status, 'verified');
  assert.equal(archived.payload.data.opportunity.publication_status, 'archived');
  assert.equal(archived.payload.data.opportunity.archive_reason, 'administrator');
  const restored = await request(`/api/opportunities/${created.payload.data.opportunity.id}/restore`, {
    method: 'POST', token: adminToken
  });
  assert.equal(restored.response.status, 200);
  assert.equal(restored.payload.data.opportunity.verification_status, 'draft');
  assert.equal(restored.payload.data.opportunity.publication_status, 'private');
  const permanentlyDeleted = await request(`/api/opportunities/${created.payload.data.opportunity.id}/permanent`, {
    method: 'DELETE', token: adminToken
  });
  assert.equal(permanentlyDeleted.response.status, 200);

  const rejectedDraft = await request('/api/opportunities', {
    method: 'POST', token: adminToken,
    body: JSON.stringify({
      title: 'Rejected Test Listing', organisation: 'Test Organisation',
      description: 'This listing is used to verify rejection status handling.',
      category: 'internship', listing_type: 'specific_opportunity', province: 'Gauteng', application_deadline: '2030-01-01',
      deadline_status: 'confirmed', source_is_specific_notice: true, application_url_confirmed: true,
      source_url: 'https://example.test/opportunities/rejected',
      application_url: 'https://example.test/apply/rejected',
      minimum_qualification: 'Test fixture only', eligibility: ['Integration-test fixture']
    })
  });
  const rejectedId = rejectedDraft.payload.data.opportunity.id;
  const submitRejectedDraft = await request(`/api/opportunities/${rejectedId}/submit`, { method: 'POST', token: adminToken });
  assert.equal(submitRejectedDraft.response.status, 200);
  const rejected = await request(`/api/opportunities/${rejectedId}/reject`, { method: 'POST', token: adminToken });
  assert.equal(rejected.response.status, 200);
  assert.equal(rejected.payload.data.opportunity.verification_status, 'rejected');

  const openEndedProgramme = await request('/api/opportunities', {
    method: 'POST', token: adminToken,
    body: JSON.stringify({
      title: 'Open-ended programme fixture', organisation: 'Test Organisation',
      description: 'This programme does not use a fixed application closing date.',
      category: 'free_course', listing_type: 'ongoing_programme', province: 'National',
      deadline_status: 'no_fixed_date', application_deadline: '', source_is_specific_notice: false,
      application_url_confirmed: true, source_url: 'https://example.test/programmes/open-ended',
      application_url: 'https://example.test/programmes/open-ended/apply',
      minimum_qualification: 'Open access', eligibility: ['Integration-test fixture']
    })
  });
  assert.equal(openEndedProgramme.response.status, 201);
  assert.equal(openEndedProgramme.payload.data.opportunity.category, 'free-course');
  assert.equal(openEndedProgramme.payload.data.opportunity.deadline_status, 'no_fixed_date');
  const openEndedId = openEndedProgramme.payload.data.opportunity.id;
  const openEndedSubmission = await request(`/api/opportunities/${openEndedId}/submit`, { method: 'POST', token: adminToken });
  assert.equal(openEndedSubmission.response.status, 200);
  const openEndedReview = await request(`/api/opportunities/${openEndedId}/review`, {
    method: 'PATCH', token: adminToken,
    body: JSON.stringify({
      official_organisation_confirmed: true,
      official_source_confirmed: true,
      application_url_confirmed: true,
      eligibility_confirmed: true,
      listing_type_confirmed: true
    })
  });
  assert.equal(openEndedReview.response.status, 200);
  const openEndedVerification = await request(`/api/opportunities/${openEndedId}/verify`, {
    method: 'POST', token: adminToken, body: JSON.stringify({ confirmed: true })
  });
  assert.equal(openEndedVerification.response.status, 200);
  const openEndedPublication = await request(`/api/opportunities/${openEndedId}/publish`, { method: 'POST', token: adminToken });
  assert.equal(openEndedPublication.response.status, 200);
  assert.equal(openEndedPublication.payload.data.opportunity.publication_status, 'published');
});

test('support team assignment, filtering, updates, resolution, history, and role permissions', async () => {
  const suffix = Date.now();
  const candidate = await register(`support-candidate-${suffix}@example.test`);
  const otherCandidate = await register(`support-other-${suffix}@example.test`);
  const admin = await register(`support-admin-${suffix}@example.test`);
  const secondAdmin = await register(`support-second-admin-${suffix}@example.test`);
  const staff = await register(`support-staff-${suffix}@example.test`);
  const secondStaff = await register(`support-second-staff-${suffix}@example.test`);
  const candidateToken = candidate.payload.data.session.access_token;
  const otherCandidateToken = otherCandidate.payload.data.session.access_token;
  const adminToken = admin.payload.data.session.access_token;
  const staffToken = staff.payload.data.session.access_token;
  const secondStaffToken = secondStaff.payload.data.session.access_token;
  setRoleAsOperator(secondAdmin.payload.data.user.email, 'admin');
  const requestId = (await request('/api/requests', {
    method: 'POST', token: candidateToken,
    body: JSON.stringify({ title: 'Support dashboard 100% request', description: 'Please help me with a support request.', category: 'Career support' })
  })).payload.data.request.id;
  const otherRequestId = (await request('/api/requests', {
    method: 'POST', token: otherCandidateToken,
    body: JSON.stringify({ title: 'Second private request', description: 'This request belongs to a different candidate.', category: 'Career support' })
  })).payload.data.request.id;

  const candidateCannotBrowseStaff = await request('/api/requests/staff', { token: candidateToken });
  assert.equal(candidateCannotBrowseStaff.response.status, 403);
  const candidateCannotViewHistory = await request(`/api/requests/${requestId}/history`, { token: candidateToken });
  assert.equal(candidateCannotViewHistory.response.status, 403);
  const candidateCannotAssign = await request(`/api/requests/${requestId}/assignment`, {
    method: 'PATCH', token: candidateToken, body: JSON.stringify({ assigned_to: staff.payload.data.user.id })
  });
  assert.equal(candidateCannotAssign.response.status, 403);

  const staffEmail = `support-${suffix}@teammember.co.za`;
  setRoleAsOperator(admin.payload.data.user.email, 'admin');
  setRoleAsOperator(staff.payload.data.user.email, 'staff', staffEmail);
  setRoleAsOperator(secondStaff.payload.data.user.email, 'staff', `second-${suffix}@teammember.co.za`);

  const anonymousRoleChange = await request(`/api/users/${staff.payload.data.user.id}/role`, {
    method: 'PATCH', body: JSON.stringify({ role: 'admin' })
  });
  assert.equal(anonymousRoleChange.response.status, 401);
  for (const [token, userId, role] of [
    [adminToken, candidate.payload.data.user.id, 'admin'],
    [adminToken, staff.payload.data.user.id, 'youth'],
    [adminToken, secondAdmin.payload.data.user.id, 'youth'],
    [adminToken, admin.payload.data.user.id, 'youth'],
    [candidateToken, candidate.payload.data.user.id, 'admin'],
    [staffToken, staff.payload.data.user.id, 'admin']
  ]) {
    const roleChange = await request(`/api/users/${userId}/role`, {
      method: 'PATCH', token, body: JSON.stringify({ role })
    });
    assert.equal(roleChange.response.status, 403);
    assert.equal(roleChange.payload.error.code, 'ROLE_CHANGES_FORBIDDEN');
  }
  const adminProfileRoleChange = await request('/api/auth/me', {
    method: 'PATCH', token: adminToken,
    body: JSON.stringify({ full_name: 'Support Administrator', role: 'youth' })
  });
  assert.equal(adminProfileRoleChange.response.status, 403);
  assert.equal(adminProfileRoleChange.payload.error.code, 'ROLE_CHANGES_FORBIDDEN');
  assert.throws(
    () => db.prepare("UPDATE profiles SET role = 'youth' WHERE id = ?").run(admin.payload.data.user.id),
    /Role changes require trusted operator provisioning/
  );
  assert.equal(db.prepare('SELECT role FROM profiles WHERE id = ?').get(admin.payload.data.user.id).role, 'admin');
  assert.equal(db.prepare('SELECT role FROM profiles WHERE id = ?').get(secondAdmin.payload.data.user.id).role, 'admin');
  const provisionedStaff = db.prepare('SELECT role, email FROM profiles WHERE id = ?').get(staff.payload.data.user.id);
  assert.equal(provisionedStaff.role, 'staff');
  assert.equal(provisionedStaff.email, staffEmail);
  assert.equal(db.prepare('SELECT role FROM profiles WHERE id = ?').get(candidate.payload.data.user.id).role, 'youth');
  assert.throws(
    () => db.prepare(`
      INSERT INTO profiles (id, full_name, email, password_salt, password_hash, province, role, created_at)
      VALUES (?, 'Injected Admin', ?, 'salt', 'hash', 'Gauteng', 'admin', ?)
    `).run(randomUUID(), `injected-${suffix}@example.test`, new Date().toISOString()),
    /Privileged roles require trusted operator provisioning/
  );

  db.prepare('UPDATE profiles SET email = ? WHERE id = ?').run(`support-${suffix}@example.test`, staff.payload.data.user.id);
  const wrongDomainStaffLogin = await request('/api/auth/login', {
    method: 'POST', body: JSON.stringify({ email: `support-${suffix}@example.test`, password: 'a-unique-password' })
  });
  assert.equal(wrongDomainStaffLogin.response.status, 401);
  const wrongDomainStaffSession = await request('/api/requests/staff', { token: staffToken });
  assert.equal(wrongDomainStaffSession.response.status, 401);
  const wrongDomainStaffRefresh = await request('/api/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: staff.payload.data.session.refresh_token })
  });
  assert.equal(wrongDomainStaffRefresh.response.status, 401);
  db.prepare('UPDATE profiles SET email = ? WHERE id = ?').run(`support-${suffix}@teammember.co.za`, staff.payload.data.user.id);
  const staffLogin = await request('/api/auth/login', {
    method: 'POST', body: JSON.stringify({ email: `support-${suffix}@teammember.co.za`, password: 'a-unique-password' })
  });
  assert.equal(staffLogin.response.status, 200);
  assert.equal(staffLogin.payload.data.user.role, 'staff');

  const staffDirectory = await request('/api/requests/staff', { token: adminToken });
  assert.equal(staffDirectory.response.status, 200);
  assert.ok(staffDirectory.payload.data.staff.some((member) => member.id === staff.payload.data.user.id));
  const allRequests = await request('/api/requests?search=dashboard&status=pending&priority=normal', { token: staffToken });
  assert.equal(allRequests.response.status, 200);
  assert.equal(allRequests.payload.data.requests.length, 0);
  const literalSearch = await request('/api/requests?search=100%25', { token: staffToken });
  assert.equal(literalSearch.payload.data.requests.length, 0);
  const staffCannotAssign = await request(`/api/requests/${requestId}/assignment`, {
    method: 'PATCH', token: staffToken, body: JSON.stringify({ assigned_to: staff.payload.data.user.id })
  });
  assert.equal(staffCannotAssign.response.status, 403);
  const assignedToStaff = await request(`/api/requests/${requestId}/assignment`, {
    method: 'PATCH', token: adminToken, body: JSON.stringify({ assigned_to: staff.payload.data.user.id })
  });
  assert.equal(assignedToStaff.response.status, 200, JSON.stringify(assignedToStaff.payload));
  assert.equal(assignedToStaff.payload.data.request.assigned_to, staff.payload.data.user.id);
  const assignedToSecondStaff = await request(`/api/requests/${otherRequestId}/assignment`, {
    method: 'PATCH', token: adminToken, body: JSON.stringify({ assigned_to: secondStaff.payload.data.user.id })
  });
  assert.equal(assignedToSecondStaff.response.status, 200);
  const staffCannotListTeamDirectory = await request('/api/requests/staff', { token: staffToken });
  assert.equal(staffCannotListTeamDirectory.response.status, 403);
  const staffCannotReadAnotherAssignment = await request(`/api/requests/${otherRequestId}/history`, { token: staffToken });
  assert.equal(staffCannotReadAnotherAssignment.response.status, 404);
  const staffCannotChangeAnotherPriority = await request(`/api/requests/${otherRequestId}/priority`, {
    method: 'PATCH', token: staffToken, body: JSON.stringify({ priority: 'urgent' })
  });
  assert.equal(staffCannotChangeAnotherPriority.response.status, 404);
  const secondStaffQueue = await request('/api/requests?assigned=all', { token: secondStaffToken });
  assert.deepEqual(secondStaffQueue.payload.data.requests.map((entry) => entry.id), [otherRequestId]);

  const priority = await request(`/api/requests/${requestId}/priority`, {
    method: 'PATCH', token: staffToken, body: JSON.stringify({ priority: 'urgent' })
  });
  assert.equal(priority.response.status, 200);
  assert.equal(priority.payload.data.request.priority, 'urgent');
  const myAssigned = await request('/api/requests?assigned=mine', { token: staffToken });
  assert.ok(myAssigned.payload.data.requests.some((entry) => entry.id === requestId));
  const urgent = await request('/api/requests?priority=urgent', { token: staffToken });
  assert.ok(urgent.payload.data.requests.some((entry) => entry.id === requestId));

  const status = await request(`/api/requests/${requestId}/review`, {
    method: 'PATCH', token: staffToken, body: JSON.stringify({ status: 'in_review' })
  });
  assert.equal(status.response.status, 200);
  assert.equal(status.payload.data.request.status, 'in_review');
  const internalUpdate = await request(`/api/requests/${requestId}/updates`, {
    method: 'POST', token: staffToken, body: JSON.stringify({ visibility: 'internal', content: 'Internal staff coordination note.' })
  });
  assert.equal(internalUpdate.response.status, 201);
  const publicUpdate = await request(`/api/requests/${requestId}/updates`, {
    method: 'POST', token: staffToken, body: JSON.stringify({ visibility: 'public', content: 'We are working on your request.' })
  });
  assert.equal(publicUpdate.response.status, 201);
  const candidateReply = await request(`/api/requests/${requestId}/updates`, {
    method: 'POST', token: candidateToken, body: JSON.stringify({ visibility: 'internal', content: 'I can attend the follow-up next week.' })
  });
  assert.equal(candidateReply.response.status, 201);
  assert.equal(candidateReply.payload.data.update.visibility, 'public');
  const notifications = await request('/api/requests/notifications', { token: staffToken });
  assert.equal(notifications.response.status, 200);
  assert.ok(notifications.payload.data.notifications.some((item) => item.action === 'assignment_changed'));
  assert.ok(notifications.payload.data.notifications.some((item) => item.action === 'update_added'));
  const resolution = await request(`/api/requests/${requestId}/resolution`, {
    method: 'PATCH', token: staffToken, body: JSON.stringify({ resolution: 'Guidance was provided and the request is resolved.' })
  });
  assert.equal(resolution.response.status, 200);
  const resolved = await request(`/api/requests/${requestId}/review`, {
    method: 'PATCH', token: staffToken, body: JSON.stringify({ status: 'approved' })
  });
  assert.equal(resolved.response.status, 200);
  const staffRequest = await request(`/api/requests?search=${encodeURIComponent('Support dashboard')}`, { token: staffToken });
  assert.equal(staffRequest.payload.data.requests[0].updates.length, 3);
  assert.ok(staffRequest.payload.data.requests[0].updates.some((update) => update.visibility === 'internal'));

  const candidateRequests = await request('/api/requests/mine', { token: candidateToken });
  assert.equal(candidateRequests.payload.data.requests[0].public_updates.length, 2);
  assert.equal(candidateRequests.payload.data.requests[0].public_updates[0].content, 'We are working on your request.');
  assert.equal(candidateRequests.payload.data.requests[0].public_updates[1].content, 'I can attend the follow-up next week.');
  assert.equal(candidateRequests.payload.data.requests[0].resolution, 'Guidance was provided and the request is resolved.');
  assert.equal(candidateRequests.payload.data.requests[0].status, 'approved');
  assert.equal(JSON.stringify(candidateRequests.payload.data.requests).includes('Internal staff coordination note.'), false);
  const candidateCannotReplyAfterResolution = await request(`/api/requests/${requestId}/updates`, {
    method: 'POST', token: candidateToken, body: JSON.stringify({ visibility: 'public', content: 'I have another question.' })
  });
  assert.equal(candidateCannotReplyAfterResolution.response.status, 409);
  const otherCandidateRequests = await request('/api/requests', { token: otherCandidateToken });
  assert.deepEqual(otherCandidateRequests.payload.data.requests.map((entry) => entry.id), [otherRequestId]);

  const history = await request(`/api/requests/${requestId}/history`, { token: staffToken });
  assert.equal(history.response.status, 200);
  for (const action of ['created', 'assignment_changed', 'priority_changed', 'status_changed', 'update_added', 'resolution_recorded']) {
    assert.ok(history.payload.data.history.some((entry) => entry.action === action), `missing history action ${action}`);
  }
  assert.ok(history.payload.data.history.some((entry) => entry.new_value === 'Internal staff coordination note.'));
  const adminOverview = await request('/api/admin/overview', { token: adminToken });
  const trackedRequest = adminOverview.payload.data.recent_requests.find((entry) => entry.id === requestId);
  assert.equal(trackedRequest.assigned_to, staff.payload.data.user.id);
  assert.ok(trackedRequest.assigned_at);
  assert.equal(trackedRequest.status, 'approved');

  const staffCannotManageOpportunities = await request('/api/opportunities?include_all=true', { token: staffToken });
  assert.equal(staffCannotManageOpportunities.response.status, 403);
  const staffCannotOpenAdminOverview = await request('/api/admin/overview', { token: staffToken });
  assert.equal(staffCannotOpenAdminOverview.response.status, 403);
  const staffLogout = await request('/api/auth/logout', { method: 'POST', token: staffToken });
  assert.equal(staffLogout.response.status, 200);
  const staffAfterLogout = await request('/api/requests?assigned=mine', { token: staffToken });
  assert.equal(staffAfterLogout.response.status, 401);

});

test('admin overview is denied to youth and served to database admins', async () => {
  const suffix = Date.now();
  const admin = await register(`overview-admin-${suffix}@example.test`);
  const youth = await register(`overview-youth-${suffix}@example.test`);
  assert.equal(admin.response.status, 201, JSON.stringify(admin.payload));
  assert.equal(youth.response.status, 201, JSON.stringify(youth.payload));
  const adminToken = admin.payload.data.session.access_token;
  const youthToken = youth.payload.data.session.access_token;

  const submittedRequest = await request('/api/requests', {
    method: 'POST', token: youthToken,
    body: JSON.stringify({ title: 'Application guidance', description: 'Please help me prepare my application.', category: 'Career support' })
  });
  assert.equal(submittedRequest.response.status, 201);

  const unauthenticated = await request('/api/admin/overview');
  assert.equal(unauthenticated.response.status, 401);

  const youthResponse = await request('/api/admin/overview', { token: youthToken });
  assert.equal(youthResponse.response.status, 403);

  setRoleAsOperator(admin.payload.data.user.email, 'admin');
  const adminResponse = await request('/api/admin/overview', { token: adminToken });
  assert.equal(adminResponse.response.status, 200);
  assert.ok(adminResponse.payload.data.totals.youth >= 1);
  assert.ok(Array.isArray(adminResponse.payload.data.recent_users));
  const listedRequest = adminResponse.payload.data.recent_requests.find((item) => item.id === submittedRequest.payload.data.request.id);
  assert.equal(listedRequest.full_name, youth.payload.data.user.full_name);
  assert.equal(listedRequest.email, youth.payload.data.user.email);
  assert.equal(Object.hasOwn(adminResponse.payload.data.recent_users[0] || {}, 'password_hash'), false);

  const reviewed = await request(`/api/requests/${listedRequest.id}/review`, {
    method: 'PATCH', token: adminToken, body: JSON.stringify({ status: 'in_review' })
  });
  assert.equal(reviewed.response.status, 200);
  assert.equal(reviewed.payload.data.request.status, 'in_review');

  const candidateRequests = await request('/api/requests/mine', { token: youthToken });
  assert.equal(candidateRequests.payload.data.requests[0].status, 'in_review');
});
