export const formatDate = (value) => (value ? new Date(value).toLocaleString() : '-');

export const formatMs = (value) =>
  value === null || value === undefined ? '-' : `${value} ms`;

export const formatPercent = (value) =>
  value === null || value === undefined ? '-' : `${value}%`;

export const formatDuration = (seconds) => {
  if (seconds === null || seconds === undefined) return '-';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
};

// "just now", "5m ago", "3h ago", "2d ago"
export const formatRelative = (value, now = Date.now()) => {
  if (!value) return 'never';
  const seconds = Math.max(0, Math.round((now - new Date(value).getTime()) / 1000));
  if (seconds < 45) return 'just now';
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  return `${Math.round(seconds / 86400)}d ago`;
};

// Days until a certificate expires (negative when already expired). null when unknown.
export const daysUntil = (value, now = Date.now()) =>
  value ? Math.ceil((new Date(value).getTime() - now) / 86400000) : null;

// Average uptime over days that have data. null when no day has checks.
export const averageUptime = (days) => {
  const total = days.reduce((sum, day) => sum + day.total, 0);
  if (total === 0) return null;
  const up = days.reduce((sum, day) => sum + day.up, 0);
  return Math.round((up / total) * 10000) / 100;
};
