import { validateService } from '../utils/validation';

const valid = {
  name: 'My API',
  url: 'https://example.com',
  intervalMinutes: 5,
  expectedStatus: 200,
  timeoutSeconds: 10,
};

describe('validateService', () => {
  it('accepts valid values', () => {
    expect(validateService(valid)).toEqual({});
  });

  it.each([
    ['name', { name: 'a' }],
    ['url', { url: 'ftp://example.com' }],
    ['url', { url: 'nope' }],
    ['intervalMinutes', { intervalMinutes: 7 }],
    ['expectedStatus', { expectedStatus: 99 }],
    ['timeoutSeconds', { timeoutSeconds: 31 }],
  ])('flags invalid %s', (field, override) => {
    expect(validateService({ ...valid, ...override })[field]).toBeDefined();
  });
});
