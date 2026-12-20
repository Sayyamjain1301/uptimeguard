import { screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import * as api from '../api/client';
import Account from '../pages/Account';
import AuthPage from '../pages/AuthPage';
import Dashboard from '../pages/Dashboard';
import Maintenance from '../pages/Maintenance';
import PublicIncident from '../pages/PublicIncident';
import ServiceDetail from '../pages/ServiceDetail';
import StatusPage from '../pages/StatusPage';
import { renderWithProviders } from './renderHelpers';

const auth = {
  user: {
    name: 'Sayyam Jain',
    statusSlug: 'abc1234567',
    twoFactorEnabled: false,
    weeklyDigest: false,
  },
  login: vi.fn(),
  register: vi.fn(),
  setUserData: vi.fn(),
  applySession: vi.fn(),
  logout: vi.fn(),
};
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  startTwoFactor: vi.fn(),
  enableTwoFactor: vi.fn(),
  disableTwoFactor: vi.fn(),
  sendDigestNow: vi.fn(),
  getSubscribers: vi.fn(),
  updateProfile: vi.fn(),
  getPublicIncident: vi.fn(),
  getPublicStatus: vi.fn(),
  getMaintenance: vi.fn(),
  getServices: vi.fn(),
  createMaintenance: vi.fn(),
  getService: vi.fn(),
  getChecks: vi.fn(),
  getChecksPage: vi.fn(),
  getIncidents: vi.fn(),
  getUptime: vi.fn(),
  getUptimeHistory: vi.fn(),
  getSummary: vi.fn(),
  getTags: vi.fn(),
  bulkTag: vi.fn(),
}));

const now = new Date().toISOString();
const paged = (data) => ({
  data,
  meta: { page: 1, limit: 10, total: data.length, pages: 1 },
});

beforeEach(() => {
  vi.resetAllMocks();
  auth.user = {
    name: 'Sayyam Jain',
    statusSlug: 'abc1234567',
    twoFactorEnabled: false,
    weeklyDigest: false,
  };
  api.getSubscribers.mockResolvedValue([]);
});

describe('login with two-factor', () => {
  it('asks for the code after the password and then logs in with it', async () => {
    auth.user = null;
    auth.login
      .mockResolvedValueOnce({ twoFactorRequired: true })
      .mockResolvedValueOnce({ token: 't' });
    renderWithProviders(<AuthPage mode="login" />);
    await userEvent.type(screen.getByLabelText('Email'), 'me@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'supersecret1');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    const codeInput = await screen.findByLabelText('Authentication code');
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    await userEvent.type(codeInput, '12');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and log in' }));
    expect(
      screen.getByText(/6 digit code/, { selector: '.field-error' })
    ).toBeInTheDocument();
    await userEvent.type(codeInput, '3456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and log in' }));
    await waitFor(() =>
      expect(auth.login).toHaveBeenLastCalledWith({
        email: 'me@example.com',
        password: 'supersecret1',
        code: '123456',
      })
    );
  });

  it('shows the server message for a wrong code', async () => {
    auth.user = null;
    auth.login.mockResolvedValueOnce({ twoFactorRequired: true });
    auth.login.mockRejectedValueOnce({
      response: { data: { message: 'Invalid authentication code' } },
    });
    renderWithProviders(<AuthPage mode="login" />);
    await userEvent.type(screen.getByLabelText('Email'), 'me@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'supersecret1');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await userEvent.type(await screen.findByLabelText('Authentication code'), '000000');
    await userEvent.click(screen.getByRole('button', { name: 'Verify and log in' }));
    expect(await screen.findByText('Invalid authentication code')).toBeInTheDocument();
  });
});

describe('account: two-factor, address, digest and badge', () => {
  it('sets up two-factor: shows the key, then enables it with a code', async () => {
    api.startTwoFactor.mockResolvedValue({
      secret: 'ABCDEFGH',
      otpauthUrl: 'otpauth://x',
    });
    api.enableTwoFactor.mockResolvedValue({ twoFactorEnabled: true });
    renderWithProviders(<Account />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Set up two-factor login' })
    );
    expect(await screen.findByLabelText('Setup key')).toHaveTextContent('ABCDEFGH');
    await userEvent.type(screen.getByLabelText('Authentication code'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Turn on two-factor' }));
    await waitFor(() => expect(api.enableTwoFactor).toHaveBeenCalledWith('123456'));
    expect(auth.setUserData).toHaveBeenCalledWith({ twoFactorEnabled: true });
  });

  it('turning it off needs the password and a code', async () => {
    auth.user.twoFactorEnabled = true;
    api.disableTwoFactor.mockResolvedValue({ twoFactorEnabled: false });
    renderWithProviders(<Account />);
    await userEvent.type(
      await screen.findByLabelText('Password', { selector: '#tfPassword' }),
      'supersecret1'
    );
    await userEvent.type(screen.getByLabelText('Authentication code'), '654321');
    await userEvent.click(screen.getByRole('button', { name: 'Turn off two-factor' }));
    await waitFor(() =>
      expect(api.disableTwoFactor).toHaveBeenCalledWith('supersecret1', '654321')
    );
  });

  it('shows server errors during setup', async () => {
    api.startTwoFactor.mockRejectedValue({
      response: { data: { message: 'Two-factor login is already on' } },
    });
    renderWithProviders(<Account />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Set up two-factor login' })
    );
    expect(await screen.findByText('Two-factor login is already on')).toBeInTheDocument();
  });

  it('saves the custom address and the digest opt-in', async () => {
    api.updateProfile.mockResolvedValue({ name: 'Sayyam Jain' });
    renderWithProviders(<Account />);
    const slug = await screen.findByLabelText('Status page address');
    await userEvent.clear(slug);
    await userEvent.type(slug, 'acme-status');
    await userEvent.click(screen.getByLabelText(/weekly summary/));
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() =>
      expect(api.updateProfile).toHaveBeenCalledWith(
        expect.objectContaining({ statusSlug: 'acme-status', weeklyDigest: true })
      )
    );
  });

  it('shows the slug error from the server', async () => {
    api.updateProfile.mockRejectedValue({
      response: {
        data: {
          message: 'Validation failed',
          errors: [{ field: 'statusSlug', message: 'This address is already taken' }],
        },
      },
    });
    renderWithProviders(<Account />);
    await userEvent.click(await screen.findByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText('This address is already taken')).toBeInTheDocument();
  });

  it('shows the badge snippet and sends the summary on request', async () => {
    api.sendDigestNow.mockResolvedValue({ sent: true });
    renderWithProviders(<Account />);
    expect(await screen.findByText(/!\[status\]\(.*badge\.svg\)/)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: /Email me the summary now/ })
    );
    expect(await screen.findByText('Summary sent to your email')).toBeInTheDocument();
  });
});

describe('maintenance: repeat', () => {
  it('sends the repeat choice and labels repeating windows', async () => {
    api.getMaintenance.mockResolvedValue([
      {
        _id: 'm1',
        title: 'Backups',
        startsAt: now,
        endsAt: now,
        services: [],
        repeat: 'daily',
      },
    ]);
    api.getServices.mockResolvedValue(paged([]));
    api.createMaintenance.mockResolvedValue({});
    renderWithProviders(<Maintenance />);
    expect(await screen.findByText('repeats daily')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Schedule maintenance/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Title'), 'Weekly patch');
    await userEvent.selectOptions(within(dialog).getByLabelText('Repeat'), 'weekly');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Schedule maintenance' })
    );
    await waitFor(() =>
      expect(api.createMaintenance).toHaveBeenCalledWith(
        expect.objectContaining({ repeat: 'weekly' })
      )
    );
  });
});

describe('service page: domain expiry', () => {
  const base = {
    _id: 's1',
    name: 'Pay API',
    url: 'https://pay.com',
    type: 'http',
    currentStatus: 'UP',
    tags: [],
    intervalMinutes: 5,
    isActive: true,
  };
  const renderPage = (service) => {
    api.getService.mockResolvedValue(service);
    api.getChecks.mockResolvedValue([]);
    api.getChecksPage.mockResolvedValue(paged([]));
    api.getIncidents.mockResolvedValue(paged([]));
    api.getUptime.mockResolvedValue({});
    api.getUptimeHistory.mockResolvedValue([]);
    return renderWithProviders(
      <Routes>
        <Route path="/services/:id" element={<ServiceDetail />} />
      </Routes>,
      { route: '/services/s1' }
    );
  };

  it('shows days left, warns when close, and n/a when unknown', async () => {
    const soon = new Date(Date.now() + 10 * 86400000).toISOString();
    const { unmount } = renderPage({ ...base, domainExpiresAt: soon });
    expect(await screen.findByText('Domain registration')).toBeInTheDocument();
    expect(screen.getByText(/^(9|10) days$/)).toBeInTheDocument();
    expect(document.querySelector('.card.tone-warn')).not.toBeNull();
    unmount();
    renderPage({ ...base, domainExpiresAt: null });
    await screen.findByText('Domain registration');
    expect(screen.getAllByText('n/a').length).toBeGreaterThan(0);
  });

  it('is not shown for heartbeat monitors', async () => {
    renderPage({ ...base, type: 'heartbeat', heartbeatToken: 'abc' });
    await screen.findByRole('heading', { name: 'Pay API' });
    expect(screen.queryByText('Domain registration')).not.toBeInTheDocument();
  });
});

describe('public incident page and status links', () => {
  const incident = {
    id: 'i1',
    service: 'Pay API',
    status: 'RESOLVED',
    reason: 'boom',
    startedAt: now,
    resolvedAt: now,
    durationSeconds: 60,
    postmortem: 'We fixed it.',
    updates: [{ status: 'identified', message: 'Found it', createdAt: now }],
  };

  it('renders one incident', async () => {
    api.getPublicIncident.mockResolvedValue({ pageName: 'Acme', incident });
    renderWithProviders(
      <Routes>
        <Route path="/status/:slug/incidents/:id" element={<PublicIncident />} />
      </Routes>,
      { route: '/status/acme/incidents/i1' }
    );
    expect(await screen.findByRole('heading', { name: 'Pay API' })).toBeInTheDocument();
    expect(screen.getByText('We fixed it.')).toBeInTheDocument();
    expect(screen.getByText('Found it')).toBeInTheDocument();
    expect(api.getPublicIncident).toHaveBeenCalledWith('acme', 'i1');
  });

  it('shows a friendly error for a missing incident', async () => {
    api.getPublicIncident.mockRejectedValue({
      response: { data: { message: 'Incident not found' } },
    });
    renderWithProviders(
      <Routes>
        <Route path="/status/:slug/incidents/:id" element={<PublicIncident />} />
      </Routes>,
      { route: '/status/acme/incidents/zzz' }
    );
    expect(await screen.findByText('Incident not found')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Back to the status page/ })
    ).toBeInTheDocument();
  });

  it('the status page links each incident and labels repeating maintenance', async () => {
    api.getPublicStatus.mockResolvedValue({
      name: 'Acme',
      description: '',
      overallStatus: 'operational',
      updatedAt: now,
      subscriptionsEnabled: false,
      services: [],
      incidents: [incident],
      maintenance: [
        {
          title: 'Backups',
          startsAt: now,
          endsAt: now,
          active: false,
          repeat: 'daily',
          services: ['Pay API'],
        },
      ],
    });
    renderWithProviders(
      <Routes>
        <Route path="/status/:slug" element={<StatusPage />} />
      </Routes>,
      { route: '/status/acme' }
    );
    const link = await screen.findByRole('link', { name: 'Pay API' });
    expect(link).toHaveAttribute('href', '/status/acme/incidents/i1');
    expect(screen.getByText(/repeats daily/)).toBeInTheDocument();
  });
});

describe('dashboard: bulk tags and keyboard shortcuts', () => {
  const svc = (id, name) => ({
    _id: id,
    name,
    url: `https://${id}.com`,
    type: 'http',
    currentStatus: 'UP',
    isActive: true,
    tags: [],
    lastCheckedAt: now,
  });
  beforeEach(() => {
    api.getTags.mockResolvedValue([]);
    api.getSummary.mockResolvedValue({
      totalServices: 2,
      up: 2,
      down: 0,
      unknown: 0,
      openIncidents: 0,
    });
    api.getUptimeHistory.mockResolvedValue([]);
    api.getServices.mockResolvedValue(
      paged([svc('a1', 'Alpha API'), svc('b1', 'Bravo API')])
    );
  });

  it('tags the selected services using a prompt', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue('prod');
    api.bulkTag.mockResolvedValue({ affected: 2 });
    renderWithProviders(<Dashboard />);
    await screen.findByText('Alpha API');
    await userEvent.click(screen.getByLabelText('Select all services on this page'));
    await userEvent.click(screen.getByRole('button', { name: /Add tag/ }));
    await waitFor(() =>
      expect(api.bulkTag).toHaveBeenCalledWith('tag', ['a1', 'b1'], 'prod')
    );
    expect(await screen.findByText('Tagged 2 services')).toBeInTheDocument();
  });

  it('does nothing when the prompt is cancelled', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue(null);
    renderWithProviders(<Dashboard />);
    await screen.findByText('Alpha API');
    await userEvent.click(screen.getByLabelText('Select Alpha API'));
    await userEvent.click(screen.getByRole('button', { name: 'Remove tag' }));
    expect(api.bulkTag).not.toHaveBeenCalled();
  });

  it('"/" focuses the search box and "n" opens the add dialog, but not while typing', async () => {
    renderWithProviders(<Dashboard />);
    await screen.findByText('Alpha API');
    fireEvent.keyDown(window, { key: '/' });
    expect(screen.getByLabelText('Search services')).toHaveFocus();
    await userEvent.keyboard('n');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    screen.getByLabelText('Search services').blur();
    fireEvent.keyDown(window, { key: 'n' });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
