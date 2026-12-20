import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import * as api from '../api/client';
import Dashboard from '../pages/Dashboard';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  getServices: vi.fn(),
  getSummary: vi.fn(),
  getUptime: vi.fn(),
}));

const renderDashboard = () =>
  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );

const service = {
  _id: 's1',
  name: 'Payments API',
  url: 'https://pay.example.com',
  currentStatus: 'UP',
  isActive: true,
  lastResponseTimeMs: 123,
  lastCheckedAt: '2026-12-20T10:00:00.000Z',
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe('Dashboard', () => {
  it('renders summary cards and services from the API', async () => {
    api.getServices.mockResolvedValue([service]);
    api.getSummary.mockResolvedValue({
      totalServices: 1,
      up: 1,
      down: 0,
      unknown: 0,
      openIncidents: 0,
    });
    api.getUptime.mockResolvedValue({ uptimePercent: 99.5 });
    renderDashboard();
    expect(await screen.findByText('Payments API')).toBeInTheDocument();
    expect(screen.getByText('Total services')).toBeInTheDocument();
    expect(screen.getByText('123 ms')).toBeInTheDocument();
    expect(screen.getByText('99.5%')).toBeInTheDocument();
  });

  it('shows an empty state when there are no services', async () => {
    api.getServices.mockResolvedValue([]);
    api.getSummary.mockResolvedValue({
      totalServices: 0,
      up: 0,
      down: 0,
      unknown: 0,
      openIncidents: 0,
    });
    renderDashboard();
    expect(await screen.findByText(/No services yet/)).toBeInTheDocument();
  });

  it('shows an error message when the API is unreachable', async () => {
    api.getServices.mockRejectedValue({ request: {} });
    api.getSummary.mockRejectedValue({ request: {} });
    renderDashboard();
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
  });
});
