// Creates (or resets) all tables, triggers, procedures, views and sample data
// by running db/procure_to_stock.sql. Usage: npm run init-db
// The database named in .env (default: procure_to_stock) must already exist:
//   createdb procure_to_stock
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'procure_to_stock.sql'), 'utf8');
  try {
    await pool.query(sql);
    console.log('Database initialised with sample data.');
  } catch (e) {
    console.error('Could not initialise the database:', e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
