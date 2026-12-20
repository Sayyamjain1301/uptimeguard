import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ServiceForm from '../components/ServiceForm';

describe('ServiceForm', () => {
  it('shows validation messages and does not submit invalid data', async () => {
    const onSubmit = vi.fn();
    render(<ServiceForm submitLabel="Add" onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('Name must be 2-60 characters')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid http or https URL')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('validates the optional alert fields', async () => {
    const onSubmit = vi.fn();
    render(<ServiceForm submitLabel="Add" onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText('Name'), 'My API');
    await userEvent.type(screen.getByLabelText('URL'), 'https://example.com');
    await userEvent.type(screen.getByLabelText('Alert email'), 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('Enter a valid email')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits trimmed, typed values when valid', async () => {
    const onSubmit = vi.fn().mockResolvedValue();
    render(<ServiceForm submitLabel="Add" onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText('Name'), '  My API ');
    await userEvent.type(screen.getByLabelText('URL'), 'https://example.com');
    await userEvent.selectOptions(screen.getByLabelText('Mark down after'), '3');
    await userEvent.click(screen.getByLabelText('Show on public status page'));
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'My API',
      url: 'https://example.com',
      intervalMinutes: 5,
      expectedStatus: 200,
      timeoutSeconds: 10,
      failureThreshold: 3,
      alertWebhookUrl: '',
      alertEmail: '',
      isPublic: true,
      isActive: true,
    });
  });

  it('shows field errors returned by the server', async () => {
    const serverError = {
      response: {
        data: {
          message: 'Validation failed',
          errors: [{ field: 'url', message: 'Private addresses are not allowed' }],
        },
      },
    };
    const onSubmit = vi.fn().mockRejectedValue(serverError);
    render(<ServiceForm submitLabel="Add" onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText('Name'), 'Local');
    await userEvent.type(screen.getByLabelText('URL'), 'https://example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(
      await screen.findByText('Private addresses are not allowed')
    ).toBeInTheDocument();
    expect(screen.getByText('Validation failed')).toBeInTheDocument();
  });

  it('disables the submit button while saving', async () => {
    let finish;
    const onSubmit = vi.fn(() => new Promise((resolve) => (finish = resolve)));
    render(<ServiceForm submitLabel="Add" onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText('Name'), 'My API');
    await userEvent.type(screen.getByLabelText('URL'), 'https://example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled();
    finish();
  });
});
