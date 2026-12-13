// Default runtime config (local `npm run dev`). Overridden in Kubernetes by a ConfigMap mounted at /config.js.
window.__APP_CONFIG__ = { apiBaseUrl: 'http://localhost:3000', environment: 'local' };
