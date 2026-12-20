import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Activity } from 'lucide-react';
import { getErrorMessage, getFieldErrors } from '../api/client';
import ErrorMessage from '../components/ErrorMessage';
import { useAuth } from '../context/AuthContext';
import useTheme from '../hooks/useTheme';
import { validateAuth } from '../utils/validation';

// One page used for both /login and /register.
function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  useTheme();

  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');

  if (user) return <Navigate to="/" replace />;

  const handleChange = (event) =>
    setValues((prev) => ({ ...prev, [event.target.name]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = needsCode ? {} : validateAuth(values, { needsName: isRegister });
    if (needsCode && !/^\d{6}$/.test(code.trim())) {
      found.code = 'Enter the 6 digit code from your authenticator app';
    }
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      const body = { email: values.email.trim(), password: values.password };
      if (isRegister) await register({ ...body, name: values.name.trim() });
      else {
        const result = await login(needsCode ? { ...body, code: code.trim() } : body);
        if (result?.twoFactorRequired) {
          setNeedsCode(true);
          return;
        }
      }
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setErrors(getFieldErrors(err));
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const input = (name, label, props = {}) => (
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
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="brand">
          <span className="brand-mark">
            <Activity size={18} />
          </span>
          UptimeGuard
        </div>
        <h1>{isRegister ? 'Create your account' : 'Welcome back'}</h1>
        <p className="muted" style={{ marginBottom: 18 }}>
          {isRegister
            ? 'Start monitoring your services in a minute.'
            : 'Log in to see your services and incidents.'}
        </p>
        <form className="form" onSubmit={handleSubmit} noValidate>
          {needsCode ? (
            <div className="form-row">
              <label htmlFor="code">Authentication code</label>
              <input
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                value={code}
                onChange={(event) => setCode(event.target.value)}
                aria-invalid={Boolean(errors.code)}
              />
              <span className="hint">
                Open your authenticator app and enter the current code.
              </span>
              {errors.code && (
                <span className="field-error" role="alert">
                  {errors.code}
                </span>
              )}
            </div>
          ) : (
            <>
              {isRegister && input('name', 'Name', { autoComplete: 'name' })}
              {input('email', 'Email', { type: 'email', autoComplete: 'email' })}
              {input('password', 'Password', {
                type: 'password',
                autoComplete: isRegister ? 'new-password' : 'current-password',
              })}
            </>
          )}
          <ErrorMessage message={formError} />
          <button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={submitting}
          >
            {submitting
              ? 'Please wait...'
              : isRegister
                ? 'Create account'
                : needsCode
                  ? 'Verify and log in'
                  : 'Log in'}
          </button>
        </form>
        <p className="auth-switch">
          {isRegister ? (
            <>
              Already have an account? <Link to="/login">Log in</Link>
            </>
          ) : (
            <>
              New here? <Link to="/register">Create an account</Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

export default AuthPage;
