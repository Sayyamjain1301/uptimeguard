import { Lock } from 'lucide-react';
import { daysUntil } from '../utils/format';

function SslBadge({ expiresAt }) {
  const days = daysUntil(expiresAt);
  if (days === null) return null;
  const tone = days <= 7 ? 'badge-down' : days <= 30 ? 'badge-warn' : 'badge-up';
  const label = days < 0 ? 'SSL expired' : `SSL ${days}d`;
  return (
    <span
      className={`badge ${tone}`}
      title={`Certificate expires ${new Date(expiresAt).toLocaleDateString()}`}
    >
      <Lock size={12} /> {label}
    </span>
  );
}

export default SslBadge;
