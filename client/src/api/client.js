import axios from 'axios';

const http = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 15000,
});

// The API wraps every success response as { success, data }.
const unwrap = (request) => request.then((res) => res.data.data);

export const getServices = (params) => unwrap(http.get('/services', { params }));
export const getService = (id) => unwrap(http.get(`/services/${id}`));
export const createService = (body) => unwrap(http.post('/services', body));
export const updateService = (id, body) => unwrap(http.put(`/services/${id}`, body));
export const deleteService = (id) => unwrap(http.delete(`/services/${id}`));
export const runCheck = (id) => unwrap(http.post(`/services/${id}/check`));
export const getChecks = (id, limit = 50) =>
  unwrap(http.get(`/services/${id}/checks`, { params: { limit } }));
export const getUptime = (id, hours = 24) =>
  unwrap(http.get(`/services/${id}/uptime`, { params: { hours } }));
export const getIncidents = (params) => unwrap(http.get('/incidents', { params }));
export const addIncidentNote = (id, text) =>
  unwrap(http.post(`/incidents/${id}/notes`, { text }));
export const getSummary = () => unwrap(http.get('/dashboard/summary'));

// Turns any axios error into a message a user can read.
export const getErrorMessage = (err) => {
  if (err.response?.data?.message) return err.response.data.message;
  if (err.request) return 'Cannot reach the server. Is the API running?';
  return err.message || 'Something went wrong';
};

// Converts the API's errors array into { fieldName: message } for forms.
export const getFieldErrors = (err) =>
  Object.fromEntries((err.response?.data?.errors || []).map((e) => [e.field, e.message]));
