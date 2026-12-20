import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import * as api from '../api/client';
import StatusPage from '../pages/StatusPage';
import { renderWithProviders } from './renderHelpers';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  getPublicStatus: vi.fn(),
}));

const renderPage = () =>
  renderWithProviders(
    <Routes>
      <Route path="/status/:slug" element={<StatusPage />} />
    </Routes>,
    { route: '/status/abc1234567' }
  );

const days = [{ date: '2026-12-20', total: 10, up: 10, uptimePercent: 100 }];

beforeEach(() => vi.resetAllMocks());

describe('StatusPage', () => {
  it('shows the headline, services and incidents', async () => {
    api.getPublicStatus.mockResolvedValue({
      name: 'Sayyam Jain',
      overallStatus: 'partial_outage',
      services: [
        { name: 'Payments API', currentStatus: 'DOWN', uptimePercent: 98.5, days },
      ],
      incidents: [
        {
          service: 'Payments API',
          status: 'OPEN',
          reason: 'x',
          startedAt: '2026-12-20T10:00:00Z',
          resolvedAt: null,
          durationSeconds: null,
        },
      ],
    });
    renderPage();
    expect(
      await screen.findByText('Some systems are having problems')
    ).toBeInTheDocument();
    expect(screen.getAllByText('Payments API')).toHaveLength(2);
    expect(screen.getByText('98.5% uptime')).toBeInTheDocument();
    expect(api.getPublicStatus).toHaveBeenCalledWith('abc1234567');
  });

  it('shows an error for an unknown page', async () => {
    api.getPublicStatus.mockRejectedValue({
      response: { data: { message: 'Status page not found' } },
    });
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Status page not found');
  });

  it('shows the all-clear banner', async () => {
    api.getPublicStatus.mockResolvedValue({
      name: 'Sayyam',
      overallStatus: 'operational',
      services: [],
      incidents: [],
    });
    renderPage();
    expect(await screen.findByText('All systems operational')).toBeInTheDocument();
    expect(screen.getByText('No incidents in the last 14 days.')).toBeInTheDocument();
  });
});
