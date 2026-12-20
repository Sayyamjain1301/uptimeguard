import { useMemo, useState } from 'react';
import { getErrorMessage, importServices } from '../api/client';
import { parseUrlList } from '../utils/urlList';
import ErrorMessage from './ErrorMessage';
import Modal from './Modal';

const CHUNK = 50;

// Paste a list of links, tick the ones to monitor, add them all at once.
function BulkAddModal({ onClose, onDone }) {
  const [text, setText] = useState('');
  const [unticked, setUnticked] = useState([]);
  const [interval, setInterval] = useState(5);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { rows, ignored } = useMemo(() => parseUrlList(text), [text]);
  const chosen = rows.filter((row) => !unticked.includes(row.url));

  const toggle = (url) =>
    setUnticked((list) =>
      list.includes(url) ? list.filter((u) => u !== url) : [...list, url]
    );

  const handleAdd = async () => {
    setBusy(true);
    setError('');
    try {
      let created = 0;
      const skipped = [];
      const payload = chosen.map((row) => ({
        name: row.name,
        url: row.url,
        intervalMinutes: Number(interval),
      }));
      for (let i = 0; i < payload.length; i += CHUNK) {
        const result = await importServices(payload.slice(i, i + CHUNK));
        created += result.created;
        skipped.push(...result.skipped);
      }
      onDone({ created, skipped });
    } catch (err) {
      setError(getErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="Add many websites" onClose={onClose}>
      <div className="form">
        <div className="form-row">
          <label htmlFor="bulkLinks">Paste links</label>
          <textarea
            id="bulkLinks"
            rows={5}
            placeholder={'https://example.com\nhttps://github.com\nwikipedia.org'}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <span className="hint">
            One per line, or separated by spaces or commas. Using Chrome or Edge? The
            browser extension in the project&apos;s <code>extension/</code> folder can
            list your open tabs for you.
          </span>
        </div>

        {rows.length > 0 && (
          <>
            <div className="bulk-find-head">
              <strong>
                {chosen.length} of {rows.length} link{rows.length === 1 ? '' : 's'}{' '}
                selected
              </strong>
              <label className="row small">
                Check every
                <select
                  aria-label="Check every"
                  value={interval}
                  onChange={(event) => setInterval(event.target.value)}
                  style={{ width: 'auto' }}
                >
                  <option value="1">1 min</option>
                  <option value="5">5 min</option>
                  <option value="15">15 min</option>
                  <option value="60">1 hour</option>
                </select>
              </label>
            </div>
            <ul className="found-links" aria-label="Links found">
              {rows.map((row) => (
                <li key={row.url}>
                  <input
                    id={`link-${row.url}`}
                    type="checkbox"
                    checked={!unticked.includes(row.url)}
                    onChange={() => toggle(row.url)}
                  />
                  <label htmlFor={`link-${row.url}`}>
                    <span className="found-name">{row.name}</span>
                    <span className="found-url muted small">{row.url}</span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
        {ignored.length > 0 && (
          <p className="hint">
            Ignored (not web links): {ignored.slice(0, 5).join(', ')}
            {ignored.length > 5 ? ` and ${ignored.length - 5} more` : ''}
          </p>
        )}
        <ErrorMessage message={error} />
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleAdd}
            disabled={busy || chosen.length === 0}
          >
            {busy ? 'Adding...' : `Monitor ${chosen.length} selected`}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default BulkAddModal;
