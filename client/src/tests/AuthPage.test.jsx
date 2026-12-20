import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AuthPage from '../pages/AuthPage';
import { renderWithProviders } from './renderHelpers';

const auth = { user: null, login: vi.fn(), register: vi.fn() };
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));

beforeEach(() => {
  auth.user = null;
  auth.login.mockReset();
  auth.register.mockReset();
});

describe('AuthPage', () => {
  it('shows validation errors and does not call login', async () => {
    renderWithProviders(<AuthPage mode="login" />);
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(screen.getByText('Enter a valid email')).toBeInTheDocument();
    expect(
      screen.getByText('Password must be at least 8 characters')
    ).toBeInTheDocument();
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('logs in with trimmed email and password', async () => {
    auth.login.mockResolvedValue();
    renderWithProviders(<AuthPage mode="login" />);
    await userEvent.type(screen.getByLabelText('Email'), ' me@example.com ');
    await userEvent.type(screen.getByLabelText('Password'), 'supersecret');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(auth.login).toHaveBeenCalledWith({
      email: 'me@example.com',
      password: 'supersecret',
    });
  });

  it('shows the server message for wrong credentials', async () => {
    auth.login.mockRejectedValue({
      response: { data: { message: 'Invalid email or password' } },
    });
    renderWithProviders(<AuthPage mode="login" />);
    await userEvent.type(screen.getByLabelText('Email'), 'me@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrongpassword');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
  });

  it('registers with a name and links to login', async () => {
    auth.register.mockResolvedValue();
    renderWithProviders(<AuthPage mode="register" />);
    await userEvent.type(screen.getByLabelText('Name'), 'Sayyam Jain');
    await userEvent.type(screen.getByLabelText('Email'), 'me@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'supersecret');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(auth.register).toHaveBeenCalledWith({
      name: 'Sayyam Jain',
      email: 'me@example.com',
      password: 'supersecret',
    });
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      '/login'
    );
  });
});
