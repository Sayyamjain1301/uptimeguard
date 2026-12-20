import { useState } from 'react';
import { getErrorMessage, getFieldErrors } from '../api/client';
import { INTERVALS, validateService } from '../utils/validation';
import ErrorMessage from './ErrorMessage';

const EMPTY = {
  name: '',
  url: '',
  intervalMinutes: 5,
  expectedStatus: 200,
  timeoutSeconds: 10,
  failureThreshold: 1,
  alertWebhookUrl: '',
  alertEmail: '',
  isPublic: false,
  isActive: true,
};

function ServiceForm({ initialValues, submitLabel = 'Save', onSubmit, onCancel }) {
  const [values, setValues] = useState({ ...EMPTY, ...initialValues });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target;
    setValues((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateService(values);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      await onSubmit({
        name: values.name.trim(),
        url: values.url.trim(),
        intervalMinutes: Number(values.intervalMinutes),
        expectedStatus: Number(values.expectedStatus),
        timeoutSeconds: Number(values.timeoutSeconds),
        failureThreshold: Number(values.failureThreshold),
        alertWebhookUrl: values.alertWebhookUrl.trim(),
        alertEmail: values.alertEmail.trim(),
        isPublic: values.isPublic,
        isActive: values.isActive,
      });
    } catch (err) {
      // Show the server's field errors next to the inputs when it sends them.
      setErrors(getFieldErrors(err));
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const field = (name, label, input, { hint, full } = {}) => (
    <div className={`form-row ${full ? 'full' : ''}`}>
      <label htmlFor={name}>{label}</label>
      {input}
      {hint && <span className="hint">{hint}</span>}
      {errors[name] && (
        <span className="field-error" role="alert">
          {errors[name]}
        </span>
      )}
    </div>
  );

  const text = (name, extra = {}) => (
    <input
      id={name}
      name={name}
      value={values[name]}
      onChange={handleChange}
      aria-invalid={Boolean(errors[name])}
      {...extra}
    />
  );

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <div className="form-grid">
        {field('name', 'Name', text('name', { placeholder: 'Payments API' }), {
          full: true,
        })}
        {field('url', 'URL', text('url', { placeholder: 'https://example.com/health' }), {
          full: true,
        })}
        {field(
          'intervalMinutes',
          'Check every',
          <select
            id="intervalMinutes"
            name="intervalMinutes"
            value={values.intervalMinutes}
            onChange={handleChange}
          >
            {INTERVALS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} {minutes === 1 ? 'minute' : 'minutes'}
              </option>
            ))}
          </select>
        )}
        {field(
          'failureThreshold',
          'Mark down after',
          <select
            id="failureThreshold"
            name="failureThreshold"
            value={values.failureThreshold}
            onChange={handleChange}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} failed {n === 1 ? 'check' : 'checks'}
              </option>
            ))}
          </select>,
          { hint: 'Higher values reduce false alarms.' }
        )}
        {field(
          'expectedStatus',
          'Expected status code',
          text('expectedStatus', { type: 'number' })
        )}
        {field(
          'timeoutSeconds',
          'Timeout (seconds)',
          text('timeoutSeconds', { type: 'number' })
        )}

        <div className="form-section full">Alerts (optional)</div>
        {field(
          'alertEmail',
          'Alert email',
          text('alertEmail', { type: 'email', placeholder: 'oncall@example.com' }),
          { hint: 'Needs SMTP settings on the server.' }
        )}
        {field(
          'alertWebhookUrl',
          'Webhook URL',
          text('alertWebhookUrl', { placeholder: 'https://hooks.slack.com/...' }),
          { hint: 'Works with Slack and Discord-style webhooks.' }
        )}

        <div className="form-section full">Options</div>
        <div className="form-row form-row-inline">
          <input
            id="isActive"
            name="isActive"
            type="checkbox"
            checked={values.isActive}
            onChange={handleChange}
          />
          <label htmlFor="isActive">Monitoring active</label>
        </div>
        <div className="form-row form-row-inline">
          <input
            id="isPublic"
            name="isPublic"
            type="checkbox"
            checked={values.isPublic}
            onChange={handleChange}
          />
          <label htmlFor="isPublic">Show on public status page</label>
        </div>
      </div>
      <ErrorMessage message={formError} />
      <div className="form-actions">
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel} disabled={submitting}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export default ServiceForm;
