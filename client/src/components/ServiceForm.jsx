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

  const field = (name, label, input) => (
    <div className="form-row">
      <label htmlFor={name}>{label}</label>
      {input}
      {errors[name] && (
        <span className="field-error" role="alert">
          {errors[name]}
        </span>
      )}
    </div>
  );

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {field(
        'name',
        'Name',
        <input id="name" name="name" value={values.name} onChange={handleChange} />
      )}
      {field(
        'url',
        'URL',
        <input
          id="url"
          name="url"
          placeholder="https://example.com/health"
          value={values.url}
          onChange={handleChange}
        />
      )}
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
        'expectedStatus',
        'Expected status code',
        <input
          id="expectedStatus"
          name="expectedStatus"
          type="number"
          value={values.expectedStatus}
          onChange={handleChange}
        />
      )}
      {field(
        'timeoutSeconds',
        'Timeout (seconds)',
        <input
          id="timeoutSeconds"
          name="timeoutSeconds"
          type="number"
          value={values.timeoutSeconds}
          onChange={handleChange}
        />
      )}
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
      <ErrorMessage message={formError} />
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving...' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel} disabled={submitting}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

export default ServiceForm;
