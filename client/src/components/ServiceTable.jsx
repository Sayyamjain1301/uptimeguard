import { Link } from 'react-router-dom';
import { formatDate, formatMs, formatPercent } from '../utils/format';
import StatusBadge from './StatusBadge';

function ServiceTable({ services, uptimeById, busyId, onCheck, onDelete }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Service</th>
            <th>Status</th>
            <th>Last response</th>
            <th>Uptime (24h)</th>
            <th>Last checked</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {services.map((service) => (
            <tr key={service._id}>
              <td>
                <Link to={`/services/${service._id}`}>{service.name}</Link>
                <div className="muted small">
                  {service.url}
                  {!service.isActive && ' (paused)'}
                </div>
              </td>
              <td>
                <StatusBadge status={service.currentStatus} />
              </td>
              <td>{formatMs(service.lastResponseTimeMs)}</td>
              <td>{formatPercent(uptimeById[service._id])}</td>
              <td>{formatDate(service.lastCheckedAt)}</td>
              <td className="actions">
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={busyId === service._id}
                  onClick={() => onCheck(service)}
                >
                  {busyId === service._id ? 'Checking...' : 'Check now'}
                </button>
                <button
                  type="button"
                  className="btn btn-small btn-danger"
                  disabled={busyId === service._id}
                  onClick={() => onDelete(service)}
                >
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default ServiceTable;
