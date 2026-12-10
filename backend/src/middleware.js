const { run } = require('./db');
const Q = require('./queries');
const { verify } = require('./token');

// Wraps an async route so errors reach the error handler.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Identifies the logged-in employee from the signed token returned by POST /api/login.
const auth = wrap(async (req, res, next) => {
  const id = verify((req.header('authorization') || '').replace(/^Bearer /, ''));
  if (!id) return res.status(401).json({ error: 'Not logged in, or your session has expired.' });
  const rows = await run(Q.employeeById, [id]);
  if (!rows.length) return res.status(401).json({ error: 'Unknown employee.' });
  req.user = rows[0];
  next();
});

// Role guard. The database triggers enforce the same rules; this gives a clear
// 403 before a statement is even sent.
const allow = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ error: `Role '${req.user.role}' is not allowed to do this. Allowed: ${roles.join(', ')}.` });
  }
  next();
};

// Required body fields
const need = (...fields) => (req, res, next) => {
  const missing = fields.filter((f) => req.body[f] === undefined || req.body[f] === null || req.body[f] === '');
  if (missing.length) return res.status(400).json({ error: `Missing field(s): ${missing.join(', ')}` });
  next();
};

// Turns database errors into readable HTTP responses.
// RAISE EXCEPTION messages from Muzamil's triggers (code P0001) are passed to the user as they are.
function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  const code = err.code;
  if (code === 'P0001') return res.status(400).json({ error: err.message, source: 'business rule' });
  if (code === '23505') return res.status(409).json({ error: `Duplicate value: ${err.detail || err.message}` });
  if (code === '23503') return res.status(409).json({ error: `Related record problem: ${err.detail || err.message}` });
  if (code === '23514') return res.status(400).json({ error: `Value not allowed (constraint ${err.constraint}).` });
  if (code === '23502') return res.status(400).json({ error: `A required value is empty (${err.column}).` });
  if (code === '40P01' || code === '40001') {
    return res.status(409).json({ error: 'The transaction conflicted with another update. Please try again.' });
  }
  if (code === '22P02' || code === '22003' || code === '22007' || code === '22008') {
    return res.status(400).json({ error: `Invalid value: ${err.message}` });
  }
  console.error(err);
  res.status(500).json({ error: 'Server error' });
}

// Helper: 404 when an UPDATE/DELETE touched no row
const found = (rows, res, message) => {
  if (!rows.length) { res.status(404).json({ error: message }); return false; }
  return true;
};

module.exports = { wrap, auth, allow, need, errorHandler, found };
