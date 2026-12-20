export const INTERVALS = [1, 5, 10, 15, 30, 60];

const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Mirrors the server rules so users get instant feedback. The server stays the source of truth.
export const validateService = (values) => {
  const errors = {};
  const name = values.name.trim();
  if (name.length < 2 || name.length > 60) errors.name = 'Name must be 2-60 characters';
  if (!isHttpUrl(values.url.trim())) errors.url = 'Enter a valid http or https URL';
  if (!INTERVALS.includes(Number(values.intervalMinutes))) {
    errors.intervalMinutes = 'Choose a valid interval';
  }
  const status = Number(values.expectedStatus);
  if (!Number.isInteger(status) || status < 100 || status > 599) {
    errors.expectedStatus = 'Expected status must be between 100 and 599';
  }
  const timeout = Number(values.timeoutSeconds);
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 30) {
    errors.timeoutSeconds = 'Timeout must be between 1 and 30 seconds';
  }
  const threshold = Number(values.failureThreshold);
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 5) {
    errors.failureThreshold = 'Choose between 1 and 5';
  }
  const email = (values.alertEmail || '').trim();
  if (email && !EMAIL.test(email)) errors.alertEmail = 'Enter a valid email';
  const webhook = (values.alertWebhookUrl || '').trim();
  if (webhook && !isHttpUrl(webhook))
    errors.alertWebhookUrl = 'Enter a valid http or https URL';
  return errors;
};

export const validateAuth = (values, { needsName }) => {
  const errors = {};
  if (needsName && values.name.trim().length < 2)
    errors.name = 'Name must be at least 2 characters';
  if (!EMAIL.test(values.email.trim())) errors.email = 'Enter a valid email';
  if (values.password.length < 8)
    errors.password = 'Password must be at least 8 characters';
  return errors;
};
