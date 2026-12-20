import { useCallback, useEffect, useState } from 'react';
import { Download, Mail, ShieldCheck, Trash2 } from 'lucide-react';
import {
  changePassword,
  deleteAccount,
  badgeUrl,
  deleteSubscriber,
  disableTwoFactor,
  enableTwoFactor,
  exportMyData,
  getErrorMessage,
  getFieldErrors,
  getSubscribers,
  sendDigestNow,
  startTwoFactor,
  updateProfile,
} from '../api/client';
import ErrorMessage from '../components/ErrorMessage';
import Modal from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { saveFile } from '../utils/download';
import { formatDate } from '../utils/format';
import { validatePasswordChange } from '../utils/validation';

function ProfileSection() {
  const { user, setUserData } = useAuth();
  const toast = useToast();
  const [values, setValues] = useState({
    name: user.name,
    statusTitle: user.statusTitle || '',
    statusDescription: user.statusDescription || '',
    statusAnnouncement: user.statusAnnouncement || '',
    statusAccent: user.statusAccent || '',
    statusSlug: user.statusSlug || '',
    weeklyDigest: Boolean(user.weeklyDigest),
  });
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const handleChange = (event) =>
    setValues((prev) => ({ ...prev, [event.target.name]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (values.name.trim().length < 2) {
      setErrors({ name: 'Name must be at least 2 characters' });
      return;
    }
    setSaving(true);
    setError('');
    setErrors({});
    try {
      setUserData(await updateProfile(values));
      toast.success('Profile saved');
    } catch (err) {
      setErrors(getFieldErrors(err));
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel">
      <h2>Profile and public status page</h2>
      <form className="form" onSubmit={handleSubmit} noValidate style={{ maxWidth: 560 }}>
        <div className="form-row">
          <label htmlFor="name">Your name</label>
          <input
            id="name"
            name="name"
            value={values.name}
            onChange={handleChange}
            aria-invalid={Boolean(errors.name)}
          />
          {errors.name && <span className="field-error">{errors.name}</span>}
        </div>
        <div className="form-row">
          <label htmlFor="statusTitle">Status page title</label>
          <input
            id="statusTitle"
            name="statusTitle"
            placeholder={user.name}
            value={values.statusTitle}
            onChange={handleChange}
          />
          <span className="hint">
            Shown at the top of your public page. Leave empty to use your name.
          </span>
        </div>
        <div className="form-row">
          <label htmlFor="statusDescription">Status page description</label>
          <input
            id="statusDescription"
            name="statusDescription"
            value={values.statusDescription}
            onChange={handleChange}
          />
        </div>
        <div className="form-row">
          <label htmlFor="statusSlug">Status page address</label>
          <input
            id="statusSlug"
            name="statusSlug"
            value={values.statusSlug}
            onChange={handleChange}
            aria-invalid={Boolean(errors.statusSlug)}
          />
          <span className="hint">
            3-30 lowercase letters, digits or dashes. Your public page lives at /status/
            {values.statusSlug || 'your-name'}. Changing it breaks the old link.
          </span>
          {errors.statusSlug && <span className="field-error">{errors.statusSlug}</span>}
        </div>
        <div className="form-row">
          <label htmlFor="statusAnnouncement">Status page announcement</label>
          <input
            id="statusAnnouncement"
            name="statusAnnouncement"
            placeholder="e.g. Planned upgrade on Friday 22:00 UTC"
            value={values.statusAnnouncement}
            onChange={handleChange}
          />
          <span className="hint">
            A banner at the top of your public page. Leave empty for none.
          </span>
          {errors.statusAnnouncement && (
            <span className="field-error">{errors.statusAnnouncement}</span>
          )}
        </div>
        <div className="form-row">
          <label htmlFor="statusAccent">Accent colour</label>
          <div className="row">
            <input
              id="statusAccentPicker"
              type="color"
              aria-label="Pick accent colour"
              value={values.statusAccent || '#4f46e5'}
              onChange={(event) =>
                setValues((prev) => ({ ...prev, statusAccent: event.target.value }))
              }
              style={{ width: 48, padding: 2 }}
            />
            <input
              id="statusAccent"
              name="statusAccent"
              placeholder="#4f46e5"
              value={values.statusAccent}
              onChange={handleChange}
              style={{ maxWidth: 140 }}
            />
          </div>
          {errors.statusAccent && (
            <span className="field-error">{errors.statusAccent}</span>
          )}
        </div>
        <div className="form-row form-row-inline">
          <input
            id="weeklyDigest"
            name="weeklyDigest"
            type="checkbox"
            checked={values.weeklyDigest}
            onChange={(event) =>
              setValues((prev) => ({ ...prev, weeklyDigest: event.target.checked }))
            }
          />
          <label htmlFor="weeklyDigest">
            Email me a weekly summary (Mondays, 08:00 UTC)
          </label>
        </div>
        <ErrorMessage message={error} />
        <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save profile'}
          </button>
        </div>
      </form>
    </section>
  );
}

function BadgeSection() {
  const { user } = useAuth();
  const toast = useToast();
  const snippet = `![status](${badgeUrl(user.statusSlug)})`;
  const sendNow = async () => {
    try {
      await sendDigestNow();
      toast.success('Summary sent to your email');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  return (
    <section className="panel">
      <h2>Status badge and summary email</h2>
      <p className="muted small">
        Show your live status in a README or website. Paste this Markdown:
      </p>
      <div className="copy-box">
        <img src={badgeUrl(user.statusSlug)} alt="Current status badge" height="20" />
        <code>{snippet}</code>
      </div>
      <p className="muted small" style={{ marginTop: 14 }}>
        Want to see the weekly summary now?
      </p>
      <button type="button" className="btn" onClick={sendNow}>
        <Mail size={16} /> Email me the summary now
      </button>
    </section>
  );
}

function TwoFactorSection() {
  const { user, setUserData } = useAuth();
  const toast = useToast();
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action, success) => {
    setBusy(true);
    setError('');
    try {
      await action();
      toast.success(success);
      setCode('');
      setPassword('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const begin = () =>
    run(async () => setSetup(await startTwoFactor()), 'Scan or enter the key below');
  const enable = (event) => {
    event.preventDefault();
    return run(async () => {
      setUserData(await enableTwoFactor(code.trim()));
      setSetup(null);
    }, 'Two-factor login is on');
  };
  const disable = (event) => {
    event.preventDefault();
    return run(
      async () => setUserData(await disableTwoFactor(password, code.trim())),
      'Two-factor login is off'
    );
  };

  return (
    <section className="panel">
      <h2>
        <ShieldCheck size={18} style={{ verticalAlign: '-3px' }} /> Two-factor login
      </h2>
      {user.twoFactorEnabled ? (
        <form className="form" onSubmit={disable} style={{ maxWidth: 420 }}>
          <p className="muted small">
            On. Logging in needs a code from your authenticator app. To turn it off enter
            your password and a current code.
          </p>
          <div className="form-row">
            <label htmlFor="tfPassword">Password</label>
            <input
              id="tfPassword"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <div className="form-row">
            <label htmlFor="tfCode">Authentication code</label>
            <input
              id="tfCode"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </div>
          <ErrorMessage message={error} />
          <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="submit" className="btn btn-danger" disabled={busy}>
              Turn off two-factor
            </button>
          </div>
        </form>
      ) : setup ? (
        <form className="form" onSubmit={enable} style={{ maxWidth: 520 }}>
          <p className="muted small">
            In your authenticator app (Google Authenticator, 1Password, Authy...) add an
            account with this key, then enter the 6 digit code it shows.
          </p>
          <div className="copy-box">
            <code aria-label="Setup key">{setup.secret}</code>
          </div>
          <div className="form-row">
            <label htmlFor="tfCode">Authentication code</label>
            <input
              id="tfCode"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </div>
          <ErrorMessage message={error} />
          <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Turn on two-factor
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="muted small">
            Add a second step at login: a 6 digit code from an authenticator app.
          </p>
          <ErrorMessage message={error} />
          <button type="button" className="btn" onClick={begin} disabled={busy}>
            Set up two-factor login
          </button>
        </>
      )}
    </section>
  );
}

function DataSection() {
  const toast = useToast();
  const handleDownload = async () => {
    try {
      saveFile(JSON.stringify(await exportMyData(), null, 2), 'uptimeguard-my-data.json');
      toast.success('Your data was downloaded');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  return (
    <section className="panel">
      <h2>Your data</h2>
      <p className="muted small">
        Download everything we store about your account (services, incidents, maintenance,
        activity) as one JSON file. Passwords and secrets are never included.
      </p>
      <button type="button" className="btn" onClick={handleDownload}>
        <Download size={16} /> Download my data
      </button>
    </section>
  );
}

function PasswordSection() {
  const { applySession } = useAuth();
  const toast = useToast();
  const [values, setValues] = useState({ currentPassword: '', newPassword: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleChange = (event) =>
    setValues((prev) => ({ ...prev, [event.target.name]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validatePasswordChange(values);
    setErrors(found);
    setError('');
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      applySession(await changePassword(values));
      setValues({ currentPassword: '', newPassword: '' });
      toast.success('Password changed. Other devices were signed out.');
    } catch (err) {
      setErrors({ currentPassword: getFieldErrors(err).password });
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const input = (name, label, autoComplete) => (
    <div className="form-row">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type="password"
        autoComplete={autoComplete}
        value={values[name]}
        onChange={handleChange}
        aria-invalid={Boolean(errors[name])}
      />
      {errors[name] && (
        <span className="field-error" role="alert">
          {errors[name]}
        </span>
      )}
    </div>
  );

  return (
    <section className="panel">
      <h2>Change password</h2>
      <form className="form" onSubmit={handleSubmit} noValidate style={{ maxWidth: 560 }}>
        {input('currentPassword', 'Current password', 'current-password')}
        {input('newPassword', 'New password', 'new-password')}
        <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Change password'}
          </button>
        </div>
        <ErrorMessage message={error} />
      </form>
    </section>
  );
}

function SubscribersSection() {
  const toast = useToast();
  const [subscribers, setSubscribers] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setSubscribers(await getSubscribers());
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (subscriber) => {
    try {
      await deleteSubscriber(subscriber.id);
      toast.success('Subscriber removed');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <section className="panel">
      <h2>Status page subscribers</h2>
      <ErrorMessage message={error} />
      {subscribers.length === 0 ? (
        <p className="muted">
          Nobody has subscribed yet. Visitors can sign up for email updates on your public
          status page (needs SMTP settings on the server).
        </p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Status</th>
                <th>Since</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {subscribers.map((s) => (
                <tr key={s.id}>
                  <td>{s.email}</td>
                  <td>
                    <span
                      className={`badge ${s.status === 'confirmed' ? 'badge-up' : 'badge-unknown'}`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="small">{formatDate(s.createdAt)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-small btn-icon btn-danger"
                      aria-label={`Remove ${s.email}`}
                      onClick={() => remove(s)}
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
  );
}

function DangerSection() {
  const { logout } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleDelete = async (event) => {
    event.preventDefault();
    if (!password) {
      setError('Enter your password to confirm');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await deleteAccount(password);
      toast.success('Your account was deleted');
      logout();
    } catch (err) {
      setError(getFieldErrors(err).password || getErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2>Delete account</h2>
      <p className="muted">
        Permanently deletes your account, services, check history, incidents, API keys and
        subscribers. This cannot be undone.
      </p>
      <button
        type="button"
        className="btn btn-danger"
        style={{ marginTop: 12 }}
        onClick={() => setOpen(true)}
      >
        <Trash2 size={15} /> Delete my account
      </button>
      {open && (
        <Modal title="Delete your account?" onClose={() => setOpen(false)} narrow>
          <form className="form" onSubmit={handleDelete} noValidate>
            <div className="form-row">
              <label htmlFor="confirmPassword">Enter your password to confirm</label>
              <input
                id="confirmPassword"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            {error && (
              <span className="field-error" role="alert">
                {error}
              </span>
            )}
            <div className="form-actions">
              <button
                type="button"
                className="btn"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-danger-solid" disabled={busy}>
                {busy ? 'Deleting...' : 'Delete forever'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

function Account() {
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Account</h1>
          <p className="page-sub">
            Your profile, password and public status page settings.
          </p>
        </div>
      </div>
      <ProfileSection />
      <PasswordSection />
      <TwoFactorSection />
      <BadgeSection />
      <DataSection />
      <SubscribersSection />
      <DangerSection />
    </div>
  );
}

export default Account;
