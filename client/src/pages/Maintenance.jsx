import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Wrench } from 'lucide-react';
import {
  createMaintenance,
  deleteMaintenance,
  getErrorMessage,
  getFieldErrors,
  getMaintenance,
  getServices,
} from '../api/client';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import ErrorMessage from '../components/ErrorMessage';
import Modal from '../components/Modal';
import { PageSkeleton } from '../components/Skeleton';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../utils/format';

// <input type="datetime-local"> gives local time without a zone; the API wants an ISO date.
const toIso = (local) => (local ? new Date(local).toISOString() : '');
const localInput = (offsetHours) => {
  const date = new Date(Date.now() + offsetHours * 3600000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

const stateOf = (window, now = Date.now()) => {
  if (new Date(window.endsAt).getTime() < now) return 'past';
  if (new Date(window.startsAt).getTime() <= now) return 'active';
  return 'upcoming';
};

function MaintenanceForm({ services, onSubmit, onCancel }) {
  const [values, setValues] = useState({
    title: '',
    startsAt: localInput(1),
    endsAt: localInput(2),
    repeat: 'none',
  });
  const [selected, setSelected] = useState([]);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleChange = (event) =>
    setValues((prev) => ({ ...prev, [event.target.name]: event.target.value }));
  const toggle = (id) =>
    setSelected((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    );

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = {};
    if (values.title.trim().length < 2)
      found.title = 'Title must be at least 2 characters';
    if (!values.startsAt) found.startsAt = 'Choose a start';
    if (!values.endsAt) found.endsAt = 'Choose an end';
    if (
      values.startsAt &&
      values.endsAt &&
      new Date(values.endsAt) <= new Date(values.startsAt)
    ) {
      found.endsAt = 'End must be after the start';
    }
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      await onSubmit({
        title: values.title.trim(),
        startsAt: toIso(values.startsAt),
        endsAt: toIso(values.endsAt),
        services: selected,
        repeat: values.repeat,
      });
    } catch (err) {
      setErrors(getFieldErrors(err));
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const row = (name, label, props = {}) => (
    <div className="form-row">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        value={values[name]}
        onChange={handleChange}
        aria-invalid={Boolean(errors[name])}
        {...props}
      />
      {errors[name] && (
        <span className="field-error" role="alert">
          {errors[name]}
        </span>
      )}
    </div>
  );

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {row('title', 'Title', { placeholder: 'Database upgrade' })}
      <div className="form-grid">
        {row('startsAt', 'Starts', { type: 'datetime-local' })}
        {row('endsAt', 'Ends', { type: 'datetime-local' })}
      </div>
      <div className="form-row">
        <label htmlFor="repeat">Repeat</label>
        <select id="repeat" name="repeat" value={values.repeat} onChange={handleChange}>
          <option value="none">Does not repeat</option>
          <option value="daily">Every day at this time</option>
          <option value="weekly">Every week on this day</option>
        </select>
        <span className="hint">
          Repeating windows must be shorter than the repeat period (UTC).
        </span>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="form-section">Affected services</legend>
        <p className="hint">Leave all unticked to cover every service.</p>
        {services.map((service) => (
          <div className="form-row form-row-inline" key={service._id}>
            <input
              id={`svc-${service._id}`}
              type="checkbox"
              checked={selected.includes(service._id)}
              onChange={() => toggle(service._id)}
            />
            <label htmlFor={`svc-${service._id}`}>{service.name}</label>
          </div>
        ))}
        {errors.services && <span className="field-error">{errors.services}</span>}
      </fieldset>
      <ErrorMessage message={formError} />
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving...' : 'Schedule maintenance'}
        </button>
      </div>
    </form>
  );
}

function Maintenance() {
  const toast = useToast();
  const [windows, setWindows] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [toDelete, setToDelete] = useState(null);

  const load = useCallback(async () => {
    try {
      const [list, svc] = await Promise.all([
        getMaintenance(),
        getServices({ limit: 100 }),
      ]);
      setWindows(list);
      setServices(svc.data);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (body) => {
    await createMaintenance(body);
    setShowForm(false);
    toast.success('Maintenance scheduled');
    await load();
  };

  const handleDelete = async () => {
    try {
      await deleteMaintenance(toDelete._id);
      toast.success('Maintenance window removed');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    setToDelete(null);
  };

  const nameOf = (id) => services.find((s) => s._id === id)?.name || 'Deleted service';

  if (loading) return <PageSkeleton />;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Maintenance</h1>
          <p className="page-sub">
            During a window, checks, incidents and alerts are paused and the status page
            shows a notice.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowForm(true)}
        >
          <Plus size={16} /> Schedule maintenance
        </button>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      <section className="panel">
        {windows.length === 0 ? (
          <EmptyState icon={Wrench} title="No maintenance scheduled">
            Plan a window before upgrades so planned work does not look like an outage.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>When</th>
                  <th>Services</th>
                  <th>State</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {windows.map((window) => {
                  const state =
                    window.repeat && window.repeat !== 'none'
                      ? `repeats ${window.repeat}`
                      : stateOf(window);
                  return (
                    <tr key={window._id}>
                      <td>{window.title}</td>
                      <td className="small">
                        {formatDate(window.startsAt)} to {formatDate(window.endsAt)}
                      </td>
                      <td className="small">
                        {window.services.length === 0
                          ? 'All services'
                          : window.services.map(nameOf).join(', ')}
                      </td>
                      <td>
                        <span
                          className={`badge ${state === 'active' ? 'badge-warn' : 'badge-unknown'}`}
                        >
                          {state}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-small btn-icon btn-danger"
                          aria-label={`Delete ${window.title}`}
                          onClick={() => setToDelete(window)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {showForm && (
        <Modal title="Schedule maintenance" onClose={() => setShowForm(false)}>
          <MaintenanceForm
            services={services}
            onSubmit={handleCreate}
            onCancel={() => setShowForm(false)}
          />
        </Modal>
      )}
      {toDelete && (
        <ConfirmDialog
          title="Remove maintenance window?"
          message={`"${toDelete.title}" will be removed.`}
          confirmLabel="Remove"
          onConfirm={handleDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  );
}

export default Maintenance;
