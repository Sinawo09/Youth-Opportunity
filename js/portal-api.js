(function () {
  const API_BASE = typeof window.API_BASE_URL === 'string' && window.API_BASE_URL.trim()
    ? window.API_BASE_URL.trim().replace(/\/+$/, '')
    : null;
  const SESSION_KEY = 'yopAuthSession';
  const LEGACY_SESSION_KEY = 'yopSqliteAuthSession';
  let refreshPromise = null;

  function getSession() {
    try {
      const current = sessionStorage.getItem(SESSION_KEY);
      if (current) return JSON.parse(current);
      const legacy = sessionStorage.getItem(LEGACY_SESSION_KEY);
      if (!legacy) return null;
      sessionStorage.setItem(SESSION_KEY, legacy);
      sessionStorage.removeItem(LEGACY_SESSION_KEY);
      return JSON.parse(legacy);
    } catch {
      return null;
    }
  }

  function saveSession(session) {
    if (typeof session?.access_token === 'string'
      && session.access_token.length > 0
      && typeof session.refresh_token === 'string'
      && session.refresh_token.length >= 20) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      sessionStorage.removeItem(LEGACY_SESSION_KEY);
    }
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(LEGACY_SESSION_KEY);
  }

  function expiredSessionError() {
    const error = new Error('Your session has expired. Please sign in again.');
    error.status = 401;
    error.code = 'SESSION_EXPIRED';
    return error;
  }

  function refreshSession(refreshToken) {
    if (!refreshPromise) {
      refreshPromise = request('/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refresh_token: refreshToken })
      }, false).then((result) => {
        if (!result.session?.access_token || typeof result.session.refresh_token !== 'string'
          || result.session.refresh_token.length < 20) {
          throw expiredSessionError();
        }
        saveSession(result.session);
        return result;
      }).catch(() => {
        clearSession();
        throw expiredSessionError();
      }).finally(() => {
        refreshPromise = null;
      });
    }
    return refreshPromise;
  }

  async function request(path, options = {}, mayRefresh = true) {
    if (!API_BASE) {
      const error = new Error('The production API is not configured. Deploy the backend, then set window.YOP_API_BASE_URL to its HTTPS base URL before loading portal-api.js.');
      error.code = 'API_NOT_CONFIGURED';
      throw error;
    }
    const session = getSession();
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`);

    let response;
    try {
      response = await fetch(`${API_BASE}${path}`, { ...options, headers });
    } catch {
      throw new Error(`Network or CORS failure calling ${API_BASE}${path} from ${window.location.origin}. Check that the backend is running and FRONTEND_ORIGIN allows this origin.`);
    }
    const payload = await response.json().catch(() => ({}));

    const canRefresh = !['/auth/login', '/auth/register', '/auth/refresh'].includes(path);
    if (response.status === 401 && mayRefresh && canRefresh) {
      const latestSession = getSession();
      if (latestSession?.access_token && (latestSession.access_token !== session?.access_token
        || latestSession.refresh_token !== session?.refresh_token)) {
        return request(path, options, false);
      }
      if (typeof session?.refresh_token !== 'string' || session.refresh_token.length < 20) {
        clearSession();
        throw expiredSessionError();
      }
      await refreshSession(session.refresh_token);
      return request(path, options, false);
    }

    if (!response.ok) {
      const details = payload.error?.details || [];
      const message = details.length
        ? details.map((item) => typeof item === 'string'
          ? item
          : item.field ? `${item.field}: ${item.message}` : item.message || '')
          .filter(Boolean)
          .join(' ')
        : payload.error?.message || `The API request failed with HTTP ${response.status}.`;
      const error = new Error(message);
      error.status = response.status;
      error.code = payload.error?.code;
      throw error;
    }
    return payload.data;
  }

  window.PortalApi = { clearSession, getSession, request, saveSession };
})();