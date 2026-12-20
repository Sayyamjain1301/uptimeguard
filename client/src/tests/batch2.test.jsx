import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import * as api from '../api/client';
import IncidentCard from '../components/IncidentCard';
import Account from '../pages/Account';
import Activity from '../pages/Activity';
import Reports from '../pages/Reports';
import StatusPage from '../pages/StatusPage';
import { ConfirmSubscription, Unsubscribe } from '../pages/SubscriptionPages';
import { renderWithProviders } from './renderHelpers';

const auth = {
  user: {
    name: 'Sayyam Jain',
    statusSlug: 'abc1234567',
    statusTitle: '',
    statusDescription: '',
  },
  setUserData: vi.fn(),
  applySession: vi.fn(),
  logout: vi.fn(),
};
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  acknowledgeIncident: vi.fn(),
  getReport: vi.fn(),
  getAudit: vi.fn(),
  getSubscribers: vi.fn(),
  deleteSubscriber: vi.fn(),
  updateProfile: vi.fn(),
  changePassword: vi.fn(),
  deleteAccount: vi.fn(),
  getPublicStatus: vi.fn(),
  subscribeToStatus: vi.fn(),
  confirmSubscription: vi.fn(),
  unsubscribe: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
  api.getSubscribers.mockResolvedValue([]);
});

const now = new Date().toISOString();

describe('acknowledge button', () => {
  const incident = {
    _id: 'i1',
    status: 'OPEN',
    startedAt: now,
    reason: 'boom',
    service: { name: 'Pay API' },
    notes: [],
    updates: [],
  };

  it('acknowledges an open incident and passes the result up', async () => {
    const onUpdated = vi.fn();
    api.acknowledgeIncident.mockResolvedValue({ ...incident, acknowledgedAt: now });
    renderWithProviders(<IncidentCard incident={incident} onUpdated={onUpdated} />);
    await userEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    expect(api.acknowledgeIncident).toHaveBeenCalledWith('i1');
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
  });

  it('shows who acknowledged instead of the button', () => {
    const acked = { ...incident, acknowledgedAt: now, acknowledgedBy: { name: 'Pat' } };
    renderWithProviders(<IncidentCard incident={acked} onUpdated={() => {}} />);
    expect(screen.getByText(/Acknowledged by Pat/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument();
  });

  it('offers no acknowledge button for resolved incidents', () => {
    renderWithProviders(
      <IncidentCard incident={{ ...incident, status: 'RESOLVED' }} onUpdated={() => {}} />
    );
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument();
  });
});

describe('Reports MTTA and SLA', () => {
  it('shows MTTA and whether each SLA was met', async () => {
    const row = (name, slaMet, slaTargetPercent, errorBudgetRemainingPercent) => ({
      serviceId: name,
      name,
      type: 'http',
      checks: 10,
      uptimePercent: 99,
      avgResponseTimeMs: 100,
      incidents: 1,
      downtimeSeconds: 60,
      longestOutageSeconds: 60,
      mttrSeconds: 60,
      mttaSeconds: 30,
      slaMet,
      slaTargetPercent,
      errorBudgetRemainingPercent,
    });
    api.getReport.mockResolvedValue({
      days: 30,
      totals: {
        services: 3,
        checks: 30,
        uptimePercent: 99,
        incidents: 3,
        downtimeSeconds: 180,
        mttrSeconds: 60,
        mttaSeconds: 30,
      },
      services: [
        row('Good', true, 99, 50),
        row('Bad', false, 99.9, 0),
        row('Goalless', null, null, null),
      ],
    });
    renderWithProviders(<Reports />);
    expect(await screen.findByText('Good')).toBeInTheDocument();
    expect(screen.getByText('Met')).toBeInTheDocument();
    expect(screen.getByText('Breached')).toBeInTheDocument();
    expect(screen.getByText(/50% budget left/)).toBeInTheDocument();
    expect(screen.getByText('MTTA (mean time to acknowledge)')).toBeInTheDocument();
  });
});

describe('Activity page', () => {
  it('lists friendly action names and shows an empty state', async () => {
    api.getAudit.mockResolvedValueOnce({
      data: [
        {
          _id: 'a1',
          action: 'service.created',
          target: 'Pay API',
          ip: '1.2.3.4',
          createdAt: now,
        },
        { _id: 'a2', action: 'something.new', target: '', ip: '', createdAt: now },
      ],
      meta: { page: 1, pages: 1 },
    });
    const { unmount } = renderWithProviders(<Activity />);
    expect(await screen.findByText('Created service')).toBeInTheDocument();
    expect(screen.getByText('Pay API')).toBeInTheDocument();
    expect(screen.getByText('something.new')).toBeInTheDocument();
    unmount();
    api.getAudit.mockResolvedValue({ data: [], meta: { page: 1, pages: 1 } });
    renderWithProviders(<Activity />);
    expect(await screen.findByText('No activity yet')).toBeInTheDocument();
  });
});

describe('Account page', () => {
  it('saves the profile and updates the signed-in user', async () => {
    api.updateProfile.mockResolvedValue({ name: 'Sayyam J', statusTitle: 'Acme Status' });
    renderWithProviders(<Account />);
    await userEvent.clear(screen.getByLabelText('Your name'));
    await userEvent.type(screen.getByLabelText('Your name'), 'Sayyam J');
    await userEvent.type(screen.getByLabelText('Status page title'), 'Acme Status');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() =>
      expect(auth.setUserData).toHaveBeenCalledWith({
        name: 'Sayyam J',
        statusTitle: 'Acme Status',
      })
    );
    expect(api.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Sayyam J', statusTitle: 'Acme Status' })
    );
  });

  it('validates the password change and applies the fresh session', async () => {
    api.changePassword.mockResolvedValue({ user: { name: 'S' }, token: 'fresh' });
    renderWithProviders(<Account />);
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(screen.getByText('Enter your current password')).toBeInTheDocument();
    expect(api.changePassword).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Current password'), 'oldpassword1');
    await userEvent.type(screen.getByLabelText('New password'), 'newpassword1');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() =>
      expect(auth.applySession).toHaveBeenCalledWith({
        user: { name: 'S' },
        token: 'fresh',
      })
    );
  });

  it('shows the server message for a wrong current password', async () => {
    api.changePassword.mockRejectedValue({
      response: {
        data: {
          message: 'Validation failed',
          errors: [{ field: 'password', message: 'Wrong password' }],
        },
      },
    });
    renderWithProviders(<Account />);
    await userEvent.type(screen.getByLabelText('Current password'), 'wrongpassword');
    await userEvent.type(screen.getByLabelText('New password'), 'newpassword1');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Wrong password')).toBeInTheDocument();
  });

  it('lists subscribers and removes one', async () => {
    api.getSubscribers
      .mockResolvedValueOnce([
        { id: 'x1', email: 'fan@example.com', status: 'confirmed', createdAt: now },
      ])
      .mockResolvedValue([]);
    api.deleteSubscriber.mockResolvedValue({});
    renderWithProviders(<Account />);
    expect(await screen.findByText('fan@example.com')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Remove fan@example.com'));
    expect(api.deleteSubscriber).toHaveBeenCalledWith('x1');
  });

  it('asks for the password before deleting the account, then logs out', async () => {
    api.deleteAccount.mockResolvedValue({});
    renderWithProviders(<Account />);
    await userEvent.click(screen.getByRole('button', { name: /Delete my account/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete forever' }));
    expect(
      screen.getByText('Enter your password to confirm', { selector: '[role=alert]' })
    ).toBeInTheDocument();
    expect(api.deleteAccount).not.toHaveBeenCalled();
    await userEvent.type(
      screen.getByLabelText('Enter your password to confirm'),
      'oldpassword1'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete forever' }));
    await waitFor(() => expect(api.deleteAccount).toHaveBeenCalledWith('oldpassword1'));
    await waitFor(() => expect(auth.logout).toHaveBeenCalled());
  });
});

describe('public status page subscribe form', () => {
  const page = (subscriptionsEnabled) => ({
    name: 'Acme Status',
    description: 'We keep things running.',
    subscriptionsEnabled,
    overallStatus: 'operational',
    services: [],
    incidents: [],
    maintenance: [],
  });
  const renderPage = () =>
    renderWithProviders(
      <Routes>
        <Route path="/status/:slug" element={<StatusPage />} />
      </Routes>,
      { route: '/status/abc1234567' }
    );

  it('shows the title and description, and hides the form when email is off', async () => {
    api.getPublicStatus.mockResolvedValue(page(false));
    renderPage();
    expect(await screen.findByText('Acme Status')).toBeInTheDocument();
    expect(screen.getByText('We keep things running.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your email')).not.toBeInTheDocument();
  });

  it('validates the email and subscribes', async () => {
    api.getPublicStatus.mockResolvedValue(page(true));
    api.subscribeToStatus.mockResolvedValue({
      message: 'Check your inbox to confirm your subscription',
    });
    renderPage();
    await userEvent.type(await screen.findByLabelText('Your email'), 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email');
    expect(api.subscribeToStatus).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText('Your email'));
    await userEvent.type(screen.getByLabelText('Your email'), 'fan@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    expect(
      await screen.findByText('Check your inbox to confirm your subscription')
    ).toBeInTheDocument();
    expect(api.subscribeToStatus).toHaveBeenCalledWith('abc1234567', 'fan@example.com');
  });

  it('shows the server message when email is unavailable', async () => {
    api.getPublicStatus.mockResolvedValue(page(true));
    api.subscribeToStatus.mockRejectedValue({
      response: {
        data: { message: 'Email notifications are not enabled on this server' },
      },
    });
    renderPage();
    await userEvent.type(await screen.findByLabelText('Your email'), 'fan@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('not enabled');
  });
});

describe('email link pages', () => {
  const renderLink = (element, path, route) =>
    renderWithProviders(
      <Routes>
        <Route path={path} element={element} />
      </Routes>,
      { route }
    );

  it('confirms a subscription from the email link', async () => {
    api.confirmSubscription.mockResolvedValue({ page: 'Acme Status' });
    renderLink(
      <ConfirmSubscription />,
      '/subscribe/confirm/:token',
      '/subscribe/confirm/tok123'
    );
    expect(await screen.findByText('You are subscribed')).toBeInTheDocument();
    expect(screen.getByText(/Acme Status has an incident/)).toBeInTheDocument();
    expect(api.confirmSubscription).toHaveBeenCalledWith('tok123');
  });

  it('shows a clear message for an invalid link', async () => {
    api.confirmSubscription.mockRejectedValue({
      response: { data: { message: 'This confirmation link is not valid' } },
    });
    renderLink(
      <ConfirmSubscription />,
      '/subscribe/confirm/:token',
      '/subscribe/confirm/bad'
    );
    expect(await screen.findByText('This link did not work')).toBeInTheDocument();
    expect(screen.getByText('This confirmation link is not valid')).toBeInTheDocument();
  });

  it('unsubscribes from the email link', async () => {
    api.unsubscribe.mockResolvedValue({ unsubscribed: true });
    renderLink(<Unsubscribe />, '/unsubscribe/:token', '/unsubscribe/tok456');
    expect(await screen.findByText('You are unsubscribed')).toBeInTheDocument();
    expect(api.unsubscribe).toHaveBeenCalledWith('tok456');
  });
});
