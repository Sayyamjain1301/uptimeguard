import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import * as api from '../api/client';
import ProtectedRoute from '../components/ProtectedRoute';
import { AuthProvider, useAuth } from '../context/AuthContext';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal()),
  getMe: vi.fn(),
  loginUser: vi.fn(),
}));

function Probe() {
  const { user, login, logout } = useAuth();
  return (
    <div>
      <span>{user ? `hello ${user.name}` : 'anonymous'}</span>
      <button onClick={() => login({ email: 'a@b.co', password: 'password1' })}>
        login
      </button>
      <button onClick={logout}>logout</button>
    </div>
  );
}

const renderApp = () =>
  render(
    <MemoryRouter initialEntries={['/private']}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<p>login page</p>} />
          <Route
            path="/private"
            element={
              <ProtectedRoute>
                <Probe />
              </ProtectedRoute>
            }
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
});

describe('AuthContext and ProtectedRoute', () => {
  it('redirects to /login when there is no token', () => {
    renderApp();
    expect(screen.getByText('login page')).toBeInTheDocument();
  });

  it('restores the user from a saved token', async () => {
    localStorage.setItem('uptimeguard_token', 'abc');
    api.getMe.mockResolvedValue({ name: 'Sayyam' });
    renderApp();
    expect(await screen.findByText('hello Sayyam')).toBeInTheDocument();
  });

  it('drops an invalid saved token and redirects to login', async () => {
    localStorage.setItem('uptimeguard_token', 'expired');
    api.getMe.mockRejectedValue({ response: { status: 401 } });
    renderApp();
    expect(await screen.findByText('login page')).toBeInTheDocument();
    expect(localStorage.getItem('uptimeguard_token')).toBeNull();
  });

  it('login saves the token and logout clears it', async () => {
    localStorage.setItem('uptimeguard_token', 'abc');
    api.getMe.mockResolvedValue({ name: 'Sayyam' });
    api.loginUser.mockResolvedValue({ user: { name: 'New' }, token: 'fresh' });
    renderApp();
    await screen.findByText('hello Sayyam');
    await userEvent.click(screen.getByText('login'));
    await screen.findByText('hello New');
    expect(localStorage.getItem('uptimeguard_token')).toBe('fresh');
    await userEvent.click(screen.getByText('logout'));
    await waitFor(() => expect(screen.getByText('login page')).toBeInTheDocument());
    expect(localStorage.getItem('uptimeguard_token')).toBeNull();
  });
});
