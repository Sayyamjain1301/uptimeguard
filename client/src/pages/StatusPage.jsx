import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Megaphone,
  Moon,
  Sun,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useState as useFormState } from 'react';
import {
  getErrorMessage,
  getPublicStatus,
  rssUrl,
  subscribeToStatus,
} from '../api/client';
import ErrorMessage from '../components/ErrorMessage';
import { PageSkeleton } from '../components/Skeleton';
import StatusBadge from '../components/StatusBadge';
import UptimeBar from '../components/UptimeBar';
import useTheme from '../hooks/useTheme';
import { formatDate, formatDuration, formatPercent } from '../utils/format';

// A custom accent colour only changes the page's own colour variables.
const accentStyle = (accent) =>
  accent
    ? {
        '--primary': accent,
        '--primary-soft': `color-mix(in srgb, ${accent} 14%, transparent)`,
      }
    : undefined;

// Groups services in the order their group first appears; ungrouped ones come first.
const groupServices = (services) => {
  const groups = new Map();
  services.forEach((service) => {
    const key = service.group || '';
    groups.set(key, [...(groups.get(key) || []), service]);
  });
  return [...groups.entries()].sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : 0));
};

const BANNERS = {
  operational: { text: 'All systems operational', Icon: CheckCircle2 },
  partial_outage: { text: 'Some systems are having problems', Icon: AlertTriangle },
  major_outage: { text: 'Major outage', Icon: XCircle },
  no_services: { text: 'No services to show yet', Icon: Activity },
};

// Lets visitors get an email when something breaks. Only shown when the server can send email.
function SubscribeForm({ slug }) {
  const [email, setEmail] = useFormState('');
  const [message, setMessage] = useFormState('');
  const [error, setError] = useFormState('');
  const [busy, setBusy] = useFormState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email');
      return;
    }
    setBusy(true);
    try {
      const result = await subscribeToStatus(slug, email.trim());
      setMessage(result.message);
      setEmail('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2>Get updates by email</h2>
      <form className="note-form" onSubmit={handleSubmit} noValidate>
        <input
          type="email"
          aria-label="Your email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Sending...' : 'Subscribe'}
        </button>
      </form>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="muted" role="status">
          {message}
        </p>
      )}
    </section>
  );
}

// Public page: no login. Anyone with the link can see it.
function StatusPage() {
  const { slug } = useParams();
  const { theme, toggle } = useTheme();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      getPublicStatus(slug)
        .then((result) => !cancelled && (setData(result), setError('')))
        .catch((err) => !cancelled && setError(getErrorMessage(err)));
    load();
    const timer = setInterval(load, 60000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [slug]);

  if (error && !data) {
    return (
      <div className="status-wrap">
        <ErrorMessage message={error} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="status-wrap">
        <PageSkeleton />
      </div>
    );
  }

  const { text, Icon } = BANNERS[data.overallStatus];

  return (
    <div className="status-wrap" style={accentStyle(data.accent)}>
      <div className="status-top">
        <div>
          <h1>{data.name}</h1>
          <p className="page-sub">{data.description || 'Service status'}</p>
        </div>
        <button
          type="button"
          className="btn btn-icon"
          aria-label="Toggle theme"
          onClick={toggle}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>

      <div className={`status-banner ${data.overallStatus}`} role="status">
        <Icon size={26} /> {text}
      </div>

      {data.announcement && (
        <div className="banner info" role="note">
          <Megaphone size={18} /> <span>{data.announcement}</span>
        </div>
      )}

      {data.maintenance?.length > 0 && (
        <section className="panel">
          <h2>Scheduled maintenance</h2>
          {data.maintenance.map((window) => (
            <div
              key={`${window.title}-${window.startsAt}`}
              className="banner warn"
              role="status"
            >
              <Wrench size={18} />
              <span>
                <strong>{window.title}</strong> {window.active ? '(in progress)' : ''}
                {window.repeat && window.repeat !== 'none'
                  ? ` (repeats ${window.repeat})`
                  : ''}
                <br />
                <span className="small">
                  {formatDate(window.startsAt)} to {formatDate(window.endsAt)}. Affects:{' '}
                  {window.services.join(', ')}
                </span>
              </span>
            </div>
          ))}
        </section>
      )}

      {data.services.length > 0 && (
        <section className="panel">
          {groupServices(data.services).map(([group, list]) => (
            <div key={group || 'ungrouped'} className="status-group">
              {group && <h3 className="status-group-title">{group}</h3>}
              {list.map((service) => (
                <div className="status-service" key={service.name}>
                  <div className="status-service-head">
                    <strong>{service.name}</strong>
                    <span className="row">
                      <span className="muted small mono">
                        {formatPercent(service.uptimePercent)} uptime
                      </span>
                      {service.underMaintenance && (
                        <span className="badge badge-warn">Maintenance</span>
                      )}
                      <StatusBadge status={service.currentStatus} />
                    </span>
                  </div>
                  <UptimeBar days={service.days} />
                  <div className="uptime-scale">
                    <span>90 days ago</span>
                    <span>Today</span>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      <section className="panel">
        <h2>Recent incidents</h2>
        {data.incidents.length === 0 ? (
          <p className="muted">No incidents in the last 14 days.</p>
        ) : (
          data.incidents.map((incident) => (
            <div
              key={`${incident.service}-${incident.startedAt}`}
              className={`incident ${incident.status === 'OPEN' ? 'is-open' : ''}`}
            >
              <div className="incident-head">
                <span className="incident-title">
                  {incident.id ? (
                    <Link to={`/status/${slug}/incidents/${incident.id}`}>
                      {incident.service}
                    </Link>
                  ) : (
                    incident.service
                  )}
                </span>
                <StatusBadge status={incident.status} />
              </div>
              <div className="muted small">
                Started {formatDate(incident.startedAt)}
                {incident.resolvedAt &&
                  ` - resolved ${formatDate(incident.resolvedAt)} (${formatDuration(incident.durationSeconds)})`}
              </div>
              {incident.updates?.length > 0 && (
                <ul className="timeline" aria-label="Updates">
                  {incident.updates.map((update) => (
                    <li key={`${update.status}-${update.createdAt}`}>
                      <span className="tl-status">{update.status}</span> {update.message}{' '}
                      <span className="muted small">
                        ({formatDate(update.createdAt)})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {incident.postmortem && (
                <div className="postmortem">
                  <strong>Postmortem</strong>
                  <p>{incident.postmortem}</p>
                </div>
              )}
            </div>
          ))
        )}
      </section>
      {data.subscriptionsEnabled && <SubscribeForm slug={slug} />}
      <p className="footer">
        Powered by UptimeGuard ·{' '}
        <a href={rssUrl(slug)} target="_blank" rel="noreferrer">
          RSS feed
        </a>
      </p>
    </div>
  );
}

export default StatusPage;
