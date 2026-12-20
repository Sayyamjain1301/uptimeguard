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
      group: '',
      runbookUrl: '',
      quietHoursStart: null,
      quietHoursEnd: null,
      type: 'http',
      name: 'My API',
      url: 'https://example.com',
      intervalMinutes: 5,
      expectedStatus: 200,
      timeoutSeconds: 10,
      failureThreshold: 3,
      method: 'GET',
      requestHeaders: [],
      requestBody: '',
      keyword: '',
      keywordMode: '',
      slowThresholdMs: null,
      tags: [],
      alertWebhookUrl: '',
      alertWebhookType: 'generic',
      alertEmail: '',
      escalationMinutes: 0,
      escalationWebhookUrl: '',
      escalationEmail: '',
      reminderMinutes: 0,
      slaTargetPercent: null,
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

describe('ServiceForm monitor types', () => {
  it('sends headers, keyword, slow threshold and tags for an HTTP monitor', async () => {
    const onSubmit = vi.fn().mockResolvedValue();
    render(<ServiceForm submitLabel="Add" onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText('Name'), 'Shop');
    await userEvent.type(screen.getByLabelText('URL'), 'https://shop.example.com');
    await userEvent.selectOptions(
      screen.getByLabelText('Response body must'),
      'contains'
    );
    await userEvent.type(screen.getByLabelText('Keyword'), 'Welcome');
    await userEvent.type(screen.getByLabelText('Slow if slower than (ms)'), '800');
    await userEvent.type(screen.getByLabelText('Headers'), 'X-Env: prod');
    await userEvent.type(screen.getByLabelText('Tags'), 'Prod, api, prod');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        keyword: 'Welcome',
        keywordMode: 'contains',
        slowThresholdMs: 800,
        requestHeaders: [{ name: 'X-Env', value: 'prod' }],
        tags: ['prod', 'api'],
      })
    );
  });

  it('requires a keyword when a keyword check is chosen and rejects bad headers', async () => {
    const onSubmit = vi.fn();
    render(<ServiceForm submitLabel="Add" onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText('Name'), 'Shop');
    await userEvent.type(screen.getByLabelText('URL'), 'https://shop.example.com');
    await userEvent.selectOptions(screen.getByLabelText('Response body must'), 'absent');
    await userEvent.type(screen.getByLabelText('Headers'), 'not a header');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('Enter the keyword to look for')).toBeInTheDocument();
    expect(screen.getByText(/is not in the form Name: value/)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('TCP monitors need a tcp:// address and hide HTTP-only fields', async () => {
    const onSubmit = vi.fn().mockResolvedValue();
    render(<ServiceForm submitLabel="Add" onSubmit={onSubmit} />);
    await userEvent.selectOptions(screen.getByLabelText('Monitor type'), 'tcp');
    expect(screen.queryByLabelText('Headers')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Name'), 'Database');
    await userEvent.type(screen.getByLabelText('Address'), 'https://db.example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('Use the form tcp://host:port')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Address'));
    await userEvent.type(screen.getByLabelText('Address'), 'tcp://db.example.com:5432');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    const sent = onSubmit.mock.calls[0][0];
    expect(sent).toMatchObject({ type: 'tcp', url: 'tcp://db.example.com:5432' });
    expect(sent).not.toHaveProperty('keyword');
  });

  it('heartbeat monitors need no URL', async () => {
    const onSubmit = vi.fn().mockResolvedValue();
    render(<ServiceForm submitLabel="Add" onSubmit={onSubmit} />);
    await userEvent.selectOptions(screen.getByLabelText('Monitor type'), 'heartbeat');
    expect(screen.queryByLabelText('URL')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Expect a ping every')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Name'), 'Nightly backup');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    const sent = onSubmit.mock.calls[0][0];
    expect(sent.type).toBe('heartbeat');
    expect(sent).not.toHaveProperty('url');
  });

  it('shows saved values when editing and cannot change the type', () => {
    const service = {
      _id: 's1',
      type: 'http',
      name: 'Shop',
      url: 'https://shop.example.com',
      intervalMinutes: 10,
      requestHeaders: [{ name: 'X-Env', value: 'prod' }],
      tags: ['prod', 'api'],
      keyword: 'Welcome',
      keywordMode: 'contains',
      slowThresholdMs: 800,
    };
    render(
      <ServiceForm initialValues={service} submitLabel="Save" onSubmit={() => {}} />
    );
    expect(screen.getByLabelText('Monitor type')).toBeDisabled();
    expect(screen.getByLabelText('Headers')).toHaveValue('X-Env: prod');
    expect(screen.getByLabelText('Tags')).toHaveValue('prod, api');
    expect(screen.getByLabelText('Slow if slower than (ms)')).toHaveValue(800);
  });
});

describe('ServiceForm alerting options', () => {
  const fillBasics = async () => {
    await userEvent.type(screen.getByLabelText('Name'), 'Shop');
    await userEvent.type(screen.getByLabelText('URL'), 'https://shop.example.com');
  };

  it('sends webhook format, signing secret, escalation, reminders and SLA target', async () => {
    const onSubmit = vi.fn().mockResolvedValue();
    render(<ServiceForm submitLabel="Add" onSubmit={onSubmit} />);
    await fillBasics();
    await userEvent.selectOptions(screen.getByLabelText('Webhook format'), 'slack');
    await userEvent.type(screen.getByLabelText('Signing secret'), 's3cret');
    await userEvent.type(screen.getByLabelText('Escalation email'), 'boss@example.com');
    await userEvent.clear(screen.getByLabelText('Escalate after (minutes)'));
    await userEvent.type(screen.getByLabelText('Escalate after (minutes)'), '15');
    await userEvent.selectOptions(screen.getByLabelText('Remind every'), '60');
    await userEvent.type(screen.getByLabelText('SLA target (% uptime)'), '99.9');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        alertWebhookType: 'slack',
        webhookSecret: 's3cret',
        escalationMinutes: 15,
        escalationEmail: 'boss@example.com',
        reminderMinutes: 60,
        slaTargetPercent: 99.9,
      })
    );
  });

  it('refuses escalation without a contact and a bad SLA target', async () => {
    const onSubmit = vi.fn();
    render(<ServiceForm submitLabel="Add" onSubmit={onSubmit} />);
    await fillBasics();
    await userEvent.clear(screen.getByLabelText('Escalate after (minutes)'));
    await userEvent.type(screen.getByLabelText('Escalate after (minutes)'), '15');
    await userEvent.type(screen.getByLabelText('SLA target (% uptime)'), '50');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(
      screen.getByText('Add an escalation webhook or email first')
    ).toBeInTheDocument();
    expect(screen.getByText('Enter 90 to 100, or leave empty')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps a saved secret unless it is replaced or removed', async () => {
    const onSubmit = vi.fn().mockResolvedValue();
    const service = {
      _id: 's1',
      type: 'http',
      name: 'Shop',
      url: 'https://shop.example.com',
      webhookSecretSet: true,
    };
    const { unmount } = render(
      <ServiceForm initialValues={service} submitLabel="Save" onSubmit={onSubmit} />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('webhookSecret');
    unmount();

    const again = vi.fn().mockResolvedValue();
    render(<ServiceForm initialValues={service} submitLabel="Save" onSubmit={again} />);
    await userEvent.click(screen.getByLabelText('Remove the saved signing secret'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(again.mock.calls[0][0].webhookSecret).toBe('');
  });
});
