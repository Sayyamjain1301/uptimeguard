import axios from 'axios';

const TOKEN_KEY = 'uptimeguard_token';

export const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const http = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
});

// ----- Login token handling -----
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (handler) => {
  onUnauthorized = handler;
};

http.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// An expired or invalid token on a protected call logs the user out.
http.interceptors.response.use(
  (response) => response,
  (error) => {
    const isAuthCall = error.config?.url?.startsWith('/auth/');
    if (error.response?.status === 401 && !isAuthCall) onUnauthorized();
    return Promise.reject(error);
  }
);

// The API wraps every success response as { success, data, meta? }.
const unwrap = (request) => request.then((res) => res.data.data);
const unwrapPaged = (request) =>
  request.then((res) => ({ data: res.data.data, meta: res.data.meta }));

// ----- Auth -----
export const registerUser = (body) => unwrap(http.post('/auth/register', body));
export const loginUser = (body) => unwrap(http.post('/auth/login', body));
export const getMe = () => unwrap(http.get('/auth/me'));
export const updateProfile = (body) => unwrap(http.put('/auth/me', body));
export const changePassword = (body) => unwrap(http.put('/auth/password', body));
export const deleteAccount = (password) =>
  unwrap(http.delete('/auth/me', { data: { password } }));

// ----- Services -----
export const getServices = (params) => unwrapPaged(http.get('/services', { params }));
export const getService = (id) => unwrap(http.get(`/services/${id}`));
export const createService = (body) => unwrap(http.post('/services', body));
export const updateService = (id, body) => unwrap(http.put(`/services/${id}`, body));
export const deleteService = (id) => unwrap(http.delete(`/services/${id}`));
export const runCheck = (id) => unwrap(http.post(`/services/${id}/check`));
export const getChecks = (id, limit = 50) =>
  unwrap(http.get(`/services/${id}/checks`, { params: { limit } }));
export const getUptime = (id, hours = 24) =>
  unwrap(http.get(`/services/${id}/uptime`, { params: { hours } }));
export const getUptimeHistory = (id, days = 30) =>
  unwrap(http.get(`/services/${id}/uptime-history`, { params: { days } }));

export const getChecksPage = (id, params) =>
  unwrapPaged(http.get(`/services/${id}/checks`, { params }));
export const bulkServices = (action, ids) =>
  unwrap(http.post('/services/bulk', { action, ids }));
export const exportServices = () => unwrap(http.get('/services/export'));
export const importServices = (services) =>
  unwrap(http.post('/services/import', { services }));
export const snoozeService = (id, minutes) =>
  unwrap(http.post(`/services/${id}/snooze`, { minutes }));
export const exportMyData = () => unwrap(http.get('/auth/me/export'));
export const startTwoFactor = () => unwrap(http.post('/auth/2fa/setup'));
export const enableTwoFactor = (code) => unwrap(http.post('/auth/2fa/enable', { code }));
export const disableTwoFactor = (password, code) =>
  unwrap(http.post('/auth/2fa/disable', { password, code }));
export const sendDigestNow = () => unwrap(http.post('/auth/digest/send'));
export const getPublicIncident = (slug, id) =>
  unwrap(http.get(`/public/status/${slug}/incidents/${id}`));
export const badgeUrl = (slug) => `${API_BASE}/public/status/${slug}/badge.svg`;
export const bulkTag = (action, ids, tag) =>
  unwrap(http.post('/services/bulk', { action, ids, tag }));
export const getTags = () => unwrap(http.get('/services/tags'));
export const testAlert = (id) => unwrap(http.post(`/services/${id}/test-alert`));

// ----- Incidents, dashboard, public page -----
export const getIncidents = (params) => unwrapPaged(http.get('/incidents', { params }));
export const addIncidentNote = (id, text) =>
  unwrap(http.post(`/incidents/${id}/notes`, { text }));
export const addIncidentUpdate = (id, body) =>
  unwrap(http.post(`/incidents/${id}/updates`, body));
export const acknowledgeIncident = (id) =>
  unwrap(http.post(`/incidents/${id}/acknowledge`));
export const setPostmortem = (id, text) =>
  unwrap(http.put(`/incidents/${id}/postmortem`, { text }));
export const rssUrl = (slug) => `${API_BASE}/public/status/${slug}/rss`;
export const getSummary = () => unwrap(http.get('/dashboard/summary'));
export const getPublicStatus = (slug) => unwrap(http.get(`/public/status/${slug}`));

// ----- Maintenance, reports, API keys -----
export const getMaintenance = () => unwrap(http.get('/maintenance'));
export const createMaintenance = (body) => unwrap(http.post('/maintenance', body));
export const deleteMaintenance = (id) => unwrap(http.delete(`/maintenance/${id}`));
export const getReport = (days) => unwrap(http.get('/reports', { params: { days } }));
export const downloadCsv = (type, days) =>
  http
    .get('/reports/export', { params: { type, days }, responseType: 'blob' })
    .then((res) => res.data);
export const getApiKeys = () => unwrap(http.get('/api-keys'));
export const createApiKey = (name, scope = 'write') =>
  unwrap(http.post('/api-keys', { name, scope }));
export const deleteApiKey = (id) => unwrap(http.delete(`/api-keys/${id}`));

// ----- Activity, subscribers, public subscribe pages -----
export const getAudit = (params) => unwrapPaged(http.get('/audit', { params }));
export const getSubscribers = () => unwrap(http.get('/subscribers'));
export const deleteSubscriber = (id) => unwrap(http.delete(`/subscribers/${id}`));
export const subscribeToStatus = (slug, email) =>
  unwrap(http.post(`/public/status/${slug}/subscribe`, { email }));
export const confirmSubscription = (token) =>
  unwrap(http.post(`/public/subscribe/confirm/${token}`));
export const unsubscribe = (token) => unwrap(http.post(`/public/unsubscribe/${token}`));

// ----- Error helpers -----
// Turns any axios error into a message a user can read.
export const getErrorMessage = (err) => {
  if (err.response?.data?.message) return err.response.data.message;
  if (err.request) return 'Cannot reach the server. Is the API running?';
  return err.message || 'Something went wrong';
};

// Converts the API's errors array into { fieldName: message } for forms.
export const getFieldErrors = (err) =>
  Object.fromEntries((err.response?.data?.errors || []).map((e) => [e.field, e.message]));
