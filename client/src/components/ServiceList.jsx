import { Link } from 'react-router-dom';
import { CopyPlus, Play, Trash2 } from 'lucide-react';
import { averageUptime, formatMs, formatPercent, formatRelative } from '../utils/format';
import SslBadge from './SslBadge';
import StatusBadge from './StatusBadge';
import UptimeBar from './UptimeBar';

function ServiceList({
  services,
  historyById,
  busyId,
  selected = [],
  onToggle,
  onToggleAll,
  onCheck,
  onClone,
  onDelete,
}) {
  const allSelected =
    services.length > 0 && services.every((s) => selected.includes(s._id));
  return (
    <div className="service-list">
      <div className="service-row head">
        <span className="select-name">
          <input
            type="checkbox"
            aria-label="Select all services on this page"
            checked={allSelected}
            onChange={onToggleAll}
          />
          Service
        </span>
        <span>Status</span>
        <span>Uptime (30 days)</span>
        <span>Response</span>
        <span>Checked</span>
        <span />
      </div>
      {services.map((service) => {
        const days = historyById[service._id];
        const busy = busyId === service._id;
        return (
          <div className="service-row" key={service._id}>
            <div className="select-name">
              <input
                type="checkbox"
                aria-label={`Select ${service.name}`}
                checked={selected.includes(service._id)}
                onChange={() => onToggle(service._id)}
              />
              <div className="cell-stack">
                <Link className="service-name" to={`/services/${service._id}`}>
                  {service.name}
                </Link>
                <div className="service-url">
                  {service.type === 'heartbeat' ? 'Heartbeat (cron job)' : service.url}
                  {!service.isActive && ' (paused)'}
                </div>
                {(service.type !== 'http' || service.tags?.length > 0) && (
                  <div className="chip-row">
                    {service.type !== 'http' && (
                      <span className="chip">{service.type}</span>
                    )}
                    {(service.tags || []).map((tag) => (
                      <span key={tag} className="chip">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="row">
              <StatusBadge status={service.currentStatus} />
              {service.underMaintenance && (
                <span className="badge badge-warn">Maintenance</span>
              )}
              {service.lastCheckSlow && !service.underMaintenance && (
                <span className="badge badge-warn">Slow</span>
              )}
            </div>
            <div className="uptime-cell">
              {days ? (
                <UptimeBar days={days} compact />
              ) : (
                <div className="muted small">...</div>
              )}
              <span className="small muted mono">
                {days ? formatPercent(averageUptime(days)) : ''}
              </span>
            </div>
            <div className="mono">{formatMs(service.lastResponseTimeMs)}</div>
            <div className="small muted">
              {formatRelative(service.lastCheckedAt)}
              <div>
                <SslBadge expiresAt={service.sslExpiresAt} />
              </div>
            </div>
            <div className="row-actions">
              <button
                type="button"
                className="btn btn-small btn-icon"
                aria-label={`Check ${service.name} now`}
                title="Check now"
                disabled={busy}
                onClick={() => onCheck(service)}
              >
                <Play size={15} />
              </button>
              <button
                type="button"
                className="btn btn-small btn-icon"
                aria-label={`Duplicate ${service.name}`}
                title="Duplicate"
                onClick={() => onClone(service)}
              >
                <CopyPlus size={15} />
              </button>
              <button
                type="button"
                className="btn btn-small btn-icon btn-danger"
                aria-label={`Delete ${service.name}`}
                title="Delete"
                disabled={busy}
                onClick={() => onDelete(service)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default ServiceList;
