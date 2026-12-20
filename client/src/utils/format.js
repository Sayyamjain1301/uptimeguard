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
