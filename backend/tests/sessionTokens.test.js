const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const { signSessionToken, refreshSessionToken, SESSION_MAX_MS } = require('../src/services/sessionTokens');

const lifetimeSeconds = (token) => { const { iat, exp } = jwt.decode(token); return exp - iat; };

test('Admin-Tokens gelten 1 Stunde, Kunden-Tokens 24 Stunden', () => {
  assert.equal(lifetimeSeconds(signSessionToken({ id: 'admin', role: 'admin' })), 3600);
  assert.equal(lifetimeSeconds(signSessionToken({ id: 'k1', rolle: 'kunde' })), 24 * 3600);
});

test('Verlängerung behält den Sitzungsbeginn und endet nach der Höchstdauer', () => {
  const start = Date.now() - 60 * 60 * 1000;
  const decoded = jwt.decode(signSessionToken({ id: 'admin', role: 'admin' }, { sessionStart: start }));
  const renewed = jwt.decode(refreshSessionToken(decoded));
  assert.equal(renewed.sessionStart, start);
  assert.equal(renewed.role, 'admin');
  assert.equal(renewed.exp - renewed.iat, 3600);
  assert.equal(refreshSessionToken(decoded, start + SESSION_MAX_MS), null);
});

test('POST /auth/refresh liefert ein neues Token, nach der Höchstdauer 401', async () => {
  const app = express();
  app.use('/auth', require('../src/routes/auth'));
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const url = `http://127.0.0.1:${server.address().port}/auth/refresh`;
  try {
    const fresh = signSessionToken({ id: 'admin', role: 'admin' });
    const ok = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${fresh}` } });
    assert.equal(ok.status, 200);
    assert.ok(jwt.verify((await ok.json()).token, process.env.JWT_SECRET));

    const old = signSessionToken({ id: 'admin', role: 'admin' }, { sessionStart: Date.now() - SESSION_MAX_MS - 1000 });
    const expired = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${old}` } });
    assert.equal(expired.status, 401);
    assert.match((await expired.json()).message, /Token/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
