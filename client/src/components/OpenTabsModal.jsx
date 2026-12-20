import { useCallback, useEffect, useState } from 'react';
import { exportServices, getErrorMessage, importServices } from '../api/client';
import { fetchOpenTabs, isExtensionInstalled } from '../utils/extensionBridge';
import { chunk, tabsToCandidates, toImportPayload } from '../utils/tabs';
import ErrorMessage from './ErrorMessage';
import Modal from './Modal';

// "Fetch open tabs": asks the browser extension for the tabs, lists them with tick boxes and
// adds the ticked ones as monitors.
function OpenTabsModal({ onClose, onDone }) {
  const [state, setState] = useState('loading'); // loading | missing | ready
  const [rows, setRows] = useState([]);
  const [allWindows, setAllWindows] = useState(false);
  const [interval, setInterval] = useState(5);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (everyWindow) => {
    setError('');
    setState('loading');
    if (!(await isExtensionInstalled())) {
      setState('missing');
      return;
    }
    try {
      const [tabs, mine] = await Promise.all([
        fetchOpenTabs(everyWindow),
        exportServices(),
      ]);
      const monitored = (mine.services || []).map((s) => s.url).filter(Boolean);
      setRows(
        tabsToCandidates(tabs, monitored).map((r) => ({
          ...r,
          checked: !r.already && !r.local,
        }))
      );
      setState('ready');
    } catch (err) {
      setError(err.response ? getErrorMessage(err) : err.message);
      setState('ready');
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const selectable = rows.filter((r) => !r.already && !r.local);
  const chosen = selectable.filter((r) => r.checked);
  const toggle = (url) =>
    setRows((list) =>
      list.map((r) => (r.url === url ? { ...r, checked: !r.checked } : r))
    );
  const toggleAll = (checked) =>
    setRows((list) => list.map((r) => (r.already || r.local ? r : { ...r, checked })));

  const handleAdd = async () => {
    setBusy(true);
    setError('');
    try {
      let created = 0;
      const skipped = [];
      for (const part of chunk(toImportPayload(chosen, Number(interval)), 50)) {
        const result = await importServices(part);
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
    <Modal title="Fetch open tabs" onClose={onClose}>
      <div className="form">
        {state === 'loading' && <p className="muted">Looking for your open tabs...</p>}

        {state === 'missing' && (
          <div className="extension-help" role="status">
            <p>
              <strong>Install the UptimeGuard extension once</strong> so this button can
              see your open tabs. Websites cannot read your tabs on their own, only an
              extension can.
            </p>
            <ol>
              <li>
                Open <code>brave://extensions</code> (Chrome:{' '}
                <code>chrome://extensions</code>, Edge: <code>edge://extensions</code>)
                and switch on <strong>Developer mode</strong>.
              </li>
              <li>
                Click <strong>Load unpacked</strong> and choose the <code>extension</code>{' '}
                folder of this project.
              </li>
              <li>Come back here, reload this page and click Fetch open tabs again.</li>
            </ol>
            <button type="button" className="btn" onClick={() => load(allWindows)}>
              I installed it, check again
            </button>
          </div>
        )}

        {state === 'ready' && (
          <>
            <div className="bulk-find-head">
              <strong>
                {rows.length
                  ? `${chosen.length} of ${selectable.length} selected`
                  : 'No web pages are open'}
              </strong>
              <label className="row small">
                <input
                  type="checkbox"
                  checked={allWindows}
                  onChange={(event) => {
                    setAllWindows(event.target.checked);
                    load(event.target.checked);
                  }}
                />
                Include other windows
              </label>
            </div>
            {rows.length > 0 && (
              <>
                <div className="bulk-find-head">
                  <label className="row small">
                    <input
                      type="checkbox"
                      aria-label="Select all tabs"
                      checked={
                        selectable.length > 0 && chosen.length === selectable.length
                      }
                      onChange={(event) => toggleAll(event.target.checked)}
                    />
                    Select all
                  </label>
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
                <ul className="found-links" aria-label="Open tabs">
                  {rows.map((row) => (
                    <li
                      key={row.url}
                      className={row.already || row.local ? 'is-disabled' : ''}
                    >
                      <input
                        id={`tab-${row.url}`}
                        type="checkbox"
                        disabled={row.already || row.local}
                        checked={Boolean(row.checked)}
                        onChange={() => toggle(row.url)}
                      />
                      <label htmlFor={`tab-${row.url}`}>
                        <span className="found-name">
                          {row.name}
                          {row.already && (
                            <span className="badge badge-resolved">
                              already monitored
                            </span>
                          )}
                          {row.local && (
                            <span className="badge badge-warn">local address</span>
                          )}
                        </span>
                        <span className="found-url muted small">{row.url}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}

        <ErrorMessage message={error} />
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {state === 'ready' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleAdd}
              disabled={busy || chosen.length === 0}
            >
              {busy ? 'Adding...' : `Monitor ${chosen.length} selected`}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

export default OpenTabsModal;
