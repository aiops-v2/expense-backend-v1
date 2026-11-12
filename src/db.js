'use strict';

const mysql = require('mysql2/promise');
const config = require('./config');

// One pool for the whole process. Its size comes from DB_POOL_SIZE so the
// connection-pool saturation lessons can change it without a code change.
const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.name,
  user: config.db.user,
  password: config.db.password,
  connectionLimit: config.db.poolSize,
  waitForConnections: true,
  queueLimit: 0,
  connectTimeout: 3000, // fail fast when MySQL is down instead of hanging requests
  enableKeepAlive: true,
  timezone: 'Z',
  dateStrings: true, // DATE -> 'YYYY-MM-DD', no JS timezone shifts
  decimalNumbers: true, // DECIMAL -> number (amounts fit easily in a double)
  charset: 'utf8mb4',
});

// Store and compare every DATETIME in UTC, whatever the MySQL server's own
// timezone is, so CURRENT_TIMESTAMP defaults and UTC_TIMESTAMP() agree.
pool.pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

// Every query in the app goes through this helper, so there is one obvious
// place to add DB timing later.
async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

// Runs fn(conn) inside a transaction on a dedicated connection.
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { pool, query, withTransaction };
