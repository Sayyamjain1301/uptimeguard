import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage, getIncidents } from '../api/client';
import ErrorMessage from '../components/ErrorMessage';
import IncidentCard from '../components/IncidentCard';
import Loader from '../components/Loader';

const FILTERS = [
  { label: 'All', value: '' },
  { label: 'Open', value: 'OPEN' },
  { label: 'Resolved', value: 'RESOLVED' },
];

function Incidents() {
  const [incidents, setIncidents] = useState([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setIncidents(await getIncidents(filter ? { status: filter } : {}));
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpdated = (updated) => {
    setIncidents((list) => list.map((i) => (i._id === updated._id ? updated : i)));
  };

  return (
    <div>
      <div className="page-head">
        <h1>Incidents</h1>
        <div className="tabs" role="tablist">
          {FILTERS.map((item) => (
            <button
              key={item.label}
              type="button"
              role="tab"
              aria-selected={filter === item.value}
              className={`btn ${filter === item.value ? 'btn-primary' : ''}`}
              onClick={() => setFilter(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <ErrorMessage message={error} onRetry={load} />
      {loading ? (
        <Loader />
      ) : (
        <section className="panel">
          {incidents.length === 0 ? (
            <p className="empty">No incidents found.</p>
          ) : (
            incidents.map((incident) => (
              <IncidentCard
                key={incident._id}
                incident={incident}
                onUpdated={handleUpdated}
              />
            ))
          )}
        </section>
      )}
    </div>
  );
}

export default Incidents;
