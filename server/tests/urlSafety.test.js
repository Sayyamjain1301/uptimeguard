const { isHttpUrl, isPrivateUrl, isPrivateHost } = require('../src/utils/urlSafety');

describe('isHttpUrl', () => {
  it.each([
    ['https://example.com'],
    ['http://example.com'],
    ['https://example.com:8080/path?x=1'],
  ])('accepts %s', (url) => {
    expect(isHttpUrl(url)).toBe(true);
  });

  it.each([
    ['ftp://example.com'],
    ['file:///etc/passwd'],
    ['javascript:alert(1)'],
    ['not a url'],
    [''],
    [undefined],
    [null],
  ])('rejects %s', (url) => {
    expect(isHttpUrl(url)).toBe(false);
  });
});

describe('isPrivateHost', () => {
  it.each([
    ['localhost'],
    ['foo.localhost'],
    ['127.0.0.1'],
    ['0.0.0.0'],
    ['10.0.0.5'],
    ['172.16.0.1'],
    ['172.31.255.255'],
    ['192.168.1.1'],
    ['169.254.1.1'],
    ['::1'],
    ['::'],
  ])('flags %s as private', (host) => {
    expect(isPrivateHost(host)).toBe(true);
  });

  it.each([
    ['example.com'],
    ['8.8.8.8'],
    ['172.15.255.255'],
    ['172.32.0.1'],
    ['192.167.1.1'],
  ])('does not flag %s as private', (host) => {
    expect(isPrivateHost(host)).toBe(false);
  });

  it('is case-insensitive', () => {
    expect(isPrivateHost('LOCALHOST')).toBe(true);
  });
});

describe('isPrivateUrl', () => {
  it.each([['https://example.com'], ['https://8.8.8.8']])(
    'is false for public url %s',
    (url) => {
      expect(isPrivateUrl(url)).toBe(false);
    }
  );

  it.each([
    ['http://localhost:3000'],
    ['http://127.0.0.1'],
    ['http://10.0.0.1'],
    ['http://192.168.0.1'],
    ['http://[::1]'],
  ])('is true for private url %s', (url) => {
    expect(isPrivateUrl(url)).toBe(true);
  });

  it.each([['not a url'], [''], [undefined]])('is false for invalid input %s', (url) => {
    expect(isPrivateUrl(url)).toBe(false);
  });
});

describe('IPv6 and trailing-dot gaps', () => {
  it.each([
    ['http://[::ffff:127.0.0.1]'],
    ['http://[::ffff:10.0.0.1]'],
    ['http://[fe80::1]'],
    ['http://[fc00::1]'],
    ['http://[fd12:3456::1]'],
    ['http://localhost.'],
  ])('blocks %s', (url) => {
    expect(isPrivateUrl(url)).toBe(true);
  });

  it.each([
    ['http://[2606:4700::1111]'],
    ['http://[::ffff:8.8.8.8]'],
    ['https://example.com.'],
  ])('allows public %s', (url) => {
    expect(isPrivateUrl(url)).toBe(false);
  });
});
