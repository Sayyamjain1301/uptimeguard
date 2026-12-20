import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  deleteService,
  getChecks,
  getErrorMessage,
  getIncidents,
  getService,
  getUptime,
  runCheck,
  updateService,
} from '../api/client';
import ErrorMessage from '../components/ErrorMessage';
import IncidentCard from '../components/IncidentCard';
import Loader from '../components/Loader';
import ResponseChart from '../components/ResponseChart';
import ServiceForm from '../components/ServiceForm';
import StatusBadge from '../components/StatusBadge';
import { formatDate, formatMs, formatPercent } from '../utils/format';

function ServiceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [service, setService] = useState(null);
  const [checks, setChecks] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [uptime, setUptime] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    try {
      const [svc, recent, list, stats] = await Promise.all([
        getService(id),
        getChecks(id, 50),
        getIncidents({ service: id }),
        getUptime(id, 24),
      ]);
      setService(svc);
      setChecks(recent);
      setIncidents(list);
      setUptime(stats);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCheck = async () => {
    setChecking(true);
    try {
      await runCheck(id);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setChecking(false);
    }
  };

  const handleUpdate = async (values) => {
    await updateService(id, values);
    setEditing(false);
    await load();
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${service.name}" and all its history?`)) return;
    try {
      await deleteService(id);
      navigate('/');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleIncidentUpdated = (updated) => {
    setIncidents((list) => list.map((i) => (i._id === updated._id ? updated : i)));
  };

  if (loading) return <Loader />;
  if (!service) {
    return (
      <div>
        <ErrorMessage message={error || 'Service not found'} onRetry={load} />
        <Link to="/">Back to dashboard</Link>
      </div>
    );
  }

  return (
    <div>
      <Link to="/">&larr; Back to dashboard</Link>
      <div className="page-head">
        <div>
          <h1>{service.name}</h1>
          <div className="muted">{service.url}</div>
        </div>
        <div className="actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleCheck}
            disabled={checking}
          >
            {checking ? 'Checking...' : 'Check now'}
          </button>
          <button type="button" className="btn" onClick={() => setEditing((v) => !v)}>
            {editing ? 'Cancel edit' : 'Edit'}
          </button>
          <button type="button" className="btn btn-danger" onClick={handleDelete}>
            Delete
          </button>
        </div>
      </div>

      <ErrorMessage message={error} onRetry={load} />

      {editing && (
        <section className="panel">
          <h2>Edit service</h2>
          <ServiceForm
            initialValues={service}
            submitLabel="Save changes"
            onSubmit={handleUpdate}
            onCancel={() => setEditing(false)}
          />
        </section>
      )}

      <div className="cards">
        <div className="card">
          <StatusBadge status={service.currentStatus} />
          <div className="card-label">Current status</div>
        </div>
        <div className="card">
          <div className="card-value">{formatPercent(uptime?.uptimePercent)}</div>
          <div className="card-label">Uptime (24h)</div>
        </div>
        <div className="card">
          <div className="card-value">{formatMs(uptime?.avgResponseTimeMs)}</div>
          <div className="card-label">Avg response (24h)</div>
        </div>
        <div className="card">
          <div className="card-value small-value">
            {formatDate(service.lastCheckedAt)}
          </div>
          <div className="card-label">Last checked</div>
        </div>
      </div>

      <section className="panel">
        <h2>Response time</h2>
        <ResponseChart checks={checks} />
      </section>

      <section className="panel">
        <h2>Incidents</h2>
        {incidents.length === 0 ? (
          <p className="empty">No incidents for this service.</p>
        ) : (
          incidents.map((incident) => (
            <IncidentCard
              key={incident._id}
              incident={incident}
              onUpdated={handleIncidentUpdated}
            />
          ))
        )}
      </section>

      <section className="panel">
        <h2>Recent checks</h2>
        {checks.length === 0 ? (
          <p className="empty">No checks recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Status</th>
                  <th>HTTP code</th>
                  <th>Response</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {checks.map((check) => (
                  <tr key={check._id}>
                    <td>{formatDate(check.checkedAt)}</td>
                    <td>
                      <StatusBadge status={check.status} />
                    </td>
                    <td>{check.statusCode ?? '-'}</td>
                    <td>{formatMs(check.responseTimeMs)}</td>
                    <td className="small">{check.error || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default ServiceDetail;
