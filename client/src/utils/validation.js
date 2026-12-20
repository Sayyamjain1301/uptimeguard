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

const TCP_TARGET = /^tcp:\/\/[^:/\s]+:(\d{1,5})$/;
const TAG = /^[a-z0-9][a-z0-9 _-]{1,19}$/i;

// "Name: value" per line -> [{ name, value }]. Returns { headers, error }.
export const parseHeaders = (text) => {
  const lines = (text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 5) return { headers: [], error: 'Use at most 5 headers' };
  const headers = [];
  for (const line of lines) {
    const index = line.indexOf(':');
    const name = index > 0 ? line.slice(0, index).trim() : '';
    if (!/^[A-Za-z0-9-]{1,60}$/.test(name)) {
      return { headers: [], error: `"${line}" is not in the form Name: value` };
    }
    headers.push({ name, value: line.slice(index + 1).trim() });
  }
  return { headers, error: null };
};

// "prod, api" -> ['prod', 'api'] (lower case, no duplicates, no empty entries)
export const parseTags = (text) => [
  ...new Set(
    (text || '')
      .split(',')
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean)
  ),
];

// Mirrors the server rules so users get instant feedback. The server stays the source of truth.
export const validateService = (values) => {
  const errors = {};
  const type = values.type || 'http';
  const name = values.name.trim();
  if (name.length < 2 || name.length > 60) errors.name = 'Name must be 2-60 characters';
  if (type === 'http' && !isHttpUrl(values.url.trim())) {
    errors.url = 'Enter a valid http or https URL';
  }
  if (type === 'tcp') {
    const match = TCP_TARGET.exec(values.url.trim());
    if (!match || Number(match[1]) < 1 || Number(match[1]) > 65535) {
      errors.url = 'Use the form tcp://host:port';
    }
  }
  if (!INTERVALS.includes(Number(values.intervalMinutes))) {
    errors.intervalMinutes = 'Choose a valid interval';
  }
  const status = Number(values.expectedStatus);
  if (type === 'http' && (!Number.isInteger(status) || status < 100 || status > 599)) {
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

  if (type === 'http') {
    const headerError = parseHeaders(values.headersText).error;
    if (headerError) errors.headersText = headerError;
    if (values.keywordMode && !values.keyword.trim())
      errors.keyword = 'Enter the keyword to look for';
    if (values.keywordMode && values.method === 'HEAD') {
      errors.keywordMode = 'Keyword checks need the GET or POST method';
    }
    const slow = values.slowThresholdMs;
    if (slow !== '' && slow !== null && slow !== undefined) {
      const ms = Number(slow);
      if (!Number.isInteger(ms) || ms < 50 || ms > 60000) {
        errors.slowThresholdMs = 'Enter 50 to 60000 ms, or leave empty';
      }
    }
  }
  const escalation = Number(values.escalationMinutes || 0);
  if (!Number.isInteger(escalation) || escalation < 0 || escalation > 240) {
    errors.escalationMinutes = 'Enter 0 (off) to 240 minutes';
  } else if (
    escalation > 0 &&
    !values.escalationWebhookUrl?.trim() &&
    !values.escalationEmail?.trim()
  ) {
    errors.escalationMinutes = 'Add an escalation webhook or email first';
  }
  const escEmail = (values.escalationEmail || '').trim();
  if (escEmail && !EMAIL.test(escEmail)) errors.escalationEmail = 'Enter a valid email';
  const escHook = (values.escalationWebhookUrl || '').trim();
  if (escHook && !isHttpUrl(escHook))
    errors.escalationWebhookUrl = 'Enter a valid http or https URL';
  const reminder = Number(values.reminderMinutes || 0);
  if (
    reminder !== 0 &&
    (!Number.isInteger(reminder) || reminder < 5 || reminder > 1440)
  ) {
    errors.reminderMinutes = 'Choose off or every 5 to 1440 minutes';
  }
  const sla = values.slaTargetPercent;
  if (sla !== '' && sla !== null && sla !== undefined) {
    const target = Number(sla);
    if (Number.isNaN(target) || target < 90 || target > 100) {
      errors.slaTargetPercent = 'Enter 90 to 100, or leave empty';
    }
  }
  const tags = parseTags(values.tagsText);
  if (tags.length > 5) errors.tagsText = 'Use at most 5 tags';
  else if (tags.some((tag) => !TAG.test(tag))) {
    errors.tagsText =
      'Tags are 2-20 characters: letters, digits, spaces, dashes or underscores';
  }
  return errors;
};

export const validatePasswordChange = (values) => {
  const errors = {};
  if (!values.currentPassword) errors.currentPassword = 'Enter your current password';
  if (values.newPassword.length < 8)
    errors.newPassword = 'Password must be at least 8 characters';
  else if (values.newPassword === values.currentPassword) {
    errors.newPassword = 'Choose a different password';
  }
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
