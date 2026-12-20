const request = require('supertest');
const axios = require('axios');
const nodemailer = require('nodemailer');
const app = require('../src/app');
const Service = require('../src/models/Service');
const Incident = require('../src/models/Incident');
const User = require('../src/models/User');
const MaintenanceWindow = require('../src/models/MaintenanceWindow');
const checkService = require('../src/services/checkService');
const authService = require('../src/services/authService');
const domainService = require('../src/services/domainService');
const maintenanceService = require('../src/services/maintenanceService');
const notificationService = require('../src/services/notificationService');
const digestService = require('../src/services/digestService');
const totp = require('../src/utils/totp');
const { createUser, client, serviceFactory } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

jest.mock('axios');
jest.mock('nodemailer');

let user;
let token;
let http;
let createService;
let sendMail;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

beforeAll(startTestDb);
beforeEach(async () => {
  ({ user, token } = await createUser());
  http = client(token);
  createService = serviceFactory(user._id);
  sendMail = jest.fn().mockResolvedValue({});
  nodemailer.createTransport.mockReturnValue({ sendMail });
});
afterEach(async () => {
  jest.resetAllMocks();
  delete process.env.SMTP_HOST;
  process.env.DOMAIN_CHECK_ENABLED = 'false';
  await clearTestDb();
});
afterAll(stopTestDb);

describe('totp codes', () => {
  // Test vector from RFC 6238 (SHA-1, secret "12345678901234567890").
  const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  it('matches the RFC 6238 test vectors', () => {
    expect(totp.codeForStep(rfcSecret, Math.floor(59 / 30))).toBe('287082');
    expect(totp.codeForStep(rfcSecret, Math.floor(1111111109 / 30))).toBe('081804');
    expect(totp.codeForStep(rfcSecret, Math.floor(20000000000 / 30))).toBe('353130');
  });
  it('accepts the neighbouring steps but not older ones', () => {
    const t = 1_700_000_000_000;
    const step = totp.stepAt(t);
    const code = (s) => totp.codeForStep(rfcSecret, s);
    expect(totp.verify(rfcSecret, code(step), t)).toBe(step);
    expect(totp.verify(rfcSecret, code(step - 1), t)).toBe(step - 1);
    expect(totp.verify(rfcSecret, code(step + 1), t)).toBe(step + 1);
    expect(totp.verify(rfcSecret, code(step - 2), t)).toBeNull();
    expect(totp.verify(rfcSecret, 'abcdef', t)).toBeNull();
    expect(totp.verify(rfcSecret, '', t)).toBeNull();
  });
  it('generates valid base32 secrets', () => {
    const secret = totp.generateSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(totp.base32Decode(secret)).toHaveLength(20);
  });

  it('verify() matches the RFC 6238 test vectors end to end, not just codeForStep', () => {
    // Same three (time, code) pairs as the RFC vector above, run through verify()
    // so a regression in stepAt()/verify() wiring (not just codeForStep) is caught.
    expect(totp.verify(rfcSecret, '287082', 59 * 1000)).toBe(1);
    expect(totp.verify(rfcSecret, '081804', 1111111109 * 1000)).toBe(37037036);
    expect(totp.verify(rfcSecret, '353130', 20000000000 * 1000)).toBe(666666666);
  });

  it('accepts a code with surrounding whitespace and a non-string code', () => {
    const t = 1_700_000_000_000;
    const step = totp.stepAt(t);
    const code = totp.codeForStep(rfcSecret, step);
    expect(totp.verify(rfcSecret, `  ${code}  `, t)).toBe(step);
    expect(totp.verify(rfcSecret, Number(code), t)).toBe(step);
  });

  it('verify() alone does not block replay — the caller must reject a step it has already seen', () => {
    // This documents a real constraint: totp.js only tells you which step matched,
    // it does not remember which steps were already used. authService enforces
    // replay protection itself (step <= user.totpLastStep is rejected) — if that
    // check is ever removed, nothing in totp.js would catch the regression.
    const t = 1_700_000_000_000;
    const step = totp.stepAt(t);
    const code = totp.codeForStep(rfcSecret, step);
    expect(totp.verify(rfcSecret, code, t)).toBe(step);
    expect(totp.verify(rfcSecret, code, t)).toBe(step); // same call again: still "valid"
  });
});

describe('two-factor login', () => {
  const email = 'twofa@test.com';
  const password = 'supersecret1';
  let jwtHttp;
  let secret;

  beforeEach(async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Two Factor', email, password });
    jwtHttp = client(reg.body.data.token);
    secret = (await jwtHttp.post('/api/auth/2fa/setup')).body.data.secret;
  });
  const currentCode = () => totp.codeForStep(secret, totp.stepAt());
  const login = (body) =>
    request(app)
      .post('/api/auth/login')
      .send({ email, password, ...body });

  it('setup returns a secret and an otpauth link but does not switch it on yet', async () => {
    const res = await jwtHttp.post('/api/auth/2fa/setup');
    expect(res.body.data.otpauthUrl).toContain('otpauth://totp/UptimeGuard:');
    expect((await login({})).body.data.token).toBeTruthy();
  });

  it('a wrong code does not enable it, the right one does', async () => {
    expect(
      (await jwtHttp.post('/api/auth/2fa/enable').send({ code: '000000' })).status
    ).toBe(401);
    const ok = await jwtHttp.post('/api/auth/2fa/enable').send({ code: currentCode() });
    expect(ok.status).toBe(200);
    expect(ok.body.data.twoFactorEnabled).toBe(true);
    expect((await jwtHttp.post('/api/auth/2fa/setup')).status).toBe(409);
  });

  describe('once enabled', () => {
    beforeEach(async () => {
      await jwtHttp.post('/api/auth/2fa/enable').send({ code: currentCode() });
      // The enable step used up the current code; move the stored step back so we can log in.
      await User.updateOne({ email }, { totpLastStep: 0 });
    });

    it('a correct password alone is not enough', async () => {
      const res = await login({});
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ twoFactorRequired: true });
    });

    it('logs in with a valid code', async () => {
      const res = await login({ code: currentCode() });
      expect(res.status).toBe(200);
      expect(res.body.data.token).toBeTruthy();
      expect(res.body.data.user.twoFactorEnabled).toBe(true);
    });

    it('rejects a wrong code and a wrong password with a code', async () => {
      expect((await login({ code: '123456' })).status).toBe(401);
      const bad = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'wrong-password', code: currentCode() });
      expect(bad.status).toBe(401);
      expect(bad.body.message).toBe('Invalid email or password');
    });

    it('does not accept the same code twice', async () => {
      const code = currentCode();
      expect((await login({ code })).status).toBe(200);
      const again = await login({ code });
      expect(again.status).toBe(401);
    });

    it('rejects a code that is not 6 digits', async () => {
      expect((await login({ code: 'abc' })).status).toBe(400);
    });

    it('never exposes the secret', async () => {
      const me = await jwtHttp.get('/api/auth/me');
      expect(JSON.stringify(me.body)).not.toContain(secret);
      const data = await jwtHttp.get('/api/auth/me/export');
      expect(JSON.stringify(data.body)).not.toContain(secret);
    });

    it('turning it off needs the password and a fresh code', async () => {
      const noPass = await jwtHttp
        .post('/api/auth/2fa/disable')
        .send({ password: 'nope-nope-1', code: currentCode() });
      expect(noPass.status).toBe(400);
      const noCode = await jwtHttp
        .post('/api/auth/2fa/disable')
        .send({ password, code: '111111' });
      expect(noCode.status).toBe(401);
      await User.updateOne({ email }, { totpLastStep: 0 });
      const off = await jwtHttp
        .post('/api/auth/2fa/disable')
        .send({ password, code: currentCode() });
      expect(off.status).toBe(200);
      expect(off.body.data.twoFactorEnabled).toBe(false);
      expect((await login({})).body.data.token).toBeTruthy();
    });

    it('is not available to API keys', async () => {
      const key = (await jwtHttp.post('/api/api-keys').send({ name: 'k1' })).body.data
        .key;
      const res = await request(app).post('/api/auth/2fa/setup').set('X-API-Key', key);
      expect(res.status).toBe(401);
    });
  });
});

describe('domain expiry', () => {
  it('finds the registrable domain', () => {
    const d = domainService.registrableDomain;
    expect(d('www.example.com')).toBe('example.com');
    expect(d('api.eu.example.org')).toBe('example.org');
    expect(d('shop.example.co.uk')).toBe('example.co.uk');
    expect(d('example.com.au')).toBe('example.com.au');
    expect(d('localhost')).toBeNull();
    expect(d('192.168.1.1')).toBeNull();
    expect(d('::1')).toBeNull();
    expect(d('example.com.')).toBe('example.com');
  });

  it('reads the expiration event from RDAP', async () => {
    axios.get.mockResolvedValue({
      data: {
        events: [
          { eventAction: 'registration', eventDate: '2000-01-01T00:00:00Z' },
          { eventAction: 'expiration', eventDate: '2027-06-01T00:00:00Z' },
        ],
      },
    });
    const date = await domainService.getDomainExpiry('www.example.com');
    expect(date.toISOString()).toBe('2027-06-01T00:00:00.000Z');
    expect(axios.get.mock.calls[0][0]).toBe('https://rdap.org/domain/example.com');
  });

  it('returns null on errors, missing events and bad dates', async () => {
    axios.get.mockRejectedValueOnce(new Error('timeout'));
    expect(await domainService.getDomainExpiry('example.com')).toBeNull();
    axios.get.mockResolvedValueOnce({ data: { events: [] } });
    expect(await domainService.getDomainExpiry('example.com')).toBeNull();
    axios.get.mockResolvedValueOnce({
      data: { events: [{ eventAction: 'expiration', eventDate: 'not a date' }] },
    });
    expect(await domainService.getDomainExpiry('example.com')).toBeNull();
    expect(await domainService.getDomainExpiry('localhost')).toBeNull();
  });

  it('is stored by a check and then only looked up once a day', async () => {
    process.env.DOMAIN_CHECK_ENABLED = 'true';
    axios.get.mockResolvedValue({
      data: {
        events: [{ eventAction: 'expiration', eventDate: '2027-06-01T00:00:00Z' }],
      },
    });
    axios.request.mockResolvedValue({ status: 200, data: 'ok' });
    const service = await createService({
      name: 'Domain svc',
      url: 'https://www.example.com',
    });
    const first = await checkService.performCheck(service);
    expect(first.service.domainExpiresAt.toISOString()).toBe('2027-06-01T00:00:00.000Z');
    await checkService.performCheck(first.service);
    expect(axios.get).toHaveBeenCalledTimes(1);
    const stale = await Service.findByIdAndUpdate(
      service._id,
      { domainCheckedAt: new Date(Date.now() - 2 * DAY) },
      { new: true }
    );
    await checkService.performCheck(stale);
    expect(axios.get).toHaveBeenCalledTimes(2);
  });

  it('is skipped for heartbeat monitors and when switched off', async () => {
    axios.get.mockResolvedValue({ data: { events: [] } });
    const hb = await http
      .post('/api/services')
      .send({ name: 'Cron job', type: 'heartbeat' });
    const saved = await Service.findById(hb.body.data._id);
    await checkService.performCheck(saved);
    expect(axios.get).not.toHaveBeenCalled();
    axios.request.mockResolvedValue({ status: 200, data: 'ok' });
    const svc = await createService({ name: 'Plain', url: 'https://www.example.com' });
    await checkService.performCheck(svc);
    expect(axios.get).not.toHaveBeenCalled();
  });
});

describe('recurring maintenance', () => {
  const at = (iso) => new Date(iso);
  const win = (extra) =>
    new MaintenanceWindow({
      owner: user._id,
      title: 'Nightly',
      startsAt: at('2026-12-01T02:00:00Z'),
      endsAt: at('2026-12-01T03:00:00Z'),
      ...extra,
    });

  it('one-time windows only count inside their slot', () => {
    const w = win({ repeat: 'none' });
    expect(maintenanceService.isActiveAt(w, at('2026-12-01T02:30:00Z'))).toBe(true);
    expect(maintenanceService.isActiveAt(w, at('2026-12-02T02:30:00Z'))).toBe(false);
  });

  it('daily windows repeat every day, in UTC', () => {
    const w = win({ repeat: 'daily' });
    expect(maintenanceService.isActiveAt(w, at('2026-12-15T02:30:00Z'))).toBe(true);
    expect(maintenanceService.isActiveAt(w, at('2026-12-15T03:30:00Z'))).toBe(false);
    expect(maintenanceService.isActiveAt(w, at('2026-12-15T01:59:00Z'))).toBe(false);
    expect(maintenanceService.isActiveAt(w, at('2026-11-30T02:30:00Z'))).toBe(false);
  });

  it('weekly windows repeat on the same weekday only', () => {
    const w = win({ repeat: 'weekly' });
    expect(maintenanceService.isActiveAt(w, at('2026-12-08T02:30:00Z'))).toBe(true);
    expect(maintenanceService.isActiveAt(w, at('2026-12-09T02:30:00Z'))).toBe(false);
  });

  it('occurrence gives the next slot when the current one is over', () => {
    const w = win({ repeat: 'daily' });
    const occ = maintenanceService.occurrence(w, at('2026-12-15T10:00:00Z'));
    expect(occ.start.toISOString()).toBe('2026-12-16T02:00:00.000Z');
  });

  it('skips checks in a later occurrence of a repeating window', async () => {
    const service = await createService({ name: 'Nightly svc', url: 'https://n.com' });
    const start = new Date(Date.now() - 3 * DAY - 10 * 60 * 1000);
    await MaintenanceWindow.create({
      owner: user._id,
      title: 'Repeats',
      startsAt: start,
      endsAt: new Date(start.getTime() + 2 * HOUR),
      repeat: 'daily',
    });
    const result = await checkService.performCheck(service);
    expect(result.skipped).toBe(true);
  });

  it('is created through the API and validated', async () => {
    const startsAt = new Date(Date.now() + HOUR).toISOString();
    const ok = await http.post('/api/maintenance').send({
      title: 'Weekly patching',
      startsAt,
      endsAt: new Date(Date.now() + 3 * HOUR).toISOString(),
      repeat: 'weekly',
    });
    expect(ok.status).toBe(201);
    expect(ok.body.data.repeat).toBe('weekly');
    const tooLong = await http.post('/api/maintenance').send({
      title: 'Too long daily',
      startsAt,
      endsAt: new Date(Date.now() + 26 * HOUR).toISOString(),
      repeat: 'daily',
    });
    expect(tooLong.status).toBe(400);
    const bad = await http.post('/api/maintenance').send({
      title: 'Odd repeat',
      startsAt,
      endsAt: new Date(Date.now() + 3 * HOUR).toISOString(),
      repeat: 'monthly',
    });
    expect(bad.status).toBe(400);
  });

  it('shows the next occurrence on the public status page', async () => {
    await createService({ name: 'Public svc', url: 'https://p.com', isPublic: true });
    const start = new Date(Date.now() - 5 * DAY + HOUR);
    await MaintenanceWindow.create({
      owner: user._id,
      title: 'Daily backup',
      startsAt: start,
      endsAt: new Date(start.getTime() + HOUR),
      repeat: 'daily',
    });
    const res = await request(app).get(`/api/public/status/${user.statusSlug}`);
    const [m] = res.body.data.maintenance;
    expect(m.title).toBe('Daily backup');
    expect(m.repeat).toBe('daily');
    expect(new Date(m.startsAt).getTime()).toBeGreaterThan(Date.now() - DAY);
  });
});

describe('weekly digest', () => {
  const monday = new Date('2026-12-21T09:00:00Z'); // a Monday
  beforeEach(() => {
    process.env.SMTP_HOST = 'smtp.test';
  });

  it('builds a summary with uptime and incidents per service', async () => {
    const svc = await createService({ name: 'Pay API', url: 'https://pay.com' });
    await Incident.create({ service: svc._id, reason: 'boom' });
    const { subject, text } = await digestService.buildDigest(user);
    expect(subject).toMatch(/weekly summary/);
    expect(text).toContain('1 services, 1 incidents (1 still open)');
    expect(text).toContain('- Pay API: no data uptime');
    expect(text).toContain('1 incident');
  });

  it('can be sent on demand, needs SMTP, and is login-token only', async () => {
    const ok = await http.post('/api/auth/digest/send');
    expect(ok.status).toBe(200);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: user.email,
        subject: expect.stringContaining('weekly'),
      })
    );
    delete process.env.SMTP_HOST;
    expect((await http.post('/api/auth/digest/send')).status).toBe(503);
    const key = (await http.post('/api/api-keys').send({ name: 'k2' })).body.data.key;
    const viaKey = await request(app).post('/api/auth/digest/send').set('X-API-Key', key);
    expect(viaKey.status).toBe(401);
  });

  it('is sent to opted-in users on Monday morning only, once a week', async () => {
    await http.put('/api/auth/me').send({ weeklyDigest: true });
    const other = await createUser();
    expect(await digestService.runWeeklyDigests(new Date('2026-12-22T09:00:00Z'))).toBe(
      0
    ); // Tuesday
    expect(await digestService.runWeeklyDigests(new Date('2026-12-21T07:00:00Z'))).toBe(
      0
    ); // too early
    expect(await digestService.runWeeklyDigests(monday)).toBe(1);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0].to).toBe(user.email);
    expect(sendMail.mock.calls[0][0].to).not.toBe(other.user.email);
    expect(await digestService.runWeeklyDigests(new Date('2026-12-21T09:01:00Z'))).toBe(
      0
    );
    expect(await digestService.runWeeklyDigests(new Date('2026-12-28T09:00:00Z'))).toBe(
      1
    );
  });

  it('does nothing without SMTP and survives a mail failure', async () => {
    await http.put('/api/auth/me').send({ weeklyDigest: true });
    delete process.env.SMTP_HOST;
    expect(await digestService.runWeeklyDigests(monday)).toBe(0);
    process.env.SMTP_HOST = 'smtp.test';
    sendMail.mockRejectedValueOnce(new Error('mail server down'));
    expect(await digestService.runWeeklyDigests(monday)).toBe(0);
    expect((await User.findById(user._id)).lastDigestAt).toBeNull();
  });

  it('validates the opt-in flag', async () => {
    expect((await http.put('/api/auth/me').send({ weeklyDigest: 'yes' })).status).toBe(
      400
    );
    const on = await http.put('/api/auth/me').send({ weeklyDigest: true });
    expect(on.body.data.weeklyDigest).toBe(true);
  });
});

// supertest only fills res.text for text types, so read the SVG body ourselves.
const getSvg = async (url) => {
  const res = await request(app)
    .get(url)
    .buffer(true)
    .parse((r, cb) => {
      let data = '';
      r.setEncoding('utf8');
      r.on('data', (chunk) => (data += chunk));
      r.on('end', () => cb(null, data));
    });
  res.text = res.body;
  return res;
};

describe('status badge', () => {
  it('returns an SVG that other sites may embed', async () => {
    await createService({
      name: 'Up one',
      url: 'https://u.com',
      isPublic: true,
      currentStatus: 'UP',
    });
    const res = await getSvg(`/api/public/status/${user.statusSlug}/badge.svg`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('image/svg+xml');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.text).toContain('operational');
    expect(res.text).toContain('#16a34a');
  });

  it('reflects outages and empty pages', async () => {
    const empty = await getSvg(`/api/public/status/${user.statusSlug}/badge.svg`);
    expect(empty.text).toContain('no services');
    await createService({
      name: 'Down one',
      url: 'https://d.com',
      isPublic: true,
      currentStatus: 'DOWN',
    });
    const down = await getSvg(`/api/public/status/${user.statusSlug}/badge.svg`);
    expect(down.text).toContain('major outage');
    await createService({
      name: 'Up one',
      url: 'https://u.com',
      isPublic: true,
      currentStatus: 'UP',
    });
    const partial = await getSvg(`/api/public/status/${user.statusSlug}/badge.svg`);
    expect(partial.text).toContain('partial outage');
  });

  it('404s for an unknown page', async () => {
    expect((await getSvg('/api/public/status/nobody-here/badge.svg')).status).toBe(404);
  });
});

describe('public incident links', () => {
  let service;
  beforeEach(async () => {
    service = await createService({
      name: 'Linked',
      url: 'https://l.com',
      isPublic: true,
    });
  });
  const get = (id, slug = user.statusSlug) =>
    request(app).get(`/api/public/status/${slug}/incidents/${id}`);

  it('returns one incident with updates and postmortem, and no private data', async () => {
    const incident = await Incident.create({
      service: service._id,
      reason: 'boom',
      status: 'RESOLVED',
      postmortem: 'fixed',
      updates: [{ status: 'identified', message: 'Found it' }],
      notes: [{ text: 'secret internal note' }],
    });
    const res = await get(incident.id);
    expect(res.status).toBe(200);
    expect(res.body.data.incident).toMatchObject({
      service: 'Linked',
      postmortem: 'fixed',
    });
    expect(res.body.data.incident.updates[0].message).toBe('Found it');
    expect(JSON.stringify(res.body)).not.toContain('secret internal note');
    expect(JSON.stringify(res.body)).not.toContain('https://l.com');
  });

  it('hides incidents of private services and of other users', async () => {
    const priv = await createService({ name: 'Private', url: 'https://p.com' });
    const hidden = await Incident.create({ service: priv._id });
    expect((await get(hidden.id)).status).toBe(404);
    const other = await createUser();
    const theirs = await serviceFactory(other.user._id)({
      name: 'Theirs',
      url: 'https://t.com',
      isPublic: true,
    });
    const foreign = await Incident.create({ service: theirs._id });
    expect((await get(foreign.id)).status).toBe(404);
    expect((await get('abc')).status).toBe(400);
    expect((await get(foreign.id, 'nobody-here')).status).toBe(404);
  });

  it('is linked from the RSS feed', async () => {
    const incident = await Incident.create({ service: service._id, reason: 'x' });
    const res = await request(app).get(`/api/public/status/${user.statusSlug}/rss`);
    expect(res.text).toContain(`/status/${user.statusSlug}/incidents/${incident.id}`);
  });
});

describe('bulk tags', () => {
  let a;
  let b;
  beforeEach(async () => {
    a = await createService({ name: 'Svc A1', url: 'https://a.com', tags: ['web'] });
    b = await createService({
      name: 'Svc B1',
      url: 'https://b.com',
      tags: ['t1', 't2', 't3', 't4', 't5'],
    });
  });
  const bulk = (body) => http.post('/api/services/bulk').send(body);

  it('adds a tag, skipping services that already have it or have 5 tags', async () => {
    const res = await bulk({ action: 'tag', tag: ' Prod ', ids: [a.id, b.id] });
    expect(res.body.data.affected).toBe(1);
    expect((await Service.findById(a._id)).tags).toEqual(['web', 'prod']);
    expect((await Service.findById(b._id)).tags).toHaveLength(5);
    const again = await bulk({ action: 'tag', tag: 'prod', ids: [a.id] });
    expect(again.body.data.affected).toBe(0);
    expect((await Service.findById(a._id)).tags).toEqual(['web', 'prod']);
  });

  it('removes a tag', async () => {
    const res = await bulk({ action: 'untag', tag: 'web', ids: [a.id, b.id] });
    expect(res.body.data.affected).toBe(1);
    expect((await Service.findById(a._id)).tags).toEqual([]);
  });

  it('needs a valid tag and never touches other users', async () => {
    expect((await bulk({ action: 'tag', ids: [a.id] })).status).toBe(400);
    expect((await bulk({ action: 'tag', tag: 'x', ids: [a.id] })).status).toBe(400);
    const other = await createUser();
    const theirs = await serviceFactory(other.user._id)({
      name: 'Theirs',
      url: 'https://t.com',
    });
    const res = await bulk({ action: 'tag', tag: 'mine', ids: [theirs.id] });
    expect(res.body.data.affected).toBe(0);
    expect((await Service.findById(theirs._id)).tags).toEqual([]);
  });
});

describe('webhook retry', () => {
  const setup = async () => {
    const service = await createService({
      name: 'Retry me',
      url: 'https://r.com',
      alertWebhookUrl: 'https://hooks.example.com/x',
    });
    const incident = await Incident.create({ service: service._id });
    return { service, incident };
  };
  const httpError = (status) =>
    Object.assign(new Error(`status ${status}`), { response: { status } });

  it('retries once after a network error and reports success', async () => {
    const { service, incident } = await setup();
    axios.post
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce({ status: 200 });
    const [web] = await notificationService.notifyIncident(service, 'opened', incident);
    expect(web.ok).toBe(true);
    expect(axios.post).toHaveBeenCalledTimes(2);
  });

  it('retries 5xx and 429 but gives up after the second failure', async () => {
    const { service, incident } = await setup();
    axios.post.mockRejectedValue(httpError(503));
    const [web] = await notificationService.notifyIncident(service, 'opened', incident);
    expect(web.ok).toBe(false);
    expect(axios.post).toHaveBeenCalledTimes(2);
    axios.post.mockReset();
    axios.post
      .mockRejectedValueOnce(httpError(429))
      .mockResolvedValueOnce({ status: 200 });
    const [again] = await notificationService.notifyIncident(service, 'opened', incident);
    expect(again.ok).toBe(true);
  });

  it('does not retry client errors such as 404', async () => {
    const { service, incident } = await setup();
    axios.post.mockRejectedValue(httpError(404));
    const [web] = await notificationService.notifyIncident(service, 'opened', incident);
    expect(web.ok).toBe(false);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });
});

describe('custom status page address', () => {
  const setSlug = (statusSlug, c = http) => c.put('/api/auth/me').send({ statusSlug });

  it('can be changed and then serves the page', async () => {
    const res = await setSlug('acme-status');
    expect(res.status).toBe(200);
    expect(res.body.data.statusSlug).toBe('acme-status');
    expect((await request(app).get('/api/public/status/acme-status')).status).toBe(200);
    expect((await request(app).get(`/api/public/status/${user.statusSlug}`)).status).toBe(
      404
    );
  });

  it('is unique', async () => {
    await setSlug('taken-name');
    const other = await createUser();
    const res = await setSlug('taken-name', client(other.token));
    expect(res.status).toBe(400);
    expect(res.body.errors[0]).toMatchObject({ field: 'statusSlug' });
  });

  it('keeping your own address is fine, and bad ones are rejected', async () => {
    expect((await setSlug(user.statusSlug)).status).toBe(200);
    for (const bad of [
      'ab',
      'UPPER',
      '-dash',
      'has space',
      'a'.repeat(31),
      'under_score',
    ]) {
      expect((await setSlug(bad)).status).toBe(400);
    }
  });

  it('is part of the audit-safe profile only for the login token', async () => {
    const key = (await http.post('/api/api-keys').send({ name: 'k3' })).body.data.key;
    const res = await request(app)
      .put('/api/auth/me')
      .set('X-API-Key', key)
      .send({ statusSlug: 'by-key' });
    expect(res.status).toBe(401);
  });
});

describe('authService wiring', () => {
  it('toPublicUser style data never includes secrets after setup', async () => {
    await authService.startTwoFactor(user._id);
    const me = await http.get('/api/auth/me');
    expect(me.body.data).not.toHaveProperty('totpSecret');
    expect(me.body.data.twoFactorEnabled).toBe(false);
  });
});

describe('large response bodies', () => {
  const { Readable } = require('stream');
  const bigStream = (bytes) => {
    const chunk = Buffer.alloc(64 * 1024, 'a');
    let sent = 0;
    return new Readable({
      read() {
        if (sent >= bytes) return this.push(null);
        sent += chunk.length;
        return this.push(chunk);
      },
    });
  };

  it('a healthy page bigger than 1 MB is UP, not DOWN', async () => {
    const service = await createService({
      name: 'Huge page',
      url: 'https://big.example.com',
    });
    const stream = bigStream(5 * 1024 * 1024);
    axios.request.mockResolvedValue({ status: 200, data: stream });
    const { check } = await checkService.performCheck(service);
    expect(check.status).toBe('UP');
    expect(stream.destroyed).toBe(true); // we stop downloading, we do not read 5 MB
  });

  it('keyword checks read the start of a big page and still find the word', async () => {
    const service = await createService({
      name: 'Keyword big',
      url: 'https://kw.example.com',
      keywordMode: 'contains',
      keyword: 'Welcome',
    });
    axios.request.mockResolvedValue({
      status: 200,
      data: Readable.from([
        Buffer.from('<h1>Welcome</h1>'),
        Buffer.alloc(3 * 1024 * 1024, 'x'),
      ]),
    });
    const { check } = await checkService.performCheck(service);
    expect(check.status).toBe('UP');
  });

  it('a keyword past the first 1 MB is reported as missing', async () => {
    const service = await createService({
      name: 'Keyword late',
      url: 'https://late.example.com',
      keywordMode: 'contains',
      keyword: 'Welcome',
    });
    axios.request.mockResolvedValue({
      status: 200,
      data: Readable.from([Buffer.alloc(2 * 1024 * 1024, 'x'), Buffer.from('Welcome')]),
    });
    const { check } = await checkService.performCheck(service);
    expect(check.status).toBe('DOWN');
    expect(check.error).toMatch(/not found/);
  });

  it('still reports a wrong status code on a streamed response', async () => {
    const service = await createService({
      name: 'Wrong code',
      url: 'https://wc.example.com',
    });
    axios.request.mockResolvedValue({ status: 500, data: Readable.from(['oops']) });
    const { check } = await checkService.performCheck(service);
    expect(check).toMatchObject({ status: 'DOWN', statusCode: 500 });
  });
});
