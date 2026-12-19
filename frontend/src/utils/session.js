// Zentrale Sitzungsverwaltung: erkennt abgelaufene bzw. ungültige Anmelde-Tokens und meldet dann
// sauber ab (Speicher leeren, zur Anmeldeseite mit Hinweis und Rücksprungziel).

export const SESSION_EXPIRED_PARAM = 'abgelaufen';
export const RETURN_TO_PARAM = 'weiter';

// Liest die Ablaufzeit (ms) aus dem JWT; ohne lesbares "exp" läuft das Token aus Sicht des Frontends nicht ab.
export const getTokenExpiry = (token) => {
  try {
    const payload = String(token || '').split('.')[1];
    if (!payload) return null;
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return Number.isFinite(json.exp) ? json.exp * 1000 : null;
  } catch {
    return null;
  }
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
