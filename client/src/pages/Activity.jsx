import { useCallback, useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { getAudit, getErrorMessage } from '../api/client';
import EmptyState from '../components/EmptyState';
import ErrorMessage from '../components/ErrorMessage';
import Pagination from '../components/Pagination';
import { PageSkeleton } from '../components/Skeleton';
import { formatDate } from '../utils/format';

const LABELS = {
  'auth.login': 'Signed in',
  'service.created': 'Created service',
  'service.updated': 'Updated service',
  'service.deleted': 'Deleted service',
  'incident.acknowledged': 'Acknowledged incident',
  'maintenance.created': 'Scheduled maintenance',
  'maintenance.deleted': 'Removed maintenance',
  'apikey.created': 'Created API key',
  'apikey.deleted': 'Revoked API key',
  'password.changed': 'Changed password',
  'profile.updated': 'Updated profile',
  'subscriber.removed': 'Removed subscriber',
};

function Activity() {
  const [entries, setEntries] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const result = await getAudit({ page, limit: 25 });
      setEntries(result.data);
      setMeta(result.meta);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <PageSkeleton />;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Activity</h1>
          <p className="page-sub">
            Who did what in your account. Entries are kept for 90 days.
          </p>
        </div>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      <section className="panel">
        {entries.length === 0 ? (
          <EmptyState icon={History} title="No activity yet" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Action</th>
                  <th>Details</th>
                  <th>IP address</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry._id}>
                    <td className="small">{formatDate(entry.createdAt)}</td>
                    <td>{LABELS[entry.action] || entry.action}</td>
                    <td className="small">{entry.target || '-'}</td>
                    <td className="small mono">{entry.ip || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination meta={meta} onChange={setPage} />
      </section>
    </div>
  );
}

export default Activity;
