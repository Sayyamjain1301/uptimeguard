import { useCallback, useEffect, useState } from 'react';
import {
  createService,
  deleteService,
  getErrorMessage,
  getServices,
  getSummary,
  getUptime,
  runCheck,
} from '../api/client';
import ErrorMessage from '../components/ErrorMessage';
import Loader from '../components/Loader';
import ServiceForm from '../components/ServiceForm';
import ServiceTable from '../components/ServiceTable';
import SummaryCards from '../components/SummaryCards';

const REFRESH_MS = 30000;

function Dashboard() {
  const [services, setServices] = useState([]);
  const [summary, setSummary] = useState(null);
  const [uptimeById, setUptimeById] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const load = useCallback(async () => {
    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      const [list, counts] = await Promise.all([getServices(params), getSummary()]);
      const uptimes = await Promise.all(list.map((s) => getUptime(s._id, 24)));
      setServices(list);
      setSummary(counts);
      setUptimeById(
        Object.fromEntries(list.map((s, i) => [s._id, uptimes[i].uptimePercent]))
      );
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  // Load now, then refresh every 30 seconds so new check results show up.
  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const handleCreate = async (values) => {
    await createService(values);
    setShowForm(false);
    await load();
  };

  const handleCheck = async (service) => {
    setBusyId(service._id);
    try {
      await runCheck(service._id);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (service) => {
    if (!window.confirm(`Delete "${service.name}" and all its history?`)) return;
    setBusyId(service._id);
    try {
      await deleteService(service._id);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <Loader />;

  return (
    <div>
      <div className="page-head">
        <h1>Dashboard</h1>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowForm((v) => !v)}
        >
          {showForm ? 'Close form' : 'Add service'}
        </button>
      </div>

      <ErrorMessage message={error} onRetry={load} />
      {summary && <SummaryCards summary={summary} />}

      {showForm && (
        <section className="panel">
          <h2>New service</h2>
          <ServiceForm
            submitLabel="Add service"
            onSubmit={handleCreate}
            onCancel={() => setShowForm(false)}
          />
        </section>
      )}

      <section className="panel">
        <div className="toolbar">
          <input
            aria-label="Search services"
            placeholder="Search by name"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">All statuses</option>
            <option value="UP">Up</option>
            <option value="DOWN">Down</option>
            <option value="UNKNOWN">Unknown</option>
          </select>
        </div>
        {services.length === 0 ? (
          <p className="empty">
            {search || statusFilter
              ? 'No services match your filters.'
              : 'No services yet. Click "Add service" to start monitoring.'}
          </p>
        ) : (
          <ServiceTable
            services={services}
            uptimeById={uptimeById}
            busyId={busyId}
            onCheck={handleCheck}
            onDelete={handleDelete}
          />
        )}
      </section>
    </div>
  );
}

export default Dashboard;
