import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as api from '../api/client';
import CheckHistory from '../components/CheckHistory';
import IncidentCard from '../components/IncidentCard';
import Dashboard from '../pages/Dashboard';
import StatusPage from '../pages/StatusPage';
import { cloneValues, parseImportFile } from '../utils/download';
import { renderWithProviders } from './renderHelpers';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { name: 'Sayyam Jain', statusSlug: 'abc1234567' } }),
}));
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  getServices: vi.fn(),
  getSummary: vi.fn(),
  getTags: vi.fn(),
  getUptimeHistory: vi.fn(),
  bulkServices: vi.fn(),
  createService: vi.fn(),
  exportServices: vi.fn(),
  importServices: vi.fn(),
  getChecksPage: vi.fn(),
  setPostmortem: vi.fn(),
  getPublicStatus: vi.fn(),
}));

const now = new Date().toISOString();
const svc = (id, name) => ({
  _id: id,
  name,
  url: `https://${id}.example.com`,
  type: 'http',
  currentStatus: 'UP',
  isActive: true,
  tags: [],
  lastCheckedAt: now,
});
const paged = (data, extra = {}) => ({
  data,
  meta: { page: 1, limit: 10, total: data.length, pages: 1, ...extra },
});
const counts = { totalServices: 2, up: 2, down: 0, unknown: 0, openIncidents: 0 };

beforeEach(() => {
  vi.resetAllMocks();
  api.getTags.mockResolvedValue([]);
  api.getSummary.mockResolvedValue(counts);
  api.getUptimeHistory.mockResolvedValue([]);
  api.getServices.mockResolvedValue(
    paged([svc('a1', 'Alpha API'), svc('b1', 'Bravo API')])
  );
});

describe('dashboard bulk actions', () => {
  it('shows the bulk bar after selecting and pauses the selected services', async () => {
    api.bulkServices.mockResolvedValue({ action: 'pause', affected: 2 });
    renderWithProviders(<Dashboard />);
    await screen.findByText('Alpha API');
    expect(
      screen.queryByRole('region', { name: 'Bulk actions' })
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Select all services on this page'));
    const bar = screen.getByRole('region', { name: 'Bulk actions' });
    expect(within(bar).getByText('2 selected')).toBeInTheDocument();
    await userEvent.click(within(bar).getByRole('button', { name: /Pause/ }));
    await waitFor(() =>
      expect(api.bulkServices).toHaveBeenCalledWith('pause', ['a1', 'b1'])
    );
    expect(await screen.findByText('Paused 2 services')).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Bulk actions' })
    ).not.toBeInTheDocument();
  });

  it('asks before deleting the selection', async () => {
    api.bulkServices.mockResolvedValue({ action: 'delete', affected: 1 });
    renderWithProviders(<Dashboard />);
    await screen.findByText('Alpha API');
    await userEvent.click(screen.getByLabelText('Select Alpha API'));
    await userEvent.click(screen.getByRole('button', { name: /^Delete$/ }));
    expect(api.bulkServices).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /Delete/ }));
    await waitFor(() => expect(api.bulkServices).toHaveBeenCalledWith('delete', ['a1']));
  });

  it('clears the selection', async () => {
    renderWithProviders(<Dashboard />);
    await screen.findByText('Alpha API');
    await userEvent.click(screen.getByLabelText('Select Bravo API'));
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(
      screen.queryByRole('region', { name: 'Bulk actions' })
    ).not.toBeInTheDocument();
  });
});

describe('dashboard sort', () => {
  it('asks the API for the chosen order', async () => {
    renderWithProviders(<Dashboard />);
    await screen.findByText('Alpha API');
    await userEvent.selectOptions(screen.getByLabelText('Sort services'), 'name');
    await waitFor(() =>
      expect(api.getServices).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'name' })
      )
    );
  });
});

describe('duplicate service', () => {
  it('opens the form with the settings copied, a new name and an empty address', async () => {
    renderWithProviders(<Dashboard />);
    await screen.findByText('Alpha API');
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate Alpha API' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('Alpha API (copy)');
    expect(within(dialog).getByLabelText(/^URL/)).toHaveValue('');
  });

  it('cloneValues truncates long names and drops the id', () => {
    const copy = cloneValues({ ...svc('x', 'N'.repeat(60)), tags: ['prod'] });
    expect(copy._id).toBeUndefined();
    expect(copy.name.length).toBeLessThanOrEqual(60);
    expect(copy.name.endsWith(' (copy)')).toBe(true);
    expect(copy.tags).toEqual(['prod']);
  });
});

describe('import and export', () => {
  it('exports settings as a file and reports the count', async () => {
    api.exportServices.mockResolvedValue({ version: 1, services: [{ name: 'A' }] });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    renderWithProviders(<Dashboard />);
    await screen.findByText('Alpha API');
    await userEvent.click(screen.getByRole('button', { name: /Export/ }));
    expect(await screen.findByText('Exported 1 services')).toBeInTheDocument();
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('imports a file and shows what was skipped', async () => {
    api.importServices.mockResolvedValue({
      created: 1,
      skipped: [{ name: 'Dup', reason: 'Already exists' }],
    });
    renderWithProviders(<Dashboard />);
    await screen.findByText('Alpha API');
    const file = new File(
      [
        JSON.stringify({
          services: [{ name: 'New one', url: 'https://n.com' }, { name: 'Dup' }],
        }),
      ],
      'services.json',
      { type: 'application/json' }
    );
    await userEvent.upload(
      screen.getByLabelText('Import services from a JSON file'),
      file
    );
    expect(await screen.findByText('Import finished')).toBeInTheDocument();
    expect(screen.getByText('Already exists')).toBeInTheDocument();
    expect(api.importServices).toHaveBeenCalledWith([
      { name: 'New one', url: 'https://n.com' },
      { name: 'Dup' },
    ]);
  });

  it('rejects files that are not valid', () => {
    expect(() => parseImportFile('nope')).toThrow('not valid JSON');
    expect(() => parseImportFile('{"services":[]}')).toThrow('No services found');
    expect(parseImportFile('[{"name":"A"}]')).toHaveLength(1);
  });
});

describe('check history', () => {
  const check = (id, status) => ({
    _id: id,
    status,
    checkedAt: now,
    responseTimeMs: 120,
    statusCode: status === 'UP' ? 200 : 500,
    error: status === 'UP' ? '' : 'Server error',
  });

  it('lists checks and filters by result', async () => {
    api.getChecksPage.mockResolvedValue(paged([check('c1', 'UP'), check('c2', 'DOWN')]));
    renderWithProviders(<CheckHistory serviceId="s1" />);
    expect(await screen.findByText('Server error')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Down' }));
    await waitFor(() =>
      expect(api.getChecksPage).toHaveBeenLastCalledWith('s1', {
        page: 1,
        limit: 10,
        status: 'DOWN',
      })
    );
  });

  it('pages through the history', async () => {
    api.getChecksPage.mockResolvedValue(
      paged([check('c1', 'UP')], { total: 25, pages: 3 })
    );
    renderWithProviders(<CheckHistory serviceId="s1" />);
    await screen.findByText('Page 1 of 3');
    await userEvent.click(screen.getByRole('button', { name: /Next/ }));
    await waitFor(() =>
      expect(api.getChecksPage).toHaveBeenLastCalledWith('s1', { page: 2, limit: 10 })
    );
  });

  it('shows an empty message', async () => {
    api.getChecksPage.mockResolvedValue(paged([]));
    renderWithProviders(<CheckHistory serviceId="s1" />);
    expect(await screen.findByText('No checks recorded yet.')).toBeInTheDocument();
  });
});

describe('postmortem form', () => {
  const resolved = {
    _id: 'i1',
    status: 'RESOLVED',
    startedAt: now,
    resolvedAt: now,
    durationSeconds: 60,
    reason: 'boom',
    service: { name: 'Pay API' },
    notes: [],
    updates: [],
    postmortem: '',
  };

  it('saves the text and passes the updated incident up', async () => {
    const onUpdated = vi.fn();
    api.setPostmortem.mockResolvedValue({ ...resolved, postmortem: 'Cert expired' });
    renderWithProviders(<IncidentCard incident={resolved} onUpdated={onUpdated} />);
    await userEvent.type(screen.getByLabelText(/^Postmortem/), 'Cert expired');
    await userEvent.click(screen.getByRole('button', { name: 'Save postmortem' }));
    expect(api.setPostmortem).toHaveBeenCalledWith('i1', 'Cert expired');
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
  });

  it('is not offered while the incident is open', () => {
    renderWithProviders(
      <IncidentCard incident={{ ...resolved, status: 'OPEN' }} onUpdated={() => {}} />
    );
    expect(screen.queryByLabelText(/^Postmortem/)).not.toBeInTheDocument();
  });

  it('shows server errors', async () => {
    api.setPostmortem.mockRejectedValue({
      response: {
        data: { message: 'Write the postmortem after the incident is resolved' },
      },
    });
    renderWithProviders(<IncidentCard incident={resolved} onUpdated={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save postmortem' }));
    expect(await screen.findByText(/after the incident is resolved/)).toBeInTheDocument();
  });
});

describe('status page postmortem and RSS', () => {
  it('shows the postmortem and links to the feed', async () => {
    api.getPublicStatus.mockResolvedValue({
      name: 'Acme',
      description: '',
      overallStatus: 'operational',
      updatedAt: now,
      subscriptionsEnabled: false,
      services: [],
      maintenance: [],
      incidents: [
        {
          id: 'i1',
          service: 'Pay API',
          status: 'RESOLVED',
          reason: 'boom',
          startedAt: now,
          resolvedAt: now,
          durationSeconds: 60,
          updates: [],
          postmortem: 'We rotated the certificate.',
        },
      ],
    });
    renderWithProviders(<StatusPage />, { route: '/status/abc1234567' });
    expect(await screen.findByText('We rotated the certificate.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'RSS feed' })).toHaveAttribute(
      'href',
      expect.stringContaining('/public/status/')
    );
  });
});
