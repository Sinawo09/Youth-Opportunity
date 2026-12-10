window.YOP_API_BASE_URL = window.YOP_API_BASE_URL || 'https://youth-opportunity-5.onrender.com';

(function () {
	const configuredBase = typeof window.YOP_API_BASE_URL === 'string'
		? window.YOP_API_BASE_URL.trim().replace(/\/+$/, '')
		: '';

	if (configuredBase) {
		window.API_BASE_URL = /\/api$/i.test(configuredBase) ? configuredBase : `${configuredBase}/api`;
	} else if (['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) {
		window.API_BASE_URL = 'http://localhost:5000/api';
	} else {
		window.API_BASE_URL = '';
	}
})();
