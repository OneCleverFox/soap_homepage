const jwt = require('jsonwebtoken');

// Sitzungsdauer: Admin-Tokens laufen nach 1 Stunde Inaktivität ab (die Oberfläche verlängert sie bei Aktivität),
// Kunden-Tokens bleiben 24 Stunden gültig. Unabhängig davon endet jede Sitzung spätestens nach SESSION_MAX_HOURS.
const ADMIN_TOKEN_LIFETIME = process.env.ADMIN_SESSION_DURATION || '1h';
const CUSTOMER_TOKEN_LIFETIME = '24h';
const SESSION_MAX_MS = (Number(process.env.SESSION_MAX_HOURS) || 12) * 60 * 60 * 1000;

const secret = () => process.env.JWT_SECRET || 'fallback-secret-key';
const isAdminPayload = (payload) => (payload?.role || payload?.rolle) === 'admin';
const lifetimeFor = (payload) => (isAdminPayload(payload) ? ADMIN_TOKEN_LIFETIME : CUSTOMER_TOKEN_LIFETIME);

function signSessionToken(payload, { sessionStart = Date.now() } = {}) {
  const { iat, exp, ...claims } = payload; // eslint-disable-line no-unused-vars
  return jwt.sign({ ...claims, sessionStart }, secret(), { expiresIn: lifetimeFor(claims) });
}

// Neues Token für eine noch gültige Sitzung; null, wenn die Höchstdauer erreicht ist.
function refreshSessionToken(decoded, now = Date.now()) {
  const sessionStart = Number(decoded?.sessionStart) || (Number(decoded?.iat) || 0) * 1000;
  if (!sessionStart || now - sessionStart >= SESSION_MAX_MS) return null;
  return signSessionToken(decoded, { sessionStart });
}

module.exports = { signSessionToken, refreshSessionToken, ADMIN_TOKEN_LIFETIME, SESSION_MAX_MS };
