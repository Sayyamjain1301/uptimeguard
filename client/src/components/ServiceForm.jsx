import { useState } from 'react';
import { getErrorMessage, getFieldErrors } from '../api/client';
import { INTERVALS, parseHeaders, parseTags, validateService } from '../utils/validation';
import ErrorMessage from './ErrorMessage';

const TYPES = [
  { value: 'http', label: 'Website / API (HTTP)' },
  { value: 'tcp', label: 'TCP port' },
  { value: 'heartbeat', label: 'Heartbeat (cron job)' },
];

const HOURS = [
  ['', 'Off'],
  ...Array.from({ length: 24 }, (_, h) => [h, `${String(h).padStart(2, '0')}:00`]),
];

const EMPTY = {
  type: 'http',
  name: '',
  url: '',
  intervalMinutes: 5,
  expectedStatus: 200,
  timeoutSeconds: 10,
  failureThreshold: 1,
  method: 'GET',
  headersText: '',
  requestBody: '',
  keyword: '',
  keywordMode: '',
  slowThresholdMs: '',
  tagsText: '',
  group: '',
  runbookUrl: '',
  quietHoursStart: '',
  quietHoursEnd: '',
  alertWebhookUrl: '',
  alertWebhookType: 'generic',
  webhookSecret: '',
  alertEmail: '',
  escalationMinutes: 0,
  escalationWebhookUrl: '',
  escalationEmail: '',
  reminderMinutes: 0,
  slaTargetPercent: '',
  isPublic: false,
  isActive: true,
};

// Turns a saved service into form values (arrays become editable text).
const toFormValues = (service = {}) => ({
  ...EMPTY,
  ...service,
  slowThresholdMs: service.slowThresholdMs ?? '',
  slaTargetPercent: service.slaTargetPercent ?? '',
  quietHoursStart: service.quietHoursStart ?? '',
  quietHoursEnd: service.quietHoursEnd ?? '',
  webhookSecret: '',
  headersText: (service.requestHeaders || [])
    .map((h) => `${h.name}: ${h.value}`)
    .join('\n'),
  tagsText: (service.tags || []).join(', '),
});

function ServiceForm({ initialValues, submitLabel = 'Save', onSubmit, onCancel }) {
  const isEdit = Boolean(initialValues?._id);
  const [values, setValues] = useState(() => toFormValues(initialValues));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [clearSecret, setClearSecret] = useState(false);
  const { type } = values;

  const handleChange = (event) => {
    const { name, value, type: inputType, checked } = event.target;
    setValues((prev) => ({
      ...prev,
      [name]: inputType === 'checkbox' ? checked : value,
    }));
  };

  const buildPayload = () => {
    const payload = {
      name: values.name.trim(),
      intervalMinutes: Number(values.intervalMinutes),
      timeoutSeconds: Number(values.timeoutSeconds),
      failureThreshold: Number(values.failureThreshold),
      tags: parseTags(values.tagsText),
      group: values.group.trim(),
      runbookUrl: values.runbookUrl.trim(),
      quietHoursStart:
        values.quietHoursStart === '' ? null : Number(values.quietHoursStart),
      quietHoursEnd: values.quietHoursEnd === '' ? null : Number(values.quietHoursEnd),
      alertWebhookUrl: values.alertWebhookUrl.trim(),
      alertWebhookType: values.alertWebhookType,
      alertEmail: values.alertEmail.trim(),
      escalationMinutes: Number(values.escalationMinutes || 0),
      escalationWebhookUrl: values.escalationWebhookUrl.trim(),
      escalationEmail: values.escalationEmail.trim(),
      reminderMinutes: Number(values.reminderMinutes || 0),
      slaTargetPercent:
        values.slaTargetPercent === '' ? null : Number(values.slaTargetPercent),
      isPublic: values.isPublic,
      isActive: values.isActive,
    };
    // The secret is write-only: leave the field out to keep the saved one.
    if (clearSecret) payload.webhookSecret = '';
    else if (values.webhookSecret) payload.webhookSecret = values.webhookSecret;
    if (!isEdit) payload.type = type;
    if (type !== 'heartbeat') payload.url = values.url.trim();
    if (type === 'http') {
      Object.assign(payload, {
        expectedStatus: Number(values.expectedStatus),
        method: values.method,
        requestHeaders: parseHeaders(values.headersText).headers,
        requestBody: values.method === 'POST' ? values.requestBody : '',
        keyword: values.keywordMode ? values.keyword.trim() : '',
        keywordMode: values.keywordMode,
        slowThresholdMs:
          values.slowThresholdMs === '' ? null : Number(values.slowThresholdMs),
      });
    }
    return payload;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validateService(values);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      await onSubmit(buildPayload());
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

  const select = (name, options) => (
    <select id={name} name={name} value={values[name]} onChange={handleChange}>
      {options.map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <div className="form-grid">
        {field(
          'type',
          'Monitor type',
          <select
            id="type"
            name="type"
            value={type}
            onChange={handleChange}
            disabled={isEdit}
          >
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>,
          {
            full: true,
            hint: isEdit ? 'The type cannot be changed after creating.' : undefined,
          }
        )}
        {field('name', 'Name', text('name', { placeholder: 'Payments API' }), {
          full: true,
        })}
        {type !== 'heartbeat' &&
          field(
            'url',
            type === 'tcp' ? 'Address' : 'URL',
            text('url', {
              placeholder:
                type === 'tcp'
                  ? 'tcp://db.example.com:5432'
                  : 'https://example.com/health',
            }),
            { full: true }
          )}
        {type === 'heartbeat' && (
          <p className="hint full">
            A secret ping address is created for you after saving. Your cron job calls it
            when it finishes. If no ping arrives in time, the service goes down.
          </p>
        )}
        {field(
          'intervalMinutes',
          type === 'heartbeat' ? 'Expect a ping every' : 'Check every',
          select(
            'intervalMinutes',
            INTERVALS.map((m) => [m, `${m} ${m === 1 ? 'minute' : 'minutes'}`])
          )
        )}
        {field(
          'failureThreshold',
          'Mark down after',
          select(
            'failureThreshold',
            [1, 2, 3, 4, 5].map((n) => [n, `${n} failed ${n === 1 ? 'check' : 'checks'}`])
          ),
          { hint: 'Higher values reduce false alarms.' }
        )}
        {type !== 'heartbeat' &&
          field(
            'timeoutSeconds',
            'Timeout (seconds)',
            text('timeoutSeconds', { type: 'number' })
          )}
        {type === 'http' && (
          <>
            {field(
              'expectedStatus',
              'Expected status code',
              text('expectedStatus', { type: 'number' })
            )}
            {field(
              'method',
              'Method',
              select('method', [
                ['GET', 'GET'],
                ['HEAD', 'HEAD'],
                ['POST', 'POST'],
              ])
            )}
            {field(
              'slowThresholdMs',
              'Slow if slower than (ms)',
              text('slowThresholdMs', {
                type: 'number',
                placeholder: 'Optional, e.g. 800',
              }),
              { hint: 'Flags slow responses without opening an incident.' }
            )}
            <div className="form-section full">Content check (optional)</div>
            {field(
              'keywordMode',
              'Response body must',
              select('keywordMode', [
                ['', 'Not be checked'],
                ['contains', 'Contain the keyword'],
                ['absent', 'Not contain the keyword'],
              ])
            )}
            {field(
              'keyword',
              'Keyword',
              text('keyword', { placeholder: 'e.g. Welcome' })
            )}
            <div className="form-section full">Request (optional)</div>
            {field(
              'headersText',
              'Headers',
              <textarea
                id="headersText"
                name="headersText"
                rows={3}
                placeholder={'Authorization: Bearer token\nX-Env: prod'}
                value={values.headersText}
                onChange={handleChange}
                aria-invalid={Boolean(errors.headersText)}
              />,
              { full: true, hint: 'One per line as Name: value (up to 5).' }
            )}
            {values.method === 'POST' &&
              field(
                'requestBody',
                'Request body',
                <textarea
                  id="requestBody"
                  name="requestBody"
                  rows={3}
                  value={values.requestBody}
                  onChange={handleChange}
                />,
                { full: true }
              )}
          </>
        )}

        <div className="form-section full">Organise</div>
        {field('tagsText', 'Tags', text('tagsText', { placeholder: 'prod, api' }), {
          full: true,
          hint: 'Comma separated, up to 5. Use them to filter the dashboard.',
        })}

        {field(
          'group',
          'Status page group',
          text('group', { placeholder: 'e.g. Core, Payments' }),
          {
            hint: 'Services in the same group are listed together on your public page.',
          }
        )}
        {field(
          'runbookUrl',
          'Runbook link',
          text('runbookUrl', {
            placeholder: 'https://wiki.example.com/runbooks/payments',
          }),
          { hint: 'Added to every alert so whoever is on call knows where to start.' }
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
          {
            hint: 'Called when an incident opens or resolves. Telegram: https://api.telegram.org/bot<token>/sendMessage?chat_id=<id>',
          }
        )}
        {field(
          'alertWebhookType',
          'Webhook format',
          select('alertWebhookType', [
            ['generic', 'Generic JSON'],
            ['slack', 'Slack'],
            ['discord', 'Discord'],
            ['teams', 'Microsoft Teams'],
            ['telegram', 'Telegram'],
          ])
        )}
        {field(
          'webhookSecret',
          'Signing secret',
          text('webhookSecret', {
            type: 'password',
            autoComplete: 'new-password',
            placeholder: initialValues?.webhookSecretSet
              ? 'A secret is saved (type to replace)'
              : 'Optional',
          }),
          {
            hint: 'Adds an X-UptimeGuard-Signature header (HMAC-SHA256) so you can verify requests.',
          }
        )}
        {initialValues?.webhookSecretSet && (
          <div className="form-row form-row-inline full">
            <input
              id="clearSecret"
              type="checkbox"
              checked={clearSecret}
              onChange={(event) => setClearSecret(event.target.checked)}
            />
            <label htmlFor="clearSecret">Remove the saved signing secret</label>
          </div>
        )}

        <div className="form-section full">Escalation and reminders (optional)</div>
        {field(
          'escalationMinutes',
          'Escalate after (minutes)',
          text('escalationMinutes', { type: 'number', min: 0 }),
          {
            hint: '0 = off. Alerts these contacts if nobody acknowledges the incident in time.',
          }
        )}
        {field(
          'reminderMinutes',
          'Remind every',
          select('reminderMinutes', [
            [0, 'Never'],
            [15, '15 minutes'],
            [30, '30 minutes'],
            [60, '1 hour'],
            [240, '4 hours'],
            [1440, '24 hours'],
          ]),
          { hint: 'While the incident is open and not acknowledged.' }
        )}
        {field(
          'escalationEmail',
          'Escalation email',
          text('escalationEmail', { type: 'email', placeholder: 'manager@example.com' })
        )}
        {field(
          'escalationWebhookUrl',
          'Escalation webhook',
          text('escalationWebhookUrl', { placeholder: 'https://hooks.slack.com/...' })
        )}

        {field(
          'quietHoursStart',
          'Quiet hours from (UTC)',
          select('quietHoursStart', HOURS),
          {
            hint: 'No reminders during this window. The first alert still goes out.',
          }
        )}
        {field(
          'quietHoursEnd',
          'Quiet hours until (UTC)',
          select('quietHoursEnd', HOURS)
        )}

        <div className="form-section full">Reliability goal (optional)</div>
        {field(
          'slaTargetPercent',
          'SLA target (% uptime)',
          text('slaTargetPercent', {
            type: 'number',
            step: '0.01',
            placeholder: 'e.g. 99.9',
          }),
          { hint: 'Reports show if you met it and how much error budget is left.' }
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
