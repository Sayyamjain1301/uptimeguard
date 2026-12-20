const LABELS = {
  UP: 'Up',
  DOWN: 'Down',
  UNKNOWN: 'Unknown',
  OPEN: 'Open',
  RESOLVED: 'Resolved',
};

function StatusBadge({ status }) {
  const label = LABELS[status] || status;
  return <span className={`badge badge-${String(status).toLowerCase()}`}>{label}</span>;
}

export default StatusBadge;
