import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { confirmSubscription, getErrorMessage, unsubscribe } from '../api/client';
import Loader from '../components/Loader';

// Opened from the link in an email. `action` is the API call to make once on load.
function EmailLinkPage({ action, successTitle, successText }) {
  const { token } = useParams();
  const [state, setState] = useState({ loading: true, error: '', result: null });

  useEffect(() => {
    let cancelled = false;
    action(token)
      .then((result) => !cancelled && setState({ loading: false, error: '', result }))
      .catch(
        (err) =>
          !cancelled &&
          setState({ loading: false, error: getErrorMessage(err), result: null })
      );
    return () => {
      cancelled = true;
    };
  }, [action, token]);

  if (state.loading) return <Loader />;
  const ok = !state.error;
  return (
    <div className="status-wrap">
      <div className="empty">
        <div className="empty-icon">
          {ok ? <CheckCircle2 size={26} /> : <XCircle size={26} />}
        </div>
        <h3>{ok ? successTitle : 'This link did not work'}</h3>
        <p>{ok ? successText(state.result) : state.error}</p>
        <Link to="/">Go to UptimeGuard</Link>
      </div>
    </div>
  );
}

export function ConfirmSubscription() {
  return (
    <EmailLinkPage
      action={confirmSubscription}
      successTitle="You are subscribed"
      successText={(result) =>
        `You will get an email when ${result?.page || 'this service'} has an incident.`
      }
    />
  );
}

export function Unsubscribe() {
  return (
    <EmailLinkPage
      action={unsubscribe}
      successTitle="You are unsubscribed"
      successText={() => 'You will not get any more status emails.'}
    />
  );
}
