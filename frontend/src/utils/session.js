// Zentrale Sitzungsverwaltung: erkennt abgelaufene bzw. ungültige Anmelde-Tokens und meldet dann
// sauber ab (Speicher leeren, zur Anmeldeseite mit Hinweis und Rücksprungziel).

export const SESSION_EXPIRED_PARAM = 'abgelaufen';
export const RETURN_TO_PARAM = 'weiter';

const decodePayload = (token) => {
  try {
    const payload = String(token || '').split('.')[1];
    return payload ? JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) : null;
  } catch {
    return null;
  }
};

// Liest die Ablaufzeit (ms) aus dem JWT; ohne lesbares "exp" läuft das Token aus Sicht des Frontends nicht ab.
export const getTokenExpiry = (token) => {
  const exp = decodePayload(token)?.exp;
  return Number.isFinite(exp) ? exp * 1000 : null;
};

export const getTokenIssuedAt = (token) => {
  const iat = decodePayload(token)?.iat;
  return Number.isFinite(iat) ? iat * 1000 : null;
};

export const isTokenExpired = (token, now = Date.now()) => {
  const expiry = getTokenExpiry(token);
  return expiry !== null && expiry <= now;
};

// Nur interne Pfade als Rücksprungziel zulassen (kein Open Redirect).
export const safeReturnPath = (value) => {
  const path = String(value || '');
  return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/login') ? path : '';
};

// Mehrere gleichzeitige 401-Antworten lösen nur eine Weiterleitung aus, weil das Token danach fehlt.
export const expireSession = () => {
  if (!localStorage.getItem('token')) return;
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.dispatchEvent(new Event('userLoggedOut'));
  const { pathname, search } = window.location;
  if (pathname.startsWith('/login')) return;
  const params = new URLSearchParams({ [SESSION_EXPIRED_PARAM]: '1' });
  const returnTo = safeReturnPath(`${pathname}${search}`);
  if (returnTo) params.set(RETURN_TO_PARAM, returnTo);
  window.location.assign(`/login?${params.toString()}`);
};

// Reaktion auf eine 401-Antwort einer Anfrage, die mit dem aktuellen Token geschickt wurde:
// abmelden, wenn das Token abgelaufen ist oder der Server es als ungültig ablehnt.
export const handleUnauthorized = (sentToken, serverMessage = '') => {
  const current = localStorage.getItem('token');
  if (!current || (sentToken && sentToken !== current)) return false;
  if (isTokenExpired(current) || /token/i.test(String(serverMessage))) {
    expireSession();
    return true;
  }
  return false;
};

export const bearerFrom = (headers) => {
  if (!headers) return '';
  const value = typeof headers.get === 'function'
    ? headers.get('Authorization')
    : headers.Authorization || headers.authorization;
  return String(value || '').replace(/^Bearer\s+/i, '');
};

// Viele Admin-Seiten nutzen fetch direkt; dieser Wrapper erkennt dort ebenfalls abgelaufene Sitzungen.
export const installFetchSessionGuard = () => {
  if (typeof window === 'undefined' || !window.fetch || window.fetch.__sessionGuard) return;
  const originalFetch = window.fetch.bind(window);
  const guardedFetch = async (input, init) => {
    const response = await originalFetch(input, init);
    if (response.status === 401) {
      const sentToken = bearerFrom(init?.headers) || bearerFrom(input?.headers);
      if (sentToken) {
        const body = await response.clone().json().catch(() => null);
        handleUnauthorized(sentToken, body?.message);
      }
    }
    return response;
  };
  guardedFetch.__sessionGuard = true;
  window.fetch = guardedFetch;
};

// Meldet zum Ablaufzeitpunkt ab und prüft zusätzlich, sobald der Tab wieder aktiv wird
// (Timer laufen im Standby bzw. in Hintergrund-Tabs nicht zuverlässig).
export const watchTokenExpiry = (token, onExpired = expireSession) => {
  const expiry = getTokenExpiry(token);
  if (expiry === null) return () => {};
  const check = () => { if (Date.now() >= expiry) onExpired(); };
  const timer = setTimeout(check, Math.min(Math.max(expiry - Date.now(), 0), 2147483647));
  const onVisible = () => { if (document.visibilityState === 'visible') check(); };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', check);
  check();
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', check);
  };
};

// Inaktivitäts-Timeout: Bei Aktivität (Klick, Tastatur, Scrollen, Touch) wird das Token höchstens alle 5 Minuten
// verlängert. Ohne Aktivität läuft es ab (Admin: nach 1 Stunde) und watchTokenExpiry meldet ab.
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
export const REFRESH_MIN_AGE_MS = 5 * 60 * 1000;

export const startSessionKeepAlive = ({ apiBase, onRefreshed } = {}) => {
  let inFlight = false;
  const onActivity = async () => {
    const token = localStorage.getItem('token');
    const issuedAt = getTokenIssuedAt(token);
    if (!token || inFlight || isTokenExpired(token) || !issuedAt || Date.now() - issuedAt < REFRESH_MIN_AGE_MS) return;
    inFlight = true;
    try {
      const response = await window.fetch(`${apiBase}/auth/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const body = response.ok ? await response.json() : null;
      // Nur übernehmen, wenn in der Zwischenzeit niemand ab- oder neu angemeldet hat
      if (body?.token && localStorage.getItem('token') === token) {
        localStorage.setItem('token', body.token);
        if (onRefreshed) onRefreshed(body.token);
      }
    } catch (error) {
      console.warn('Sitzung konnte nicht verlängert werden:', error);
    } finally {
      inFlight = false;
    }
  };
  ACTIVITY_EVENTS.forEach((type) => window.addEventListener(type, onActivity, { passive: true }));
  return () => ACTIVITY_EVENTS.forEach((type) => window.removeEventListener(type, onActivity));
};
