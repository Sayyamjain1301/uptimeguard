import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as api from '../api/client';
import IncidentCard from '../components/IncidentCard';
import ApiKeys from '../pages/ApiKeys';
import Maintenance from '../pages/Maintenance';
import Reports from '../pages/Reports';
import { renderWithProviders } from './renderHelpers';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  getMaintenance: vi.fn(),
  createMaintenance: vi.fn(),
  deleteMaintenance: vi.fn(),
  getServices: vi.fn(),
  getReport: vi.fn(),
  downloadCsv: vi.fn(),
  getApiKeys: vi.fn(),
  createApiKey: vi.fn(),
  deleteApiKey: vi.fn(),
  addIncidentUpdate: vi.fn(),
  addIncidentNote: vi.fn(),
}));

beforeEach(() => vi.resetAllMocks());

const hours = (h) => new Date(Date.now() + h * 3600000).toISOString();

describe('Maintenance page', () => {
  beforeEach(() => {
    api.getServices.mockResolvedValue({
      data: [{ _id: 's1', name: 'Payments API' }],
      meta: {},
    });
  });

  it('shows an empty state', async () => {
    api.getMaintenance.mockResolvedValue([]);
    renderWithProviders(<Maintenance />);
    expect(await screen.findByText('No maintenance scheduled')).toBeInTheDocument();
  });

  it('lists windows with their state and affected services', async () => {
    api.getMaintenance.mockResolvedValue([
      {
        _id: 'm1',
        title: 'DB upgrade',
        startsAt: hours(-1),
        endsAt: hours(1),
        services: ['s1'],
      },
      {
        _id: 'm2',
        title: 'Old work',
        startsAt: hours(-5),
        endsAt: hours(-4),
        services: [],
      },
    ]);
    renderWithProviders(<Maintenance />);
    expect(await screen.findByText('DB upgrade')).toBeInTheDocument();
    expect(screen.getByText('active')).toBeInTheDocument();
    expect(screen.getByText('past')).toBeInTheDocument();
    expect(screen.getByText('All services')).toBeInTheDocument();
    expect(screen.getAllByText('Payments API').length).toBeGreaterThan(0);
  });

  it('validates the form and creates a window', async () => {
    api.getMaintenance.mockResolvedValue([]);
    api.createMaintenance.mockResolvedValue({});
    renderWithProviders(<Maintenance />);
    await userEvent.click(
      await screen.findByRole('button', { name: /Schedule maintenance/ })
    );
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.click(dialog.getByRole('button', { name: 'Schedule maintenance' }));
    expect(screen.getByText('Title must be at least 2 characters')).toBeInTheDocument();
    expect(api.createMaintenance).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Title'), 'Upgrade');
    await userEvent.click(screen.getByLabelText('Payments API'));
    await userEvent.click(dialog.getByRole('button', { name: 'Schedule maintenance' }));
    await waitFor(() => expect(api.createMaintenance).toHaveBeenCalled());
    expect(api.createMaintenance.mock.calls[0][0]).toMatchObject({
      title: 'Upgrade',
      services: ['s1'],
    });
  });
});

describe('Reports page', () => {
  const report = {
    days: 30,
    totals: {
      services: 1,
      checks: 10,
      uptimePercent: 99.5,
      incidents: 2,
      downtimeSeconds: 600,
      mttrSeconds: 300,
    },
    services: [
      {
        serviceId: 's1',
        name: 'Payments API',
        type: 'http',
        checks: 10,
        uptimePercent: 99.5,
        avgResponseTimeMs: 120,
        incidents: 2,
        downtimeSeconds: 600,
        longestOutageSeconds: 400,
        mttrSeconds: 300,
      },
    ],
  };

  it('shows totals and per-service rows and reloads for another period', async () => {
    api.getReport.mockResolvedValue(report);
    renderWithProviders(<Reports />);
    expect(await screen.findByText('Payments API')).toBeInTheDocument();
    expect(screen.getAllByText('99.5%').length).toBeGreaterThan(0);
    expect(screen.getAllByText('5m 0s').length).toBeGreaterThan(0);
    expect(api.getReport).toHaveBeenCalledWith(30);
    await userEvent.click(screen.getByRole('tab', { name: '7 days' }));
    await waitFor(() => expect(api.getReport).toHaveBeenCalledWith(7));
  });

  it('downloads a CSV file', async () => {
    api.getReport.mockResolvedValue(report);
    api.downloadCsv.mockResolvedValue(new Blob(['a,b']));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    renderWithProviders(<Reports />);
    await userEvent.click(await screen.findByRole('button', { name: /Incidents CSV/ }));
    await waitFor(() => expect(api.downloadCsv).toHaveBeenCalledWith('incidents', 30));
  });

  it('shows an empty state without services', async () => {
    api.getReport.mockResolvedValue({ ...report, services: [] });
    renderWithProviders(<Reports />);
    expect(await screen.findByText('Nothing to report yet')).toBeInTheDocument();
  });
});

describe('API keys page', () => {
  it('shows the new key once and lists keys by prefix only', async () => {
    api.getApiKeys.mockResolvedValueOnce([]).mockResolvedValue([
      {
        id: 'k1',
        name: 'CI pipeline',
        prefix: 'ug_abc1234',
        lastUsedAt: null,
        createdAt: hours(0),
      },
    ]);
    api.createApiKey.mockResolvedValue({
      id: 'k1',
      name: 'CI pipeline',
      key: 'ug_abc1234secretsecret',
    });
    renderWithProviders(<ApiKeys />);
    expect(await screen.findByText('No API keys yet')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Key name'), 'CI pipeline');
    await userEvent.click(screen.getByRole('button', { name: 'Create key' }));
    expect(await screen.findByText('ug_abc1234secretsecret')).toBeInTheDocument();
    expect(screen.getByText(/will not be shown again/)).toBeInTheDocument();
    expect(await screen.findByText('ug_abc1234...')).toBeInTheDocument();
    expect(api.createApiKey).toHaveBeenCalledWith('CI pipeline', 'write');
  });

  it('validates the name and confirms before revoking', async () => {
    api.getApiKeys.mockResolvedValue([
      {
        id: 'k1',
        name: 'CI pipeline',
        prefix: 'ug_abc1234',
        lastUsedAt: null,
        createdAt: hours(0),
      },
    ]);
    api.deleteApiKey.mockResolvedValue({});
    renderWithProviders(<ApiKeys />);
    await userEvent.click(await screen.findByRole('button', { name: 'Create key' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Name must be at least 2 characters'
    );
    expect(api.createApiKey).not.toHaveBeenCalled();
    await userEvent.click(screen.getByLabelText('Revoke CI pipeline'));
    expect(api.deleteApiKey).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    expect(api.deleteApiKey).toHaveBeenCalledWith('k1');
  });
});

describe('IncidentCard public updates', () => {
  const incident = {
    _id: 'i1',
    status: 'OPEN',
    startedAt: hours(-1),
    reason: 'boom',
    service: { name: 'Payments API' },
    notes: [],
    updates: [
      {
        _id: 'u1',
        status: 'investigating',
        message: 'Looking into it',
        createdAt: hours(-1),
      },
    ],
  };

  it('shows existing updates and posts a new one', async () => {
    const onUpdated = vi.fn();
    api.addIncidentUpdate.mockResolvedValue({ ...incident, updates: [] });
    renderWithProviders(<IncidentCard incident={incident} onUpdated={onUpdated} />);
    expect(screen.getByText('Looking into it')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Update status'), 'identified');
    await userEvent.type(screen.getByLabelText('Public update'), 'Found the cause');
    await userEvent.click(screen.getByRole('button', { name: 'Post update' }));
    expect(api.addIncidentUpdate).toHaveBeenCalledWith('i1', {
      status: 'identified',
      message: 'Found the cause',
    });
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
  });

  it('does not post an empty update', async () => {
    renderWithProviders(<IncidentCard incident={incident} onUpdated={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Post update' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Update must be 1-500 characters'
    );
    expect(api.addIncidentUpdate).not.toHaveBeenCalled();
  });
});
