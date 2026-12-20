import {
  parseHeaders,
  parseTags,
  validateAuth,
  validateService,
} from '../utils/validation';

const valid = {
  name: 'My API',
  url: 'https://example.com',
  intervalMinutes: 5,
  expectedStatus: 200,
  timeoutSeconds: 10,
  failureThreshold: 1,
  alertEmail: '',
  alertWebhookUrl: '',
};

describe('validateService', () => {
  it('accepts valid values', () => {
    expect(validateService(valid)).toEqual({});
  });

  it('accepts a valid email and webhook', () => {
    const values = {
      ...valid,
      alertEmail: 'a@b.co',
      alertWebhookUrl: 'https://hooks.x.com/1',
    };
    expect(validateService(values)).toEqual({});
  });

  it.each([
    ['name', { name: 'a' }],
    ['url', { url: 'ftp://example.com' }],
    ['url', { url: 'nope' }],
    ['intervalMinutes', { intervalMinutes: 7 }],
    ['expectedStatus', { expectedStatus: 99 }],
    ['timeoutSeconds', { timeoutSeconds: 31 }],
    ['failureThreshold', { failureThreshold: 6 }],
    ['alertEmail', { alertEmail: 'not-an-email' }],
    ['alertWebhookUrl', { alertWebhookUrl: 'hooks' }],
  ])('flags invalid %s', (field, override) => {
    expect(validateService({ ...valid, ...override })[field]).toBeDefined();
  });
});

describe('validateAuth', () => {
  const values = { name: 'Sayyam', email: 'a@b.co', password: 'longenough' };

  it('accepts valid login and register values', () => {
    expect(validateAuth(values, { needsName: true })).toEqual({});
    expect(validateAuth({ ...values, name: '' }, { needsName: false })).toEqual({});
  });

  it('flags a short name only when registering', () => {
    expect(
      validateAuth({ ...values, name: 'a' }, { needsName: true }).name
    ).toBeDefined();
    expect(
      validateAuth({ ...values, name: 'a' }, { needsName: false }).name
    ).toBeUndefined();
  });

  it('flags a bad email and a short password', () => {
    const errors = validateAuth(
      { ...values, email: 'x', password: 'short' },
      { needsName: false }
    );
    expect(errors.email).toBeDefined();
    expect(errors.password).toBeDefined();
  });
});

describe('parseHeaders and parseTags', () => {
  it('parses Name: value lines', () => {
    expect(parseHeaders('A-B: 1\n  C: two: three \n\n')).toEqual({
      headers: [
        { name: 'A-B', value: '1' },
        { name: 'C', value: 'two: three' },
      ],
      error: null,
    });
    expect(parseHeaders('').headers).toEqual([]);
  });

  it('reports bad lines and too many headers', () => {
    expect(parseHeaders('nocolon').error).toMatch(/not in the form/);
    expect(parseHeaders(': value').error).toBeTruthy();
    expect(parseHeaders('Bad Name: x').error).toBeTruthy();
    expect(parseHeaders('A: 1\nB: 1\nC: 1\nD: 1\nE: 1\nF: 1').error).toBe(
      'Use at most 5 headers'
    );
  });

  it('lower-cases, trims and de-duplicates tags', () => {
    expect(parseTags(' Prod, api ,prod,, ')).toEqual(['prod', 'api']);
    expect(parseTags('')).toEqual([]);
  });
});

describe('validatePasswordChange', () => {
  it('needs the current password and a different, long enough new one', async () => {
    const { validatePasswordChange } = await import('../utils/validation');
    expect(
      validatePasswordChange({ currentPassword: '', newPassword: 'longenough1' })
        .currentPassword
    ).toBeDefined();
    expect(
      validatePasswordChange({ currentPassword: 'old', newPassword: 'short' }).newPassword
    ).toBeDefined();
    expect(
      validatePasswordChange({
        currentPassword: 'samepassword',
        newPassword: 'samepassword',
      }).newPassword
    ).toBe('Choose a different password');
    expect(
      validatePasswordChange({
        currentPassword: 'oldpassword',
        newPassword: 'newpassword1',
      })
    ).toEqual({});
  });
});
