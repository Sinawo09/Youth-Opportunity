const Database = require('better-sqlite3');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const defaultPath = path.join(__dirname, '..', 'data', 'portal.sqlite');
const databasePath = process.env.SQLITE_DB_PATH || defaultPath;
if (databasePath !== ':memory:') fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const db = new Database(databasePath);
db.pragma('foreign_keys = ON');
if (databasePath !== ':memory:') db.pragma('journal_mode = WAL');
let trustedRoleChange = false;
db.function('trusted_role_change_enabled', () => trustedRoleChange ? 1 : 0);
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
const opportunityColumns = new Set(db.pragma('table_info(opportunities)').map((column) => column.name));
for (const [name, definition] of [
  ['minimum_qualification', "TEXT NOT NULL DEFAULT ''"],
  ['date_checked', 'TEXT'],
  ['verification_status', "TEXT NOT NULL DEFAULT 'draft'"],
  ['publication_status', "TEXT NOT NULL DEFAULT 'private' CHECK (publication_status IN ('private', 'published', 'archived'))"],
  ['listing_type', "TEXT CHECK (listing_type IN ('specific_opportunity', 'ongoing_programme', 'opportunity_platform'))"],
  ['deadline_status', "TEXT NOT NULL DEFAULT 'requires_verification' CHECK (deadline_status IN ('requires_verification', 'confirmed', 'no_fixed_date'))"],
  ['source_is_specific_notice', 'INTEGER NOT NULL DEFAULT 0 CHECK (source_is_specific_notice IN (0, 1))'],
  ['application_url_confirmed', 'INTEGER NOT NULL DEFAULT 0 CHECK (application_url_confirmed IN (0, 1))'],
  ['archive_reason', "TEXT CHECK (archive_reason IN ('expired', 'administrator', 'legacy'))"]
]) {
  if (!opportunityColumns.has(name)) db.exec(`ALTER TABLE opportunities ADD COLUMN ${name} ${definition}`);
}

function now() {
  return new Date().toISOString();
}

function newId() {
  return crypto.randomUUID();
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function transaction(callback) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = await callback();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  )
`);
const migrationDirectory = path.join(__dirname, 'migrations');
for (const file of fs.readdirSync(migrationDirectory).filter((name) => name.endsWith('.sql')).sort()) {
  if (db.prepare('SELECT 1 FROM schema_migrations WHERE id = ?').get(file)) continue;
  const migration = fs.readFileSync(path.join(migrationDirectory, file), 'utf8');
  const rebuildsProfiles = file === '202610270001_support_team.sql';
  if (rebuildsProfiles) db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(migration);
      db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(file, now());
    })();
  } finally {
    if (rebuildsProfiles) db.pragma('foreign_keys = ON');
  }
}
const foreignKeyErrors = db.pragma('foreign_key_check');
if (foreignKeyErrors.length) {
  throw new Error(`Database migration left ${foreignKeyErrors.length} foreign key violation(s).`);
}
db.prepare(`
  UPDATE opportunities
  SET is_published = 0, publication_status = 'archived', archive_reason = 'expired'
  WHERE publication_status = 'published' AND deadline_status = 'confirmed'
    AND date(application_deadline) < date('now')
`).run();

function setRoleAsOperator(email, role, assignedEmail = email) {
  if (!['youth', 'staff', 'admin'].includes(role)) {
    throw new Error('Role must be youth, staff, or admin.');
  }
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedAssignedEmail = assignedEmail.trim().toLowerCase();
  if (role === 'staff' && !/@teammember\.co\.za$/i.test(normalizedAssignedEmail)) {
    throw new Error('Support staff accounts must use an @teammember.co.za email address.');
  }
  if (role !== 'staff' && normalizedAssignedEmail !== normalizedEmail) {
    throw new Error('Only support staff provisioning can change an account email.');
  }
  try {
    trustedRoleChange = true;
    return db.transaction(() => db.prepare('UPDATE profiles SET email = ?, role = ? WHERE email = ? COLLATE NOCASE')
      .run(normalizedAssignedEmail, role, normalizedEmail))();
  } finally {
    trustedRoleChange = false;
  }
}

module.exports = { db, hashToken, newId, now, setRoleAsOperator, transaction };