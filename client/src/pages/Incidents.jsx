import { useCallback, useEffect, useState } from 'react';
import { Search, ShieldCheck } from 'lucide-react';
import { getErrorMessage, getIncidents } from '../api/client';
import EmptyState from '../components/EmptyState';
import ErrorMessage from '../components/ErrorMessage';
import IncidentCard from '../components/IncidentCard';
import Pagination from '../components/Pagination';
import { PageSkeleton } from '../components/Skeleton';

const FILTERS = [
  { label: 'All', value: '' },
  { label: 'Open', value: 'OPEN' },
  { label: 'Resolved', value: 'RESOLVED' },
];

function Incidents() {
  const [incidents, setIncidents] = useState([]);
  const [meta, setMeta] = useState(null);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: 10 };
      if (filter) params.status = filter;
      if (search.trim()) params.q = search.trim();
      const result = await getIncidents(params);
      setIncidents(result.data);
      setMeta(result.meta);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filter, page, search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpdated = (updated) => {
    setIncidents((list) => list.map((i) => (i._id === updated._id ? updated : i)));
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Incidents</h1>
          <p className="page-sub">Every outage, with notes on the cause and the fix.</p>
        </div>
        <div className="segmented" role="tablist" aria-label="Filter incidents">
          {FILTERS.map((item) => (
            <button
              key={item.label}
              type="button"
              role="tab"
              aria-selected={filter === item.value}
              onClick={() => {
                setFilter(item.value);
                setPage(1);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="toolbar">
        <div className="search">
          <Search size={16} />
          <input
            aria-label="Search incidents"
            placeholder="Search by service or reason"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      {loading ? (
        <PageSkeleton />
      ) : (
        <section className="panel">
          {incidents.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="No incidents found">
              {search
                ? 'No incident matches your search.'
                : filter === 'OPEN'
                  ? 'Everything is running smoothly.'
                  : 'Nothing to show here yet.'}
            </EmptyState>
          ) : (
            incidents.map((incident) => (
              <IncidentCard
                key={incident._id}
                incident={incident}
                onUpdated={handleUpdated}
              />
            ))
          )}
          <Pagination meta={meta} onChange={setPage} />
        </section>
      )}
    </div>
  );
}

export default Incidents;
