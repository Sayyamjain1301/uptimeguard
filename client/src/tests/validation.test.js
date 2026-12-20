import { validateAuth, validateService } from '../utils/validation';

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
