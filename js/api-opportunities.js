(function () {
  const API_BASE = typeof window.API_BASE_URL === 'string' && window.API_BASE_URL.trim()
    ? window.API_BASE_URL.trim().replace(/\/+$/, '')
    : null;

  async function loadOpportunities() {
    if (!API_BASE) {
      throw new Error('The production API is not configured. Deploy the backend, then set window.YOP_API_BASE_URL to its HTTPS base URL before loading api-opportunities.js.');
    }
    const includeExpired = new URLSearchParams(window.location.search).get('closing') === 'expired'
      || window.location.pathname.endsWith('saved-opportunities.html');
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    let response;
    try {
      response = await fetch(`${API_BASE}/opportunities${includeExpired ? '?include_expired=true' : ''}`, { signal: controller.signal });
    } catch (error) {
      const reason = error.name === 'AbortError' ? 'The request timed out' : 'Could not connect';
      throw new Error(`${reason} to ${API_BASE}/opportunities from ${window.location.origin}. Confirm the backend is running; if it is, check that this origin is allowed by CORS.`);
    } finally {
      window.clearTimeout(timeout);
    }
    const payload = await response.json().catch(() => ({}));
    const apiError = payload && typeof payload === 'object' ? payload.error?.message : '';
    if (!response.ok) throw new Error(apiError || `The opportunities request failed with HTTP ${response.status}.`);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)
      || payload.success !== true || !payload.data || typeof payload.data !== 'object') {
      throw new Error('The API returned an invalid opportunities response.');
    }
    const records = payload.data.opportunities;
    if (!Array.isArray(records)) throw new Error('The API returned an invalid opportunities response.');
    if (payload.data.total !== undefined && (!Number.isInteger(payload.data.total) || payload.data.total < 0)) {
      throw new Error('The API returned an invalid opportunities total.');
    }
    setOpportunityRows(records, payload.data.total ?? records.length);
  }

  loadOpportunities().catch((error) => {
    console.error('Opportunities could not be loaded.', error);
    setOpportunityError(error.message || 'Opportunities could not be loaded.');
  });
})();
