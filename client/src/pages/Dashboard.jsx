import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Server } from 'lucide-react';
import {
  createService,
  deleteService,
  getErrorMessage,
  getServices,
  getSummary,
  getTags,
  getUptimeHistory,
  runCheck,
} from '../api/client';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import ErrorMessage from '../components/ErrorMessage';
import Modal from '../components/Modal';
import Pagination from '../components/Pagination';
import ServiceForm from '../components/ServiceForm';
import ServiceList from '../components/ServiceList';
import { PageSkeleton } from '../components/Skeleton';
import SummaryCards from '../components/SummaryCards';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const REFRESH_MS = 30000;
const PAGE_SIZE = 10;
const FILTERS = [
  { label: 'All', value: '' },
  { label: 'Up', value: 'UP' },
  { label: 'Down', value: 'DOWN' },
  { label: 'Unknown', value: 'UNKNOWN' },
];

function Dashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const [services, setServices] = useState([]);
  const [meta, setMeta] = useState(null);
  const [summary, setSummary] = useState(null);
  const [historyById, setHistoryById] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [tag, setTag] = useState('');
  const [tags, setTags] = useState([]);

  const load = useCallback(async () => {
    try {
      const params = { page, limit: PAGE_SIZE };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      if (tag) params.tag = tag;
      const [list, counts, allTags] = await Promise.all([
        getServices(params),
        getSummary(),
        getTags(),
      ]);
      const histories = await Promise.all(
        list.data.map((s) => getUptimeHistory(s._id, 30))
      );
      setServices(list.data);
      setMeta(list.meta);
      setSummary(counts);
      setTags(allTags);
      setHistoryById(Object.fromEntries(list.data.map((s, i) => [s._id, histories[i]])));
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, tag]);

  // Load now, then refresh every 30 seconds so new check results show up.
  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const changeFilter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const handleCreate = async (values) => {
    await createService(values);
    setShowForm(false);
    toast.success('Service added');
    await load();
  };

  const handleCheck = async (service) => {
    setBusyId(service._id);
    try {
      const result = await runCheck(service._id);
      if (result.skipped) {
        toast.error(`${service.name} is under maintenance, check skipped`);
        return;
      }
      const { check } = result;
      toast[check.status === 'UP' ? 'success' : 'error'](
        `${service.name} is ${check.status === 'UP' ? 'up' : 'down'}`
      );
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteService(toDelete._id);
      toast.success(`Deleted ${toDelete.name}`);
      setToDelete(null);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
      setToDelete(null);
    }
  };

  if (loading) return <PageSkeleton />;

  const filtering = Boolean(search || statusFilter || tag);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <p className="page-sub">
            Hi {user.name.split(' ')[0]}, here is how your services are doing.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowForm(true)}
        >
          <Plus size={16} /> Add service
        </button>
      </div>

      <ErrorMessage message={error} onRetry={load} />
      {summary && <SummaryCards summary={summary} />}

      <section className="panel">
        <div className="toolbar">
          <div className="search">
            <Search size={16} />
            <input
              aria-label="Search services"
              placeholder="Search by name"
              value={search}
              onChange={(event) => changeFilter(setSearch)(event.target.value)}
            />
          </div>
          {tags.length > 0 && (
            <select
              aria-label="Filter by tag"
              value={tag}
              onChange={(event) => changeFilter(setTag)(event.target.value)}
              style={{ width: 'auto' }}
            >
              <option value="">All tags</option>
              {tags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
          <div className="segmented" role="tablist" aria-label="Filter by status">
            {FILTERS.map((item) => (
              <button
                key={item.label}
                type="button"
                role="tab"
                aria-selected={statusFilter === item.value}
                onClick={() => changeFilter(setStatusFilter)(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        {services.length === 0 ? (
          <EmptyState
            icon={Server}
            title={filtering ? 'No services match your filters' : 'No services yet'}
          >
            {filtering
              ? 'Try a different search or status.'
              : 'Add your first website or API and UptimeGuard starts watching it.'}
          </EmptyState>
        ) : (
          <ServiceList
            services={services}
            historyById={historyById}
            busyId={busyId}
            onCheck={handleCheck}
            onDelete={setToDelete}
          />
        )}
        <Pagination meta={meta} onChange={setPage} />
      </section>

      {showForm && (
        <Modal title="Add service" onClose={() => setShowForm(false)}>
          <ServiceForm
            submitLabel="Add service"
            onSubmit={handleCreate}
            onCancel={() => setShowForm(false)}
          />
        </Modal>
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete service?"
          message={`"${toDelete.name}" and all its checks and incidents will be permanently deleted.`}
          onConfirm={handleDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  );
}

export default Dashboard;
