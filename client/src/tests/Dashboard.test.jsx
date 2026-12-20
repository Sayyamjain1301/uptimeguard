import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as api from '../api/client';
import Dashboard from '../pages/Dashboard';
import { renderWithProviders } from './renderHelpers';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { name: 'Sayyam Jain' } }),
}));
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  getServices: vi.fn(),
  getSummary: vi.fn(),
  getTags: vi.fn(),
  getUptimeHistory: vi.fn(),
  deleteService: vi.fn(),
}));

const service = {
  _id: 's1',
  name: 'Payments API',
  url: 'https://pay.example.com',
  currentStatus: 'UP',
  isActive: true,
  lastResponseTimeMs: 123,
  lastCheckedAt: new Date().toISOString(),
  sslExpiresAt: null,
};
const days = [{ date: '2026-12-20', total: 10, up: 10, uptimePercent: 100 }];
const counts = { totalServices: 1, up: 1, down: 0, unknown: 0, openIncidents: 0 };
const page = (data) => ({
  data,
  meta: { page: 1, limit: 10, total: data.length, pages: 1 },
});

beforeEach(() => {
  vi.resetAllMocks();
  api.getTags.mockResolvedValue([]);
});

describe('Dashboard', () => {
  it('greets the user and renders summary cards and services', async () => {
    api.getServices.mockResolvedValue(page([service]));
    api.getSummary.mockResolvedValue(counts);
    api.getUptimeHistory.mockResolvedValue(days);
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText('Payments API')).toBeInTheDocument();
    expect(screen.getByText(/Hi Sayyam/)).toBeInTheDocument();
    expect(screen.getByText('Total services')).toBeInTheDocument();
    expect(screen.getByText('123 ms')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('shows an empty state when there are no services', async () => {
    api.getServices.mockResolvedValue(page([]));
    api.getSummary.mockResolvedValue({ ...counts, totalServices: 0, up: 0 });
    renderWithProviders(<Dashboard />);
    expect(await screen.findByText('No services yet')).toBeInTheDocument();
  });

  it('shows an error message when the API is unreachable', async () => {
    api.getServices.mockRejectedValue({ request: {} });
    api.getSummary.mockRejectedValue({ request: {} });
    renderWithProviders(<Dashboard />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
  });

  it('asks for confirmation in a dialog before deleting', async () => {
    api.getServices.mockResolvedValue(page([service]));
    api.getSummary.mockResolvedValue(counts);
    api.getUptimeHistory.mockResolvedValue(days);
    api.deleteService.mockResolvedValue({});
    renderWithProviders(<Dashboard />);
    await userEvent.click(await screen.findByLabelText('Delete Payments API'));
    expect(screen.getByRole('dialog')).toHaveTextContent('permanently deleted');
    expect(api.deleteService).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(api.deleteService).toHaveBeenCalledWith('s1');
  });

  it('opens the add service dialog', async () => {
    api.getServices.mockResolvedValue(page([service]));
    api.getSummary.mockResolvedValue(counts);
    api.getUptimeHistory.mockResolvedValue(days);
    renderWithProviders(<Dashboard />);
    await userEvent.click(await screen.findByRole('button', { name: /Add service/ }));
    expect(screen.getByRole('dialog', { name: 'Add service' })).toBeInTheDocument();
  });
});
