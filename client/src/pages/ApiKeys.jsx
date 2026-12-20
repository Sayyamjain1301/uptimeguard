import { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, Trash2 } from 'lucide-react';
import {
  API_BASE,
  createApiKey,
  deleteApiKey,
  getApiKeys,
  getErrorMessage,
} from '../api/client';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import ErrorMessage from '../components/ErrorMessage';
import { PageSkeleton } from '../components/Skeleton';
import { useToast } from '../context/ToastContext';
import { formatDate, formatRelative } from '../utils/format';

function ApiKeys() {
  const toast = useToast();
  const [keys, setKeys] = useState([]);
  const [name, setName] = useState('');
  const [scope, setScope] = useState('write');
  const [newKey, setNewKey] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState(null);

  const load = useCallback(async () => {
    try {
      setKeys(await getApiKeys());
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

  const handleCreate = async (event) => {
    event.preventDefault();
    if (name.trim().length < 2) {
      setError('Name must be at least 2 characters');
      return;
    }
    setCreating(true);
    setError('');
    try {
      setNewKey(await createApiKey(name.trim(), scope));
      setName('');
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteApiKey(toDelete.id);
      toast.success('API key revoked');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    setToDelete(null);
  };

  const copy = async (text) => {
    await navigator.clipboard?.writeText(text);
    toast.success('Copied');
  };

  if (loading) return <PageSkeleton />;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>API keys</h1>
          <p className="page-sub">
            Let scripts and CI pipelines use the API without your password.
          </p>
        </div>
      </div>
      <ErrorMessage message={error} />

      {newKey && (
        <div className="key-reveal" role="status">
          <strong>Copy your new key now. It will not be shown again.</strong>
          <div className="copy-box" style={{ marginTop: 10 }}>
            <code>{newKey.key}</code>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => copy(newKey.key)}
            >
              <Copy size={14} /> Copy
            </button>
          </div>
        </div>
      )}

      <section className="panel">
        <h2>Create a key</h2>
        <form
          className="row"
          onSubmit={handleCreate}
          style={{ alignItems: 'flex-start' }}
        >
          <input
            aria-label="Key name"
            placeholder="e.g. GitHub Actions"
            value={name}
            onChange={(event) => setName(event.target.value)}
            style={{ maxWidth: 320 }}
          />
          <select
            aria-label="Key access"
            value={scope}
            onChange={(event) => setScope(event.target.value)}
            style={{ width: 'auto' }}
          >
            <option value="write">Full access</option>
            <option value="read">Read-only</option>
          </select>
          <button type="submit" className="btn btn-primary" disabled={creating}>
            {creating ? 'Creating...' : 'Create key'}
          </button>
        </form>
        <div className="code-block">{`curl ${API_BASE}/services -H "X-API-Key: ug_your_key_here"`}</div>
      </section>

      <section className="panel">
        <h2>Your keys</h2>
        {keys.length === 0 ? (
          <EmptyState icon={KeyRound} title="No API keys yet">
            Create a key to call the API from scripts.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Key</th>
                  <th>Access</th>
                  <th>Created</th>
                  <th>Last used</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => (
                  <tr key={key.id}>
                    <td>{key.name}</td>
                    <td>
                      <code>{key.prefix}...</code>
                    </td>
                    <td>{key.scope === 'read' ? 'Read-only' : 'Full'}</td>
                    <td className="small">{formatDate(key.createdAt)}</td>
                    <td className="small">
                      {key.lastUsedAt ? formatRelative(key.lastUsedAt) : 'never'}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-small btn-icon btn-danger"
                        aria-label={`Revoke ${key.name}`}
                        onClick={() => setToDelete(key)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {toDelete && (
        <ConfirmDialog
          title="Revoke API key?"
          message={`"${toDelete.name}" will stop working immediately.`}
          confirmLabel="Revoke"
          onConfirm={handleDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  );
}

export default ApiKeys;
