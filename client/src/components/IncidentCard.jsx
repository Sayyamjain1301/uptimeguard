import { useState } from 'react';
import { addIncidentNote, getErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { formatDate, formatDuration } from '../utils/format';
import ErrorMessage from './ErrorMessage';
import StatusBadge from './StatusBadge';

function IncidentCard({ incident, onUpdated }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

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
      <ErrorMessage message={error} />
    </div>
  );
}

export default IncidentCard;
