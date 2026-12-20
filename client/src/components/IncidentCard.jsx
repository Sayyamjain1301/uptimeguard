import { useState } from 'react';
import {
  acknowledgeIncident,
  addIncidentNote,
  addIncidentUpdate,
  getErrorMessage,
  setPostmortem,
} from '../api/client';
import { useToast } from '../context/ToastContext';
import { formatDate, formatDuration, formatRelative } from '../utils/format';
import ErrorMessage from './ErrorMessage';
import StatusBadge from './StatusBadge';

function IncidentCard({ incident, onUpdated }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [updateStatus, setUpdateStatus] = useState('investigating');
  const [updateText, setUpdateText] = useState('');
  const [updating, setUpdating] = useState(false);
  const [acking, setAcking] = useState(false);
  const [postmortem, setPostmortemText] = useState(incident.postmortem || '');
  const [savingPostmortem, setSavingPostmortem] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed.length < 1 || trimmed.length > 500) {
      setError('Note must be 1-500 characters');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const updated = await addIncidentNote(incident._id, trimmed);
      setText('');
      onUpdated(updated);
      toast.success('Note added');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAcknowledge = async () => {
    setAcking(true);
    setError('');
    try {
      onUpdated(await acknowledgeIncident(incident._id));
      toast.success('Incident acknowledged');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setAcking(false);
    }
  };

  const handlePostmortem = async (event) => {
    event.preventDefault();
    if (postmortem.length > 5000) {
      setError('Postmortem must be at most 5000 characters');
      return;
    }
    setSavingPostmortem(true);
    setError('');
    try {
      onUpdated(await setPostmortem(incident._id, postmortem.trim()));
      toast.success('Postmortem saved');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingPostmortem(false);
    }
  };

  const handleUpdate = async (event) => {
    event.preventDefault();
    const message = updateText.trim();
    if (message.length < 1 || message.length > 500) {
      setError('Update must be 1-500 characters');
      return;
    }
    setUpdating(true);
    setError('');
    try {
      const updated = await addIncidentUpdate(incident._id, {
        status: updateStatus,
        message,
      });
      setUpdateText('');
      onUpdated(updated);
      toast.success('Update posted to the status page');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className={`incident ${incident.status === 'OPEN' ? 'is-open' : ''}`}>
      <div className="incident-head">
        <span className="incident-title">
          {incident.service?.name || 'Deleted service'}
        </span>
        <StatusBadge status={incident.status} />
      </div>
      <div className="muted small">
        Started {formatDate(incident.startedAt)}
        {incident.resolvedAt &&
          ` - resolved ${formatDate(incident.resolvedAt)} (${formatDuration(incident.durationSeconds)})`}
      </div>
      <div className="small">Reason: {incident.reason || '-'}</div>
      {incident.status === 'OPEN' && (
        <div className="row" style={{ margin: '8px 0' }}>
          {incident.acknowledgedAt ? (
            <span className="badge badge-resolved">
              Acknowledged by {incident.acknowledgedBy?.name || 'someone'}{' '}
              {formatRelative(incident.acknowledgedAt)}
            </span>
          ) : (
            <button
              type="button"
              className="btn btn-small"
              onClick={handleAcknowledge}
              disabled={acking}
            >
              {acking ? 'Acknowledging...' : 'Acknowledge'}
            </button>
          )}
        </div>
      )}
      {incident.notes.length > 0 && (
        <ul className="notes">
          {incident.notes.map((note) => (
            <li key={note._id}>
              {note.text}{' '}
              <span className="muted small">({formatDate(note.createdAt)})</span>
            </li>
          ))}
        </ul>
      )}
      {incident.updates?.length > 0 && (
        <ul className="timeline" aria-label="Public updates">
          {[...incident.updates].reverse().map((update) => (
            <li key={update._id}>
              <span className="tl-status">{update.status}</span> {update.message}{' '}
              <span className="muted small">({formatDate(update.createdAt)})</span>
            </li>
          ))}
        </ul>
      )}
      <form
        className="update-form"
        onSubmit={handleUpdate}
        aria-label="Post a public update"
      >
        <select
          aria-label="Update status"
          value={updateStatus}
          onChange={(event) => setUpdateStatus(event.target.value)}
        >
          <option value="investigating">Investigating</option>
          <option value="identified">Identified</option>
          <option value="monitoring">Monitoring</option>
          <option value="resolved">Resolved</option>
        </select>
        <input
          aria-label="Public update"
          placeholder="Public update shown on the status page"
          value={updateText}
          onChange={(event) => setUpdateText(event.target.value)}
        />
        <button type="submit" className="btn btn-small" disabled={updating}>
          {updating ? 'Posting...' : 'Post update'}
        </button>
      </form>
      <form className="note-form" onSubmit={handleSubmit}>
        <input
          aria-label="Add a note"
          placeholder="Add a note (cause, fix...)"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="btn btn-small" disabled={saving}>
          {saving ? 'Adding...' : 'Add note'}
        </button>
      </form>
      {incident.deliveries?.length > 0 && (
        <details className="deliveries">
          <summary>Alert log ({incident.deliveries.length})</summary>
          <ul>
            {incident.deliveries.map((d, i) => (
              <li key={`${d.at}-${i}`}>
                <span
                  className={`badge ${d.ok ? 'badge-resolved' : d.skipped ? 'badge-warn' : 'badge-open'}`}
                >
                  {d.ok ? 'sent' : d.skipped ? 'skipped' : 'failed'}
                </span>{' '}
                {d.event} via {d.channel}: <span className="muted">{d.message}</span>{' '}
                <span className="muted small">({formatDate(d.at)})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {incident.status === 'RESOLVED' && (
        <form
          className="postmortem-form"
          onSubmit={handlePostmortem}
          aria-label="Write postmortem"
        >
          <label htmlFor={`pm-${incident._id}`}>
            Postmortem (shown on the status page)
          </label>
          <textarea
            id={`pm-${incident._id}`}
            rows={3}
            maxLength={5000}
            placeholder="What happened, why, and what changes now"
            value={postmortem}
            onChange={(event) => setPostmortemText(event.target.value)}
          />
          <button type="submit" className="btn btn-small" disabled={savingPostmortem}>
            {savingPostmortem ? 'Saving...' : 'Save postmortem'}
          </button>
        </form>
      )}
      <ErrorMessage message={error} />
    </div>
  );
}

export default IncidentCard;
