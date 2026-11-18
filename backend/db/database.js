const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { AsyncLocalStorage } = require('node:async_hooks');
const mysql = require('mysql2/promise');

if (process.env.NODE_ENV === 'test') {
  module.exports = require('./sqliteDatabase');
} else {
  const mysqlUrl = process.env.MYSQL_URL ? new URL(process.env.MYSQL_URL) : null;
  const ssl = process.env.MYSQL_SSL === 'true'
    ? { rejectUnauthorized: true, ...(process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : {}) }
    : undefined;
  const pool = mysql.createPool({
    host: mysqlUrl?.hostname || process.env.MYSQL_HOST,
    port: Number(mysqlUrl?.port || process.env.MYSQL_PORT || 3306),
    user: mysqlUrl ? decodeURIComponent(mysqlUrl.username) : process.env.MYSQL_USER,
    password: mysqlUrl ? decodeURIComponent(mysqlUrl.password) : process.env.MYSQL_PASSWORD,
    database: mysqlUrl ? decodeURIComponent(mysqlUrl.pathname.replace(/^\//, '')) : process.env.MYSQL_DATABASE,
    waitForConnections: true,
    connectionLimit: Number(process.env.MYSQL_CONNECTION_LIMIT || 10),
    namedPlaceholders: true,
    ssl
  });
  const transactionContext = new AsyncLocalStorage();

  function statement(sql) {
    const compatibleSql = sql.replace(/@([A-Za-z_][A-Za-z0-9_]*)/g, ':$1');
    async function execute(args) {
      const values = args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])
        ? args[0]
        : args;
      const connection = transactionContext.getStore() || pool;
      return connection.execute(compatibleSql, values);
    }
    return {
      async get(...args) {
        const [rows] = await execute(args);
        return rows[0];
      },
      async all(...args) {
        const [rows] = await execute(args);
        return rows;
      },
      async run(...args) {
        const [result] = await execute(args);
        return { changes: result.affectedRows, lastInsertRowid: result.insertId };
      }
    };
  }

  const db = {
    prepare: statement,
    async transaction(callback) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const result = await transactionContext.run(connection, callback);
        await connection.commit();
        return result;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    },
    close: () => pool.end()
  };

  function transaction(callback) {
    return db.transaction(callback);
  }

  async function initialize() {
    if (!process.env.MYSQL_URL && (!process.env.MYSQL_HOST || !process.env.MYSQL_USER || !process.env.MYSQL_DATABASE)) {
      throw new Error('Set MYSQL_URL or MYSQL_HOST, MYSQL_USER, and MYSQL_DATABASE before starting the MySQL backend.');
    }
    await pool.query('SELECT 1');
    const schema = fs.readFileSync(path.join(__dirname, 'schema.mysql.sql'), 'utf8');
    for (const sql of schema.split(';').map((part) => part.trim()).filter(Boolean)) await pool.query(sql);
    await pool.query(`
      UPDATE opportunities
      SET is_published = 0, publication_status = 'archived', archive_reason = 'expired'
      WHERE publication_status = 'published' AND deadline_status = 'confirmed'
        AND DATE(application_deadline) < CURRENT_DATE()
    `);
  }

  db.ready = initialize();

  function now() {
    return new Date().toISOString();
  }

  function newId() {
    return crypto.randomUUID();
  }

  function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  async function setRoleAsOperator(email, role, assignedEmail = email) {
    if (!['youth', 'staff', 'admin'].includes(role)) throw new Error('Role must be youth, staff, or admin.');
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedAssignedEmail = assignedEmail.trim().toLowerCase();
    if (role === 'staff' && !/@teammember\.co\.za$/i.test(normalizedAssignedEmail)) {
      throw new Error('Support staff accounts must use an @teammember.co.za email address.');
    }
    if (role !== 'staff' && normalizedAssignedEmail !== normalizedEmail) {
      throw new Error('Only support staff provisioning can change an account email.');
    }
    return db.transaction(async () => {
      return statement('UPDATE profiles SET email = ?, role = ? WHERE LOWER(email) = LOWER(?)')
        .run(normalizedAssignedEmail, role, normalizedEmail);
    });
  }

  module.exports = { db, hashToken, newId, now, setRoleAsOperator, transaction };
}