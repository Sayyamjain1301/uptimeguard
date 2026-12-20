import { useCallback, useEffect, useState } from 'react';
import { getChecksPage, getErrorMessage } from '../api/client';
import { formatDate, formatMs } from '../utils/format';
import ErrorMessage from './ErrorMessage';
import Pagination from './Pagination';
import StatusBadge from './StatusBadge';

const FILTERS = [
  { label: 'All', value: '' },
  { label: 'Up', value: 'UP' },
  { label: 'Down', value: 'DOWN' },
];
const PAGE_SIZE = 10;

// Every check ever recorded for a service (within the retention window), paged and filterable.
function CheckHistory({ serviceId, refreshKey }) {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [checks, setChecks] = useState([]);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const params = { page, limit: PAGE_SIZE };
      if (status) params.status = status;
      const result = await getChecksPage(serviceId, params);
      setChecks(result.data);
      setMeta(result.meta);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [serviceId, page, status, refreshKey]);

  useEffect(() => {
    load();
  }, [load]);

  const changeStatus = (value) => {
    setStatus(value);
    setPage(1);
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Check history</h2>
        <div className="segmented" role="tablist" aria-label="Filter checks by result">
          {FILTERS.map((item) => (
            <button
              key={item.label}
              type="button"
              role="tab"
              aria-selected={status === item.value}
              onClick={() => changeStatus(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      {checks.length === 0 && !error ? (
        <p className="muted">
          {status ? 'No checks with this result.' : 'No checks recorded yet.'}
        </p>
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
                    {check.slow && <span className="badge badge-warn">Slow</span>}
                  </td>
                  <td>{check.statusCode ?? '-'}</td>
                  <td className="mono">{formatMs(check.responseTimeMs)}</td>
                  <td className="small">{check.error || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination meta={meta} onChange={setPage} />
    </section>
  );
}

export default CheckHistory;
