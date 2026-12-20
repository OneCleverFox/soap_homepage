import {
  getTokenExpiry,
  isTokenExpired,
  safeReturnPath,
  handleUnauthorized,
  installFetchSessionGuard,
  startSessionKeepAlive,
  watchTokenExpiry
} from './session';

const makeToken = (exp) => `h.${btoa(JSON.stringify({ id: 'u1', role: 'admin', exp })).replace(/=+$/, '')}.s`;
const now = Date.now();
const expired = makeToken(Math.floor(now / 1000) - 60);
const valid = makeToken(Math.floor(now / 1000) + 3600);

const originalLocation = window.location;
let assign;

beforeEach(() => {
  localStorage.clear();
  assign = jest.fn();
  delete window.location;
  window.location = { pathname: '/admin/portfolio', search: '?kategorie=deko', assign };
});

afterAll(() => {
  window.location = originalLocation;
});

test('Ablaufzeit wird aus dem Token gelesen; Tokens ohne exp gelten als nicht abgelaufen', () => {
  expect(getTokenExpiry(valid)).toBeGreaterThan(now);
  expect(isTokenExpired(expired)).toBe(true);
  expect(isTokenExpired(valid)).toBe(false);
  expect(isTokenExpired('mock-jwt-token')).toBe(false);
});

test('Rücksprungziel erlaubt nur interne Pfade', () => {
  expect(safeReturnPath('/admin/portfolio?kategorie=deko')).toBe('/admin/portfolio?kategorie=deko');
  expect(safeReturnPath('//evil.example')).toBe('');
  expect(safeReturnPath('https://evil.example')).toBe('');
  expect(safeReturnPath('/login')).toBe('');
});

test('Abgelehntes Token meldet ab und führt mit Hinweis und Rücksprung zur Anmeldung', () => {
  localStorage.setItem('token', valid);
  localStorage.setItem('user', '{}');
  expect(handleUnauthorized(valid, 'Keine Admin-Berechtigung')).toBe(false);
  expect(localStorage.getItem('token')).toBe(valid);

  expect(handleUnauthorized(valid, 'Token ungültig')).toBe(true);
  expect(localStorage.getItem('token')).toBeNull();
  expect(localStorage.getItem('user')).toBeNull();
  expect(assign).toHaveBeenCalledWith('/login?abgelaufen=1&weiter=%2Fadmin%2Fportfolio%3Fkategorie%3Ddeko');
});

test('Direkte fetch-Aufrufe mit abgelaufenem Token führen zur Abmeldung, Login-Fehler ohne Token nicht', async () => {
  localStorage.setItem('token', expired);
  const unauthorized = { status: 401, clone: () => ({ json: async () => ({ message: 'Token ungültig' }) }) };
  window.fetch = jest.fn(async () => unauthorized);
  installFetchSessionGuard();

  await window.fetch('/api/auth/login', { method: 'POST' });
  expect(assign).not.toHaveBeenCalled();

  await window.fetch('/api/admin/portfolio', { headers: { Authorization: `Bearer ${expired}` } });
  expect(localStorage.getItem('token')).toBeNull();
  expect(assign).toHaveBeenCalledTimes(1);
});

test('Ablauf-Überwachung meldet zum Ablaufzeitpunkt ab', () => {
  jest.useFakeTimers();
  try {
    const onExpired = jest.fn();
    const stop = watchTokenExpiry(makeToken(Math.floor(Date.now() / 1000) + 2), onExpired);
    expect(onExpired).not.toHaveBeenCalled();
    jest.advanceTimersByTime(3000);
    expect(onExpired).toHaveBeenCalled();
    stop();
  } finally {
    jest.useRealTimers();
  }
});

test('Aktivität verlängert die Sitzung höchstens alle 5 Minuten; ohne Aktivität keine Verlängerung', async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const tokenWith = (iat, exp) => `h.${btoa(JSON.stringify({ id: 'admin', role: 'admin', iat, exp })).replace(/=+$/, '')}.s`;
  const jung = tokenWith(nowSec - 60, nowSec + 3540);
  const alt = tokenWith(nowSec - 600, nowSec + 3000);
  const neu = tokenWith(nowSec, nowSec + 3600);
  window.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ success: true, token: neu }) }));
  const onRefreshed = jest.fn();
  const stop = startSessionKeepAlive({ apiBase: '/api', onRefreshed });
  try {
    localStorage.setItem('token', jung);
    window.dispatchEvent(new Event('keydown'));
    await Promise.resolve();
    expect(window.fetch).not.toHaveBeenCalled();

    localStorage.setItem('token', alt);
    window.dispatchEvent(new Event('pointerdown'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(window.fetch).toHaveBeenCalledWith('/api/auth/refresh', { method: 'POST', headers: { Authorization: `Bearer ${alt}` } });
    expect(localStorage.getItem('token')).toBe(neu);
    expect(onRefreshed).toHaveBeenCalledWith(neu);
  } finally {
    stop();
  }
});
