// Signed, expiring login tokens (HMAC-SHA256), so a caller cannot pretend to be another employee.
const crypto = require('crypto');

// Without AUTH_SECRET a random key is used, and a server restart signs everybody out.
const SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
const HOURS = 8;

const mac = (text) => crypto.createHmac('sha256', SECRET).update(text).digest('base64url');

function sign(id) {
  const body = `${id}.${Date.now() + HOURS * 3600000}`;
  return `${body}.${mac(body)}`;
}

// Returns the employee id, or null when the token is missing, altered or expired.
function verify(token) {
  const [id, expires, given = ''] = String(token || '').split('.');
  const a = Buffer.from(given);
  const b = Buffer.from(mac(`${id}.${expires}`));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b) || Number(expires) < Date.now()) return null;
  return Number(id);
}

module.exports = { sign, verify };
