// Database connection: one shared pool for the whole application.
require('dotenv').config();
const { Pool } = require('pg');

const ssl = process.env.PGSSLMODE === 'require'
  ? { rejectUnauthorized: true }
  : undefined;
const connection = process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL, ...(ssl ? { ssl } : {}) }
  : {
      host: process.env.PGHOST || 'localhost',
      port: Number(process.env.PGPORT || 5432),
      database: process.env.PGDATABASE || 'procure_to_stock',
      user: process.env.PGUSER || 'postgres',
      password: process.env.PGPASSWORD || 'postgres',
      ...(ssl ? { ssl } : {}),
    };

const pool = new Pool({ ...connection, max: 10 });

// Runs one named query from queries.js with bound parameters ($1, $2, ...).
// Values are never pasted into the SQL text, so SQL injection is not possible.
async function run(query, params = []) {
  const result = await pool.query(query.sql, params);
  return result.rows;
}

module.exports = { pool, run };
