import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Clock,
  Copy,
  CopyPlus,
  Gauge,
  Globe,
  Pencil,
  Bell,
  BellOff,
  BookOpen,
  Play,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  API_BASE,
  createService,
  deleteService,
  getChecks,
  getErrorMessage,
  getIncidents,
  getService,
  getUptime,
  getUptimeHistory,
  runCheck,
  snoozeService,
  testAlert,
  updateService,
} from '../api/client';
import CheckHistory from '../components/CheckHistory';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import ErrorMessage from '../components/ErrorMessage';
import IncidentCard from '../components/IncidentCard';
import Modal from '../components/Modal';
import ResponseChart from '../components/ResponseChart';
import ServiceForm from '../components/ServiceForm';
import { PageSkeleton } from '../components/Skeleton';
import SslBadge from '../components/SslBadge';
import StatusBadge from '../components/StatusBadge';
import UptimeBar from '../components/UptimeBar';
import { useToast } from '../context/ToastContext';
import { cloneValues } from '../utils/download';
import {
  averageUptime,
  daysUntil,
  formatDate,
  formatMs,
  formatPercent,
  formatRelative,
} from '../utils/format';

function ServiceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [service, setService] = useState(null);
  const [checks, setChecks] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [uptime, setUptime] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    try {
      const [svc, recent, list, stats, days] = await Promise.all([
        getService(id),
        getChecks(id, 50),
        getIncidents({ service: id, limit: 20 }),
        getUptime(id, 24),
        getUptimeHistory(id, 90),
      ]);
      setService(svc);
      setChecks(recent);
      setIncidents(list.data);
      setUptime(stats);
      setHistory(days);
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
      const result = await runCheck(id);
      if (result.skipped) {
        toast.error('This service is under maintenance, check skipped');
        return;
      }
      const { check } = result;
      toast[check.status === 'UP' ? 'success' : 'error'](
        check.status === 'UP' ? 'Service is up' : `Service is down: ${check.error}`
      );
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setChecking(false);
    }
  };

  const handleTestAlert = async () => {
    try {
      const results = await testAlert(id);
      results.forEach((result) => {
        const label = result.channel === 'webhook' ? 'Webhook' : 'Email';
        toast[result.ok ? 'success' : 'error'](`${label}: ${result.message}`);
      });
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleUpdate = async (values) => {
    await updateService(id, values);
    setEditing(false);
    toast.success('Changes saved');
    await load();
  };

  const handleSnooze = async (event) => {
    const minutes = Number(event.target.value);
    event.target.value = '';
    if (Number.isNaN(minutes)) return;
    try {
      setService({ ...service, ...(await snoozeService(id, minutes)) });
      toast.success(minutes ? 'Alerts snoozed' : 'Alerts resumed');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleClone = async (values) => {
    const created = await createService(values);
    setCloning(false);
    toast.success('Service duplicated');
    navigate(`/services/${created._id}`);
  };

  const handleDelete = async () => {
    try {
      await deleteService(id);
      toast.success('Service deleted');
      navigate('/');
    } catch (err) {
      toast.error(getErrorMessage(err));
      setConfirmDelete(false);
    }
  };

  const handleIncidentUpdated = (updated) => {
    setIncidents((list) => list.map((i) => (i._id === updated._id ? updated : i)));
  };

  if (loading) return <PageSkeleton />;
  if (!service) {
    return (
      <div>
        <ErrorMessage message={error || 'Service not found'} onRetry={load} />
        <Link to="/">Back to dashboard</Link>
      </div>
    );
  }

  const sslDays = daysUntil(service.sslExpiresAt);
  const domainDays = daysUntil(service.domainExpiresAt);
  const pingUrl = `${API_BASE}/heartbeat/${service.heartbeatToken}`;

  const copyPingUrl = async () => {
    await navigator.clipboard?.writeText(pingUrl);
    toast.success('Ping address copied');
  };

  return (
    <div>
      <Link to="/" className="row small">
        <ArrowLeft size={14} /> Back to dashboard
      </Link>
      <div className="page-head" style={{ marginTop: 12 }}>
        <div>
          <div className="row">
            <h1>{service.name}</h1>
            <StatusBadge status={service.currentStatus} />
            <SslBadge expiresAt={service.sslExpiresAt} />
          </div>
          <p className="page-sub">
            {service.type === 'heartbeat' ? 'Heartbeat monitor' : service.url}
          </p>
          {service.runbookUrl && (
            <a
              className="row small"
              href={service.runbookUrl}
              target="_blank"
              rel="noreferrer"
            >
              <BookOpen size={14} /> Runbook
            </a>
          )}
          {(service.tags?.length > 0 || service.type !== 'http') && (
            <div className="chip-row">
              {service.type !== 'http' && <span className="chip">{service.type}</span>}
              {service.tags.map((tag) => (
                <span key={tag} className="chip">
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleCheck}
            disabled={checking}
          >
            <Play size={15} /> {checking ? 'Checking...' : 'Check now'}
          </button>
          <button type="button" className="btn" onClick={handleTestAlert}>
            <Bell size={15} /> Test alert
          </button>
          <select
            aria-label="Snooze alerts"
            className="btn snooze-select"
            defaultValue=""
            onChange={handleSnooze}
          >
            <option value="" disabled>
              Snooze alerts
            </option>
            <option value="60">For 1 hour</option>
            <option value="480">For 8 hours</option>
            <option value="1440">For 24 hours</option>
            <option value="0">Resume now</option>
          </select>
          <button type="button" className="btn" onClick={() => setEditing(true)}>
            <Pencil size={15} /> Edit
          </button>
          <button type="button" className="btn" onClick={() => setCloning(true)}>
            <CopyPlus size={15} /> Duplicate
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 size={15} /> Delete
          </button>
        </div>
      </div>

      <ErrorMessage message={error} onRetry={load} />

      {service.alertsMutedUntil && new Date(service.alertsMutedUntil) > new Date() && (
        <div className="banner warn" role="status">
          <BellOff size={18} /> Alerts are snoozed until{' '}
          {formatDate(service.alertsMutedUntil)}. Checks and incidents continue.
        </div>
      )}

      {service.underMaintenance && (
        <div className="banner warn" role="status">
          <Wrench size={18} /> Under scheduled maintenance. Checks, incidents and alerts
          are paused.
        </div>
      )}

      {service.type === 'heartbeat' && (
        <section className="panel">
          <h2>Ping address</h2>
          <p className="muted small">
            Call this address from your cron job when it finishes. A missing ping marks
            the service down.
          </p>
          <div className="copy-box">
            <code>{pingUrl}</code>
            <button type="button" className="btn btn-small" onClick={copyPingUrl}>
              <Copy size={14} /> Copy
            </button>
          </div>
          <div className="code-block">{`# crontab: run a backup every night and ping when it succeeds\n0 2 * * * /usr/local/bin/backup.sh && curl -fsS ${pingUrl}`}</div>
        </section>
      )}

      <div className="cards">
        <div className="card tone-up">
          <div className="card-icon">
            <Activity size={22} />
          </div>
          <div>
            <div className="card-value">{formatPercent(uptime?.uptimePercent)}</div>
            <div className="card-label">Uptime (24h)</div>
          </div>
        </div>
        <div className="card">
          <div className="card-icon">
            <Gauge size={22} />
          </div>
          <div>
            <div className="card-value">{formatMs(uptime?.avgResponseTimeMs)}</div>
            <div className="card-label">
              Avg response (24h), p95 {formatMs(uptime?.p95ResponseTimeMs)}
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-icon">
            <Clock size={22} />
          </div>
          <div>
            <div className="card-value small-value">
              {formatRelative(service.lastCheckedAt)}
            </div>
            <div className="card-label">
              Last checked, every {service.intervalMinutes} min
            </div>
          </div>
        </div>
        <div className={`card ${sslDays !== null && sslDays <= 30 ? 'tone-warn' : ''}`}>
          <div className="card-icon">
            <ShieldCheck size={22} />
          </div>
          <div>
            <div className="card-value small-value">
              {sslDays === null ? 'n/a' : sslDays < 0 ? 'Expired' : `${sslDays} days`}
            </div>
            <div className="card-label">SSL certificate</div>
          </div>
        </div>
        {service.type !== 'heartbeat' && (
          <div
            className={`card ${domainDays !== null && domainDays <= 30 ? 'tone-warn' : ''}`}
          >
            <div className="card-icon">
              <Globe size={22} />
            </div>
            <div>
              <div className="card-value small-value">
                {domainDays === null
                  ? 'n/a'
                  : domainDays < 0
                    ? 'Expired'
                    : `${domainDays} days`}
              </div>
              <div className="card-label">Domain registration</div>
            </div>
          </div>
        )}
      </div>

      <section className="panel">
        <h2>Uptime, last 90 days: {formatPercent(averageUptime(history))}</h2>
        <UptimeBar days={history} />
        <div className="uptime-scale">
          <span>90 days ago</span>
          <span>Today</span>
        </div>
      </section>

      <section className="panel">
        <h2>Response time</h2>
        <ResponseChart checks={checks} />
      </section>

      <section className="panel">
        <h2>Incidents</h2>
        {incidents.length === 0 ? (
          <EmptyState icon={ShieldCheck} title="No incidents">
            This service has not had any downtime.
          </EmptyState>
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

      <CheckHistory serviceId={id} refreshKey={service.lastCheckedAt} />

      {editing && (
        <Modal title="Edit service" onClose={() => setEditing(false)}>
          <ServiceForm
            initialValues={service}
            submitLabel="Save changes"
            onSubmit={handleUpdate}
            onCancel={() => setEditing(false)}
          />
        </Modal>
      )}
      {cloning && (
        <Modal title="Duplicate service" onClose={() => setCloning(false)}>
          <ServiceForm
            initialValues={cloneValues(service)}
            submitLabel="Create copy"
            onSubmit={handleClone}
            onCancel={() => setCloning(false)}
          />
        </Modal>
      )}
      {confirmDelete && (
        <ConfirmDialog
          title="Delete service?"
          message={`"${service.name}" and all its checks and incidents will be permanently deleted.`}
          onConfirm={handleDelete}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
}

export default ServiceDetail;
