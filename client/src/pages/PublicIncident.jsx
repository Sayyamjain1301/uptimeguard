import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { getErrorMessage, getPublicIncident } from '../api/client';
import ErrorMessage from '../components/ErrorMessage';
import { PageSkeleton } from '../components/Skeleton';
import StatusBadge from '../components/StatusBadge';
import useTheme from '../hooks/useTheme';
import { formatDate, formatDuration } from '../utils/format';

// A shareable page for one incident of a public status page.
function PublicIncident() {
  const { slug, id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useTheme();

  useEffect(() => {
    getPublicIncident(slug, id)
      .then(setData)
      .catch((err) => setError(getErrorMessage(err)));
  }, [slug, id]);

  if (error) {
    return (
      <div className="status-wrap">
        <ErrorMessage message={error} />
        <Link to={`/status/${slug}`}>Back to the status page</Link>
      </div>
    );
  }
  if (!data) return <PageSkeleton />;
  const { incident, pageName } = data;

  return (
    <div className="status-wrap">
      <Link to={`/status/${slug}`} className="row small">
        <ArrowLeft size={14} /> {pageName} status
      </Link>
      <section className="panel" style={{ marginTop: 14 }}>
        <div className="incident-head">
          <h1 style={{ fontSize: '1.4rem' }}>{incident.service}</h1>
          <StatusBadge status={incident.status} />
        </div>
        <p className="muted small">
          Started {formatDate(incident.startedAt)}
          {incident.resolvedAt &&
            ` - resolved ${formatDate(incident.resolvedAt)} (${formatDuration(incident.durationSeconds)})`}
        </p>
        <p>{incident.reason}</p>
        {incident.updates.length > 0 && (
          <ul className="timeline" aria-label="Updates">
            {incident.updates.map((update) => (
              <li key={`${update.status}-${update.createdAt}`}>
                <span className="tl-status">{update.status}</span> {update.message}{' '}
                <span className="muted small">({formatDate(update.createdAt)})</span>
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
      </section>
    </div>
  );
}

export default PublicIncident;
