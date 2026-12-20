import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import * as api from '../api/client';
import IncidentCard from '../components/IncidentCard';
import ServiceForm from '../components/ServiceForm';
import Account from '../pages/Account';
import ApiKeys from '../pages/ApiKeys';
import Incidents from '../pages/Incidents';
import ServiceDetail from '../pages/ServiceDetail';
import StatusPage from '../pages/StatusPage';
import { renderWithProviders } from './renderHelpers';

const auth = {
  user: { name: 'Sayyam Jain', statusSlug: 'abc1234567' },
  setUserData: vi.fn(),
  applySession: vi.fn(),
  logout: vi.fn(),
};
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  getService: vi.fn(),
  getChecks: vi.fn(),
  getChecksPage: vi.fn(),
  getIncidents: vi.fn(),
  getUptime: vi.fn(),
  getUptimeHistory: vi.fn(),
  snoozeService: vi.fn(),
  getApiKeys: vi.fn(),
  createApiKey: vi.fn(),
  getPublicStatus: vi.fn(),
  exportMyData: vi.fn(),
  getSubscribers: vi.fn(),
  updateProfile: vi.fn(),
}));

const now = new Date().toISOString();
const later = new Date(Date.now() + 3600 * 1000).toISOString();
const paged = (data) => ({
  data,
  meta: { page: 1, limit: 10, total: data.length, pages: 1 },
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe('service form: runbook, group and quiet hours', () => {
  it('sends the new fields', async () => {
    const onSubmit = vi.fn().mockResolvedValue();
    renderWithProviders(
      <ServiceForm submitLabel="Add" onSubmit={onSubmit} onCancel={() => {}} />
    );
    await userEvent.type(screen.getByLabelText(/^Name/), 'Pay API');
    await userEvent.type(screen.getByLabelText(/^URL/), 'https://pay.example.com');
    await userEvent.type(screen.getByLabelText(/^Status page group/), ' Core ');
    await userEvent.type(
      screen.getByLabelText(/^Runbook link/),
      'https://wiki.example.com/pay'
    );
    await userEvent.selectOptions(screen.getByLabelText(/^Quiet hours from/), '22');
    await userEvent.selectOptions(screen.getByLabelText(/^Quiet hours until/), '6');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        group: 'Core',
        runbookUrl: 'https://wiki.example.com/pay',
        quietHoursStart: 22,
        quietHoursEnd: 6,
      })
    );
  });

  it('loads saved quiet hours when editing', () => {
    renderWithProviders(
      <ServiceForm
        initialValues={{
          _id: 's1',
          name: 'Pay API',
          url: 'https://p.com',
          type: 'http',
          quietHoursStart: 0,
          quietHoursEnd: 7,
        }}
        onSubmit={() => {}}
        onCancel={() => {}}
      />
    );
    expect(screen.getByLabelText(/^Quiet hours from/)).toHaveValue('0');
    expect(screen.getByLabelText(/^Quiet hours until/)).toHaveValue('7');
  });
});

describe('service page: snooze and runbook', () => {
  const service = {
    _id: 's1',
    name: 'Pay API',
    url: 'https://pay.example.com',
    type: 'http',
    currentStatus: 'UP',
    tags: [],
    intervalMinutes: 5,
    isActive: true,
    runbookUrl: 'https://wiki.example.com/pay',
    alertsMutedUntil: null,
  };
  const renderPage = () =>
    renderWithProviders(
      <Routes>
        <Route path="/services/:id" element={<ServiceDetail />} />
      </Routes>,
      { route: '/services/s1' }
    );
  beforeEach(() => {
    api.getService.mockResolvedValue(service);
    api.getChecks.mockResolvedValue([]);
    api.getChecksPage.mockResolvedValue(paged([]));
    api.getIncidents.mockResolvedValue(paged([]));
    api.getUptime.mockResolvedValue({ uptimePercent: 100 });
    api.getUptimeHistory.mockResolvedValue([]);
  });

  it('links to the runbook', async () => {
    renderPage();
    expect(await screen.findByRole('link', { name: /Runbook/ })).toHaveAttribute(
      'href',
      'https://wiki.example.com/pay'
    );
  });

  it('snoozes alerts and shows a banner', async () => {
    api.snoozeService.mockResolvedValue({ ...service, alertsMutedUntil: later });
    renderPage();
    await screen.findByRole('heading', { name: 'Pay API' });
    await userEvent.selectOptions(screen.getByLabelText('Snooze alerts'), '60');
    expect(api.snoozeService).toHaveBeenCalledWith('s1', 60);
    expect(await screen.findByText(/Alerts are snoozed until/)).toBeInTheDocument();
  });

  it('shows the banner for an already snoozed service', async () => {
    api.getService.mockResolvedValue({ ...service, alertsMutedUntil: later });
    renderPage();
    expect(await screen.findByText(/Alerts are snoozed until/)).toBeInTheDocument();
  });
});

describe('alert log on an incident', () => {
  const incident = {
    _id: 'i1',
    status: 'OPEN',
    startedAt: now,
    reason: 'boom',
    service: { name: 'Pay API' },
    notes: [],
    updates: [],
    deliveries: [
      { event: 'opened', channel: 'webhook', ok: true, message: 'Sent', at: now },
      {
        event: 'opened',
        channel: 'email',
        ok: false,
        skipped: true,
        message: 'No alert email set',
        at: now,
      },
      {
        event: 'reminder',
        channel: 'webhook',
        ok: false,
        message: 'ECONNREFUSED',
        at: now,
      },
    ],
  };

  it('lists sent, skipped and failed alerts', () => {
    renderWithProviders(<IncidentCard incident={incident} onUpdated={() => {}} />);
    expect(screen.getByText('Alert log (3)')).toBeInTheDocument();
    expect(screen.getByText('sent')).toBeInTheDocument();
    expect(screen.getByText('skipped')).toBeInTheDocument();
    expect(screen.getByText('failed')).toBeInTheDocument();
    expect(screen.getByText('ECONNREFUSED')).toBeInTheDocument();
  });

  it('is hidden when no alert was attempted', () => {
    renderWithProviders(
      <IncidentCard incident={{ ...incident, deliveries: [] }} onUpdated={() => {}} />
    );
    expect(screen.queryByText(/Alert log/)).not.toBeInTheDocument();
  });
});

describe('incident search', () => {
  it('sends the search text to the API', async () => {
    api.getIncidents.mockResolvedValue(paged([]));
    renderWithProviders(<Incidents />);
    await screen.findByText('No incidents found');
    await userEvent.type(screen.getByLabelText('Search incidents'), 'timeout');
    await waitFor(() =>
      expect(api.getIncidents).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'timeout' })
      )
    );
    expect(
      await screen.findByText('No incident matches your search.')
    ).toBeInTheDocument();
  });
});

describe('read-only API keys', () => {
  it('creates a read-only key and shows the access column', async () => {
    api.getApiKeys.mockResolvedValue([
      {
        id: 'k1',
        name: 'Dashboard bot',
        prefix: 'ug_abcd',
        scope: 'read',
        createdAt: now,
      },
    ]);
    api.createApiKey.mockResolvedValue({
      id: 'k2',
      name: 'Bot',
      prefix: 'ug_1',
      key: 'ug_full',
      scope: 'read',
    });
    renderWithProviders(<ApiKeys />);
    expect(await screen.findByText('Read-only', { selector: 'td' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Key name'), 'Bot');
    await userEvent.selectOptions(screen.getByLabelText('Key access'), 'read');
    await userEvent.click(screen.getByRole('button', { name: 'Create key' }));
    expect(api.createApiKey).toHaveBeenCalledWith('Bot', 'read');
  });
});

describe('status page announcement, colour and groups', () => {
  const data = {
    name: 'Acme',
    description: '',
    announcement: 'Planned upgrade on Friday',
    accent: '#0ea5e9',
    overallStatus: 'operational',
    updatedAt: now,
    subscriptionsEnabled: false,
    maintenance: [],
    incidents: [],
    services: [
      { name: 'Website', group: '', currentStatus: 'UP', uptimePercent: 100, days: [] },
      {
        name: 'Card payments',
        group: 'Payments',
        currentStatus: 'UP',
        uptimePercent: 100,
        days: [],
      },
      {
        name: 'Refunds',
        group: 'Payments',
        currentStatus: 'DOWN',
        uptimePercent: 90,
        days: [],
      },
    ],
  };

  it('shows the announcement, group headings and applies the colour', async () => {
    api.getPublicStatus.mockResolvedValue(data);
    const { container } = renderWithProviders(<StatusPage />, {
      route: '/status/abc1234567',
    });
    expect(await screen.findByText('Planned upgrade on Friday')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Payments' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(1);
    expect(
      container.querySelector('.status-wrap').style.getPropertyValue('--primary')
    ).toBe('#0ea5e9');
  });

  it('shows nothing extra when there is no announcement or colour', async () => {
    api.getPublicStatus.mockResolvedValue({
      ...data,
      announcement: '',
      accent: '',
      services: [data.services[0]],
    });
    const { container } = renderWithProviders(<StatusPage />, {
      route: '/status/abc1234567',
    });
    await screen.findByText('Website');
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(container.querySelector('.status-wrap').getAttribute('style')).toBeNull();
  });
});

describe('account: branding and data download', () => {
  beforeEach(() => api.getSubscribers.mockResolvedValue([]));

  it('saves the announcement and accent colour', async () => {
    api.updateProfile.mockResolvedValue({ name: 'Sayyam Jain' });
    renderWithProviders(<Account />);
    await userEvent.type(
      await screen.findByLabelText('Status page announcement'),
      'Maintenance soon'
    );
    await userEvent.type(screen.getByLabelText('Accent colour'), '#112233');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() =>
      expect(api.updateProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          statusAnnouncement: 'Maintenance soon',
          statusAccent: '#112233',
        })
      )
    );
  });

  it('downloads all data as a file', async () => {
    api.exportMyData.mockResolvedValue({ account: { name: 'S' } });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    renderWithProviders(<Account />);
    await userEvent.click(
      await screen.findByRole('button', { name: /Download my data/ })
    );
    expect(await screen.findByText('Your data was downloaded')).toBeInTheDocument();
    expect(URL.createObjectURL).toHaveBeenCalled();
  });
});
