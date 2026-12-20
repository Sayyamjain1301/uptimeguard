const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const Service = require('../src/models/Service');
const Incident = require('../src/models/Incident');
const notificationService = require('../src/services/notificationService');
const { createUser, client, serviceFactory } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

jest.mock('axios');

let user;
let token;
let http;
let createService;

const MIN = 60 * 1000;
const minutesAgo = (m) => new Date(Date.now() - m * MIN);
const nowHour = () => new Date().getUTCHours();

beforeAll(startTestDb);
beforeEach(async () => {
  ({ user, token } = await createUser());
  http = client(token);
  createService = serviceFactory(user._id);
  axios.post.mockResolvedValue({ status: 200 });
});
afterEach(async () => {
  jest.resetAllMocks();
  await clearTestDb();
});
afterAll(stopTestDb);

const hooked = (extra = {}) =>
  createService({
    name: 'Hooked',
    url: 'https://hooked.com',
    alertWebhookUrl: 'https://hooks.example.com/x',
    ...extra,
  });

describe('quiet hours', () => {
  it('knows when a window contains a time, including windows that wrap midnight', () => {
    const at = (h) => new Date(Date.UTC(2026, 0, 1, h));
    const day = { quietHoursStart: 9, quietHoursEnd: 17 };
    expect(notificationService.isQuietHours(day, at(9))).toBe(true);
    expect(notificationService.isQuietHours(day, at(16))).toBe(true);
    expect(notificationService.isQuietHours(day, at(17))).toBe(false);
    const night = { quietHoursStart: 22, quietHoursEnd: 6 };
    expect(notificationService.isQuietHours(night, at(23))).toBe(true);
    expect(notificationService.isQuietHours(night, at(3))).toBe(true);
    expect(notificationService.isQuietHours(night, at(12))).toBe(false);
    expect(notificationService.isQuietHours({}, at(3))).toBe(false);
    expect(
      notificationService.isQuietHours({ quietHoursStart: 5, quietHoursEnd: 5 }, at(5))
    ).toBe(false);
  });

  it('mutes reminders during quiet hours but still sends the first alert', async () => {
    const service = await hooked({
      quietHoursStart: nowHour(),
      quietHoursEnd: (nowHour() + 1) % 24,
    });
    const incident = await Incident.create({ service: service._id, reason: 'boom' });
    const reminder = await notificationService.notifyIncident(
      service,
      'reminder',
      incident
    );
    expect(reminder[0]).toMatchObject({ skipped: true });
    expect(reminder[0].message).toMatch(/Quiet hours/);
    expect(axios.post).not.toHaveBeenCalled();
    await notificationService.notifyIncident(service, 'opened', incident);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('sends reminders outside quiet hours', async () => {
    const service = await hooked({
      quietHoursStart: (nowHour() + 2) % 24,
      quietHoursEnd: (nowHour() + 3) % 24,
    });
    const incident = await Incident.create({ service: service._id, reason: 'boom' });
    await notificationService.notifyIncident(service, 'reminder', incident);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('must be set as a pair', async () => {
    const base = { name: 'Quiet one', url: 'https://q.com' };
    expect(
      (await http.post('/api/services').send({ ...base, quietHoursStart: 22 })).status
    ).toBe(400);
    const ok = await http
      .post('/api/services')
      .send({ ...base, quietHoursStart: 22, quietHoursEnd: 6 });
    expect(ok.status).toBe(201);
    expect(ok.body.data.quietHoursEnd).toBe(6);
    expect(
      (await http.put(`/api/services/${ok.body.data._id}`).send({ quietHoursEnd: null }))
        .status
    ).toBe(400);
    const off = await http
      .put(`/api/services/${ok.body.data._id}`)
      .send({ quietHoursStart: null, quietHoursEnd: null });
    expect(off.status).toBe(200);
    expect(off.body.data.quietHoursStart).toBeNull();
  });

  it('rejects hours outside 0-23', async () => {
    const res = await http.post('/api/services').send({
      name: 'Bad hours',
      url: 'https://b.com',
      quietHoursStart: 24,
      quietHoursEnd: 1,
    });
    expect(res.status).toBe(400);
  });
});

describe('snooze alerts', () => {
  const snooze = (id, minutes, c = http) =>
    c.post(`/api/services/${id}/snooze`).send({ minutes });

  it('pauses real alerts but still lets test alerts through', async () => {
    const service = await hooked();
    const res = await snooze(service.id, 60);
    expect(res.status).toBe(200);
    expect(new Date(res.body.data.alertsMutedUntil) - Date.now()).toBeGreaterThan(
      59 * MIN
    );
    const fresh = await Service.findById(service._id);
    const incident = await Incident.create({ service: service._id });
    const results = await notificationService.notifyIncident(fresh, 'opened', incident);
    expect(results[0].message).toMatch(/snoozed/);
    expect(axios.post).not.toHaveBeenCalled();
    await notificationService.sendTest(fresh);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('can be cleared with 0 minutes', async () => {
    const service = await hooked();
    await snooze(service.id, 30);
    const res = await snooze(service.id, 0);
    expect(res.body.data.alertsMutedUntil).toBeNull();
    const fresh = await Service.findById(service._id);
    const incident = await Incident.create({ service: service._id });
    await notificationService.notifyIncident(fresh, 'opened', incident);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('stops muting once the time has passed', async () => {
    const service = await hooked({ alertsMutedUntil: minutesAgo(1) });
    const incident = await Incident.create({ service: service._id });
    await notificationService.notifyIncident(service, 'opened', incident);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('still escalates while snoozed, because escalation goes to a separate on-call contact', async () => {
    const service = await hooked({
      alertsMutedUntil: new Date(Date.now() + 60 * MIN),
      escalationWebhookUrl: 'https://hooks.example.com/escalate',
    });
    const incident = await Incident.create({ service: service._id });
    const results = await notificationService.notifyIncident(
      service,
      'escalated',
      incident
    );
    expect(results[0].skipped).not.toBe(true);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('validates minutes and ownership', async () => {
    const service = await hooked();
    expect((await snooze(service.id, -1)).status).toBe(400);
    expect((await snooze(service.id, 10081)).status).toBe(400);
    expect((await snooze(service.id, 'abc')).status).toBe(400);
    const other = await createUser();
    expect((await snooze(service.id, 5, client(other.token))).status).toBe(404);
  });

  it('cannot be set by editing the service directly', async () => {
    const service = await hooked();
    await http
      .put(`/api/services/${service.id}`)
      .send({ alertsMutedUntil: new Date(Date.now() + 99999999) });
    expect((await Service.findById(service._id)).alertsMutedUntil).toBeNull();
  });
});

describe('runbook link', () => {
  it('accepts http(s) links only', async () => {
    const base = { name: 'Runbook svc', url: 'https://r.com' };
    expect(
      (
        await http
          .post('/api/services')
          .send({ ...base, runbookUrl: 'javascript:alert(1)' })
      ).status
    ).toBe(400);
    const ok = await http
      .post('/api/services')
      .send({ ...base, runbookUrl: 'https://wiki.example.com/runbook' });
    expect(ok.status).toBe(201);
  });

  it('is included in generic and Slack alerts and in the test message', async () => {
    const service = await hooked({
      runbookUrl: 'https://wiki.example.com/rb',
      alertWebhookType: 'slack',
    });
    const incident = { _id: 'x', startedAt: new Date(), reason: 'r', status: 'OPEN' };
    const slack = notificationService.shapePayload('slack', service, 'opened', incident);
    expect(slack.attachments[0].text).toContain('Runbook: https://wiki.example.com/rb');
    const generic = notificationService.buildPayload(service, 'opened', incident);
    expect(generic.service.runbookUrl).toBe('https://wiki.example.com/rb');
  });

  it('adds nothing when there is no runbook', async () => {
    const service = await hooked();
    const incident = { _id: 'x', startedAt: new Date(), reason: 'r', status: 'OPEN' };
    const slack = notificationService.shapePayload('slack', service, 'opened', incident);
    expect(slack.attachments[0].text).not.toContain('Runbook');
  });
});

describe('alert delivery log', () => {
  it('records sent, failed and skipped alerts on the incident', async () => {
    const service = await hooked({ alertEmail: 'oncall@example.com' });
    const incident = await Incident.create({ service: service._id });
    axios.post.mockRejectedValue(new Error('connect ECONNREFUSED'));
    await notificationService.notifyIncident(service, 'opened', incident);
    const saved = await Incident.findById(incident._id);
    const web = saved.deliveries.find((d) => d.channel === 'webhook');
    const mail = saved.deliveries.find((d) => d.channel === 'email');
    expect(web).toMatchObject({ event: 'opened', ok: false });
    expect(web.message).toContain('ECONNREFUSED');
    expect(mail).toMatchObject({ skipped: true });
  });

  it('records muted alerts too', async () => {
    const service = await hooked({ alertsMutedUntil: new Date(Date.now() + 5 * MIN) });
    const incident = await Incident.create({ service: service._id });
    await notificationService.notifyIncident(service, 'opened', incident);
    const saved = await Incident.findById(incident._id);
    expect(saved.deliveries[0].message).toMatch(/snoozed/);
  });

  it('does not record test alerts and is returned by the incident API', async () => {
    const service = await hooked();
    const incident = await Incident.create({ service: service._id });
    await notificationService.sendTest(service);
    await notificationService.notifyIncident(service, 'opened', incident);
    const res = await http.get(`/api/incidents/${incident.id}`);
    expect(res.body.data.deliveries.map((d) => d.event)).toEqual(['opened', 'opened']);
  });

  it('keeps only the latest 40 entries', async () => {
    const service = await hooked();
    const incident = await Incident.create({ service: service._id });
    for (let i = 0; i < 25; i += 1) {
      await notificationService.notifyIncident(service, 'reminder', incident);
    }
    expect((await Incident.findById(incident._id)).deliveries).toHaveLength(40);
  });
});

describe('read-only API keys', () => {
  const makeKey = async (scope) => {
    const res = await http.post('/api/api-keys').send({ name: 'CI key', scope });
    return res.body.data;
  };
  const withKey = (key) => ({
    get: (u) => request(app).get(u).set('X-API-Key', key),
    post: (u) => request(app).post(u).set('X-API-Key', key),
    delete: (u) => request(app).delete(u).set('X-API-Key', key),
  });

  it('can read but not change anything', async () => {
    const created = await makeKey('read');
    expect(created.scope).toBe('read');
    const service = await createService({ name: 'Readable', url: 'https://read.com' });
    const key = withKey(created.key);
    expect((await key.get('/api/services')).status).toBe(200);
    const blocked = await key
      .post('/api/services')
      .send({ name: 'No way', url: 'https://x.com' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.message).toMatch(/read-only/);
    expect((await key.delete(`/api/services/${service.id}`)).status).toBe(403);
    expect((await key.post(`/api/services/${service.id}/check`)).status).toBe(403);
    expect(await Service.countDocuments()).toBe(1);
  });

  it('write keys (the default) still work as before', async () => {
    const created = await makeKey(undefined);
    expect(created.scope).toBe('write');
    const res = await withKey(created.key)
      .post('/api/services')
      .send({ name: 'Created by key', url: 'https://ck.com' });
    expect(res.status).toBe(201);
  });

  it('shows the scope in the list and rejects an unknown scope', async () => {
    await makeKey('read');
    const list = await http.get('/api/api-keys');
    expect(list.body.data[0].scope).toBe('read');
    const bad = await http
      .post('/api/api-keys')
      .send({ name: 'Odd key', scope: 'admin' });
    expect(bad.status).toBe(400);
  });
});

describe('status page announcement, colour and groups', () => {
  it('saves and returns them on the public page', async () => {
    const res = await http.put('/api/auth/me').send({
      statusAnnouncement: 'Planned database upgrade on Friday',
      statusAccent: '#0ea5e9',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.statusAccent).toBe('#0ea5e9');
    await createService({
      name: 'API one',
      url: 'https://a.com',
      isPublic: true,
      group: 'Core',
    });
    const page = await request(app).get(`/api/public/status/${user.statusSlug}`);
    expect(page.body.data.announcement).toBe('Planned database upgrade on Friday');
    expect(page.body.data.accent).toBe('#0ea5e9');
    expect(page.body.data.services[0].group).toBe('Core');
  });

  it('rejects bad colours and long announcements, and allows clearing', async () => {
    expect((await http.put('/api/auth/me').send({ statusAccent: 'red' })).status).toBe(
      400
    );
    expect((await http.put('/api/auth/me').send({ statusAccent: '#12345' })).status).toBe(
      400
    );
    expect(
      (await http.put('/api/auth/me').send({ statusAnnouncement: 'x'.repeat(301) }))
        .status
    ).toBe(400);
    const cleared = await http
      .put('/api/auth/me')
      .send({ statusAccent: '', statusAnnouncement: '' });
    expect(cleared.status).toBe(200);
  });

  it('validates the service group', async () => {
    const res = await http
      .post('/api/services')
      .send({ name: 'Grouped', url: 'https://g.com', group: 'g'.repeat(31) });
    expect(res.status).toBe(400);
    const ok = await http
      .post('/api/services')
      .send({ name: 'Grouped', url: 'https://g.com', group: ' Core ' });
    expect(ok.body.data.group).toBe('Core');
  });
});

describe('incident search', () => {
  beforeEach(async () => {
    const pay = await createService({ name: 'Payments API', url: 'https://pay.com' });
    const blog = await createService({ name: 'Blog', url: 'https://blog.com' });
    await Incident.create({ service: pay._id, reason: 'Connection refused' });
    await Incident.create({ service: blog._id, reason: 'Timeout after 10s' });
  });
  const search = async (q, extra = '') =>
    (await http.get(`/api/incidents?q=${encodeURIComponent(q)}${extra}`)).body.data;

  it('matches the reason', async () => {
    const found = await search('timeout');
    expect(found).toHaveLength(1);
    expect(found[0].service.name).toBe('Blog');
  });

  it('matches the service name', async () => {
    const found = await search('payments');
    expect(found).toHaveLength(1);
    expect(found[0].reason).toBe('Connection refused');
  });

  it('returns nothing when nothing matches and treats regex characters as text', async () => {
    expect(await search('nope')).toEqual([]);
    expect(await search('.*')).toEqual([]);
  });

  it('works together with the status filter', async () => {
    expect(await search('timeout', '&status=RESOLVED')).toEqual([]);
    expect(await search('timeout', '&status=OPEN')).toHaveLength(1);
  });

  it("never returns another user's incidents", async () => {
    const other = await createUser();
    const res = await client(other.token).get('/api/incidents?q=timeout');
    expect(res.body.data).toEqual([]);
  });
});

describe('download my data', () => {
  it('returns everything about the account without secrets', async () => {
    const service = await createService({
      name: 'Mine',
      url: 'https://mine.com',
      webhookSecret: 'sekret-value',
      webhookSecretSet: true,
    });
    await Incident.create({ service: service._id, reason: 'boom', postmortem: 'fixed' });
    await http.post('/api/api-keys').send({ name: 'My key' });
    const res = await http.get('/api/auth/me/export');
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('uptimeguard-my-data.json');
    const data = res.body.data;
    expect(data.account.email).toBe(user.email);
    expect(data.services).toHaveLength(1);
    expect(data.incidents[0].postmortem).toBe('fixed');
    expect(data.apiKeys[0]).toMatchObject({ name: 'My key', scope: 'write' });
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('sekret-value');
    expect(text).not.toContain('passwordHash');
    expect(text).not.toContain('keyHash');
  });

  it("does not include another user's data", async () => {
    const other = await createUser();
    await serviceFactory(other.user._id)({ name: 'Theirs', url: 'https://t.com' });
    const res = await http.get('/api/auth/me/export');
    expect(res.body.data.services).toEqual([]);
  });

  it('needs a login token, not an API key', async () => {
    expect((await request(app).get('/api/auth/me/export')).status).toBe(401);
    const key = (await http.post('/api/api-keys').send({ name: 'Keyed' })).body.data.key;
    const viaKey = await request(app).get('/api/auth/me/export').set('X-API-Key', key);
    expect(viaKey.status).toBe(401);
  });
});
