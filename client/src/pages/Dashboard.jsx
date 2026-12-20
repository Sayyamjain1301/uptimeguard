import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  ListPlus,
  MonitorSmartphone,
  Pause,
  Play,
  Plus,
  Search,
  Server,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  bulkServices,
  bulkTag,
  createService,
  deleteService,
  exportServices,
  getErrorMessage,
  getServices,
  getSummary,
  getTags,
  getUptimeHistory,
  importServices,
  runCheck,
} from '../api/client';
import BulkAddModal from '../components/BulkAddModal';
import OpenTabsModal from '../components/OpenTabsModal';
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
import { cloneValues, parseImportFile, saveFile } from '../utils/download';

const REFRESH_MS = 30000;
const PAGE_SIZE = 10;
const SORTS = [
  { label: 'Newest first', value: 'newest' },
  { label: 'Oldest first', value: 'oldest' },
  { label: 'Name A-Z', value: 'name' },
  { label: 'Problems first', value: 'status' },
];
const IMPORT_CHUNK = 50;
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
  const [sort, setSort] = useState('newest');
  const [selected, setSelected] = useState([]);
  const [cloneSource, setCloneSource] = useState(null);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [showBulkAdd, setShowBulkAdd] = useState(false);
  const [showTabs, setShowTabs] = useState(false);

  const load = useCallback(async () => {
    try {
      const params = { page, limit: PAGE_SIZE };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      if (tag) params.tag = tag;
      if (sort !== 'newest') params.sort = sort;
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
  }, [page, search, statusFilter, tag, sort]);

  // Load now, then refresh every 30 seconds so new check results show up.
  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const changeFilter = (setter) => (value) => {
    setter(value);
    setPage(1);
    setSelected([]);
  };

  const changePage = (next) => {
    setPage(next);
    setSelected([]);
  };

  const toggleOne = (id) =>
    setSelected((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    );
  const toggleAll = () =>
    setSelected((list) =>
      services.every((s) => list.includes(s._id)) ? [] : services.map((s) => s._id)
    );

  const searchRef = useRef(null);

  // Keyboard shortcuts: "/" jumps to search, "n" opens the add dialog. Ignored while typing.
  useEffect(() => {
    const onKey = (event) => {
      const el = document.activeElement;
      const typing =
        el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === '/') {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === 'n') {
        event.preventDefault();
        setShowForm(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const runBulkTag = async (action) => {
    const value = window.prompt(
      action === 'tag'
        ? 'Tag to add to the selected services'
        : 'Tag to remove from the selected services'
    );
    if (!value || !value.trim()) return;
    try {
      const { affected } = await bulkTag(action, selected, value.trim());
      toast.success(
        `${action === 'tag' ? 'Tagged' : 'Untagged'} ${affected} service${affected === 1 ? '' : 's'}`
      );
      setSelected([]);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const runBulk = async (action) => {
    try {
      const { affected } = await bulkServices(action, selected);
      const verb = { pause: 'Paused', resume: 'Resumed', delete: 'Deleted' }[action];
      toast.success(`${verb} ${affected} service${affected === 1 ? '' : 's'}`);
      setSelected([]);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBulkDelete(false);
    }
  };

  const handleExport = async () => {
    try {
      const data = await exportServices();
      saveFile(JSON.stringify(data, null, 2), 'uptimeguard-services.json');
      toast.success(`Exported ${data.services.length} services`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleImportFile = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      const list = parseImportFile(await file.text());
      let created = 0;
      const skipped = [];
      for (let i = 0; i < list.length; i += IMPORT_CHUNK) {
        const result = await importServices(list.slice(i, i + IMPORT_CHUNK));
        created += result.created;
        skipped.push(...result.skipped);
      }
      setImportResult({ created, skipped });
      await load();
    } catch (err) {
      toast.error(err.response ? getErrorMessage(err) : err.message);
    }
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
        <div className="row">
          <button type="button" className="btn" onClick={handleExport}>
            <Download size={16} /> Export
          </button>
          <label className="btn" htmlFor="import-file">
            <Upload size={16} /> Import
            <input
              id="import-file"
              type="file"
              accept="application/json,.json"
              className="visually-hidden"
              aria-label="Import services from a JSON file"
              onChange={handleImportFile}
            />
          </label>
          <button type="button" className="btn" onClick={() => setShowTabs(true)}>
            <MonitorSmartphone size={16} /> Fetch open tabs
          </button>
          <button type="button" className="btn" onClick={() => setShowBulkAdd(true)}>
            <ListPlus size={16} /> Paste links
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowForm(true)}
          >
            <Plus size={16} /> Add service
          </button>
        </div>
      </div>

      <ErrorMessage message={error} onRetry={load} />
      {summary && <SummaryCards summary={summary} />}

      <section className="panel">
        <div className="toolbar">
          <div className="search">
            <Search size={16} />
            <input
              ref={searchRef}
              aria-label="Search services"
              placeholder="Search by name (press /)"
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
          <select
            aria-label="Sort services"
            value={sort}
            onChange={(event) => changeFilter(setSort)(event.target.value)}
            style={{ width: 'auto' }}
          >
            {SORTS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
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
        {selected.length > 0 && (
          <div className="bulk-bar" role="region" aria-label="Bulk actions">
            <strong>{selected.length} selected</strong>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => runBulk('pause')}
            >
              <Pause size={14} /> Pause
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => runBulk('resume')}
            >
              <Play size={14} /> Resume
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => runBulkTag('tag')}
            >
              <Tag size={14} /> Add tag
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => runBulkTag('untag')}
            >
              Remove tag
            </button>
            <button
              type="button"
              className="btn btn-small btn-danger"
              onClick={() => setBulkDelete(true)}
            >
              <Trash2 size={14} /> Delete
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => setSelected([])}
            >
              Clear
            </button>
          </div>
        )}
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
            selected={selected}
            onToggle={toggleOne}
            onToggleAll={toggleAll}
            onCheck={handleCheck}
            onClone={setCloneSource}
            onDelete={setToDelete}
          />
        )}
        <Pagination meta={meta} onChange={changePage} />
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
      {showTabs && (
        <OpenTabsModal
          onClose={() => setShowTabs(false)}
          onDone={async (result) => {
            setShowTabs(false);
            setImportResult(result);
            await load();
          }}
        />
      )}
      {showBulkAdd && (
        <BulkAddModal
          onClose={() => setShowBulkAdd(false)}
          onDone={async (result) => {
            setShowBulkAdd(false);
            setImportResult(result);
            await load();
          }}
        />
      )}
      {cloneSource && (
        <Modal title="Duplicate service" onClose={() => setCloneSource(null)}>
          <ServiceForm
            initialValues={cloneValues(cloneSource)}
            submitLabel="Create copy"
            onSubmit={async (values) => {
              await createService(values);
              setCloneSource(null);
              toast.success('Service duplicated');
              await load();
            }}
            onCancel={() => setCloneSource(null)}
          />
        </Modal>
      )}
      {importResult && (
        <Modal title="Import finished" onClose={() => setImportResult(null)}>
          <p>
            <strong>{importResult.created}</strong> service
            {importResult.created === 1 ? '' : 's'} created,{' '}
            <strong>{importResult.skipped.length}</strong> skipped.
          </p>
          {importResult.skipped.length > 0 && (
            <ul className="notes">
              {importResult.skipped.map((item, i) => (
                <li key={`${item.name}-${i}`}>
                  {item.name}: <span className="muted">{item.reason}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="form-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setImportResult(null)}
            >
              Done
            </button>
          </div>
        </Modal>
      )}
      {bulkDelete && (
        <ConfirmDialog
          title="Delete selected services?"
          message={`${selected.length} services and all their checks and incidents will be permanently deleted.`}
          onConfirm={() => runBulk('delete')}
          onCancel={() => setBulkDelete(false)}
        />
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
