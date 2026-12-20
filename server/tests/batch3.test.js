const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const Service = require('../src/models/Service');
const Incident = require('../src/models/Incident');
const Check = require('../src/models/Check');
const notificationService = require('../src/services/notificationService');
const statsService = require('../src/services/statsService');
const { createUser, client, serviceFactory } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

jest.mock('axios');

let user;
let token;
let http;
let createService;

const MIN = 60 * 1000;
const minutesAgo = (m) => new Date(Date.now() - m * MIN);

beforeAll(startTestDb);
beforeEach(async () => {
  ({ user, token } = await createUser());
  http = client(token);
  createService = serviceFactory(user._id);
});
afterEach(async () => {
  jest.resetAllMocks();
  await clearTestDb();
});
afterAll(stopTestDb);

describe('sorting the service list', () => {
  beforeEach(async () => {
    await createService({ name: 'Charlie', url: 'https://c.com', currentStatus: 'UP' });
    await createService({ name: 'Alpha', url: 'https://a.com', currentStatus: 'DOWN' });
    await createService({
      name: 'Bravo',
      url: 'https://b.com',
      currentStatus: 'UNKNOWN',
    });
  });
  const names = async (sort) =>
    (await http.get(`/api/services?sort=${sort}`)).body.data.map((s) => s.name);

  it('sorts by name', async () => {
    expect(await names('name')).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });
  it('puts DOWN services first when sorting by status', async () => {
    expect(await names('status')).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });
  it('sorts oldest first and newest first', async () => {
    expect(await names('oldest')).toEqual(['Charlie', 'Alpha', 'Bravo']);
    expect(await names('newest')).toEqual(['Bravo', 'Alpha', 'Charlie']);
  });
  it('rejects an unknown sort', async () => {
    const res = await http.get('/api/services?sort=banana');
    expect(res.status).toBe(400);
  });
});

describe('bulk actions', () => {
  let a;
  let b;
  beforeEach(async () => {
    a = await createService({ name: 'Svc A1', url: 'https://a.com' });
    b = await createService({ name: 'Svc B1', url: 'https://b.com' });
  });
  const bulk = (body, c = http) => c.post('/api/services/bulk').send(body);

  it('pauses and resumes several services', async () => {
    let res = await bulk({ action: 'pause', ids: [a.id, b.id] });
    expect(res.status).toBe(200);
    expect(res.body.data.affected).toBe(2);
    expect((await Service.find({ isActive: false })).length).toBe(2);
    res = await bulk({ action: 'resume', ids: [a.id] });
    expect(res.body.data.affected).toBe(1);
    expect((await Service.findById(a._id)).isActive).toBe(true);
  });

  it('deletes services together with their checks and incidents', async () => {
    await Check.create({ service: a._id, status: 'UP' });
    await Incident.create({ service: a._id });
    const res = await bulk({ action: 'delete', ids: [a.id] });
    expect(res.body.data.affected).toBe(1);
    expect(await Service.countDocuments()).toBe(1);
    expect(await Check.countDocuments()).toBe(0);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it("never touches another user's services", async () => {
    const other = await createUser();
    const theirs = await serviceFactory(other.user._id)({
      name: 'Theirs',
      url: 'https://t.com',
    });
    const res = await bulk({ action: 'delete', ids: [theirs.id, a.id] });
    expect(res.body.data.affected).toBe(1);
    expect(await Service.findById(theirs._id)).not.toBeNull();
  });

  it('validates the body', async () => {
    expect((await bulk({ action: 'explode', ids: [a.id] })).status).toBe(400);
    expect((await bulk({ action: 'pause', ids: [] })).status).toBe(400);
    expect((await bulk({ action: 'pause', ids: ['nope'] })).status).toBe(400);
  });

  it('needs a login', async () => {
    const res = await request(app).post('/api/services/bulk').send({});
    expect(res.status).toBe(401);
  });
});

describe('export and import of settings', () => {
  it('exports settings without ids, secrets or history', async () => {
    await createService({
      name: 'Exported',
      url: 'https://e.com',
      tags: ['prod'],
      webhookSecret: 'top-secret',
      webhookSecretSet: true,
      currentStatus: 'DOWN',
    });
    const res = await http.get('/api/services/export');
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('uptimeguard-services.json');
    const [item] = res.body.data.services;
    expect(item).toMatchObject({
      name: 'Exported',
      url: 'https://e.com',
      tags: ['prod'],
    });
    expect(JSON.stringify(res.body)).not.toContain('top-secret');
    expect(item).not.toHaveProperty('_id');
    expect(item).not.toHaveProperty('currentStatus');
    expect(item).not.toHaveProperty('owner');
  });

  it('does not export the made-up address of a heartbeat monitor', async () => {
    await http.post('/api/services').send({ name: 'Cron job', type: 'heartbeat' });
    const res = await http.get('/api/services/export');
    expect(res.body.data.services[0].type).toBe('heartbeat');
    expect(res.body.data.services[0]).not.toHaveProperty('url');
  });

  it('only exports your own services', async () => {
    const other = await createUser();
    await serviceFactory(other.user._id)({ name: 'Theirs', url: 'https://t.com' });
    const res = await http.get('/api/services/export');
    expect(res.body.data.services).toEqual([]);
  });

  it('imports an export file again (round trip)', async () => {
    await createService({ name: 'Round trip', url: 'https://rt.com', tags: ['x1'] });
    await http.post('/api/services').send({ name: 'Cron job', type: 'heartbeat' });
    const file = (await http.get('/api/services/export')).body.data;
    await Service.deleteMany({});
    const res = await http.post('/api/services/import').send(file);
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ created: 2, skipped: [] });
    const heartbeat = await Service.findOne({ type: 'heartbeat' });
    expect(heartbeat.heartbeatToken).toBeTruthy();
    expect((await Service.findOne({ name: 'Round trip' })).tags).toEqual(['x1']);
  });

  it('does not create a second heartbeat monitor with the same name', async () => {
    await http.post('/api/services').send({ name: 'Cron job', type: 'heartbeat' });
    const file = (await http.get('/api/services/export')).body.data;
    const res = await http.post('/api/services/import').send(file);
    expect(res.body.data.created).toBe(0);
    expect(res.body.data.skipped).toEqual([
      { name: 'Cron job', reason: 'Already exists' },
    ]);
    expect(await Service.countDocuments({ type: 'heartbeat' })).toBe(1);
  });

  it('skips bad rows and duplicates but keeps the good ones', async () => {
    await createService({ name: 'Existing', url: 'https://exists.com' });
    const res = await http.post('/api/services/import').send({
      services: [
        { name: 'Good one', url: 'https://good.com' },
        { name: 'Existing', url: 'https://exists.com' },
        { name: 'No url here', url: 'ftp://nope.com' },
        { name: 'Private', url: 'http://127.0.0.1' },
        { name: 'x', url: 'https://short.com' },
        'not an object',
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.data.created).toBe(1);
    const reasons = Object.fromEntries(
      res.body.data.skipped.map((s) => [s.name, s.reason])
    );
    expect(reasons.Existing).toBe('Already exists');
    expect(Object.keys(reasons)).toHaveLength(5);
    expect(await Service.countDocuments({ name: 'Good one' })).toBe(1);
  });

  it('cannot import onto another user or set protected fields', async () => {
    const other = await createUser();
    await http.post('/api/services/import').send({
      services: [
        {
          name: 'Sneaky',
          url: 'https://sneaky.com',
          owner: other.user._id,
          currentStatus: 'DOWN',
        },
      ],
    });
    const saved = await Service.findOne({ name: 'Sneaky' });
    expect(String(saved.owner)).toBe(String(user._id));
    expect(saved.currentStatus).toBe('UNKNOWN');
  });

  it('rejects an empty or oversized import', async () => {
    expect((await http.post('/api/services/import').send({ services: [] })).status).toBe(
      400
    );
    const many = Array.from({ length: 51 }, (_, i) => ({
      name: `Svc ${i}`,
      url: `https://s${i}.com`,
    }));
    expect(
      (await http.post('/api/services/import').send({ services: many })).status
    ).toBe(400);
  });

  it('accepts a body bigger than the normal 10kb limit on the import route', async () => {
    const bulky = Array.from({ length: 40 }, (_, i) => ({
      name: `Bulky ${i}`,
      url: `https://bulky${i}.com`,
      requestBody: 'x'.repeat(500),
      method: 'POST',
    }));
    const res = await http.post('/api/services/import').send({ services: bulky });
    expect(res.status).toBe(201);
    expect(res.body.data.created).toBe(40);
  });
});

describe('response time percentiles', () => {
  it('computes p50 and p95 with nearest-rank', () => {
    const sorted = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(statsService.percentile(sorted, 50)).toBe(50);
    expect(statsService.percentile(sorted, 95)).toBe(95);
    expect(statsService.percentile([], 95)).toBeNull();
    expect(statsService.percentile([7], 95)).toBe(7);
  });

  it('returns p50/p95 in the uptime endpoint', async () => {
    const service = await createService({ name: 'Percent', url: 'https://p.com' });
    await Check.create(
      Array.from({ length: 20 }, (_, i) => ({
        service: service._id,
        status: 'UP',
        responseTimeMs: (i + 1) * 10,
        checkedAt: minutesAgo(i + 1),
      }))
    );
    const res = await http.get(`/api/services/${service.id}/uptime?hours=24`);
    expect(res.body.data.p50ResponseTimeMs).toBe(100);
    expect(res.body.data.p95ResponseTimeMs).toBe(190);
  });

  it('returns null percentiles when there are no checks', async () => {
    const service = await createService({ name: 'Empty', url: 'https://empty.com' });
    const res = await http.get(`/api/services/${service.id}/uptime`);
    expect(res.body.data.p95ResponseTimeMs).toBeNull();
  });
});

describe('check history paging and filter', () => {
  let service;
  beforeEach(async () => {
    service = await createService({ name: 'History', url: 'https://h.com' });
    await Check.create(
      Array.from({ length: 12 }, (_, i) => ({
        service: service._id,
        status: i % 3 === 0 ? 'DOWN' : 'UP',
        checkedAt: minutesAgo(i + 1),
      }))
    );
  });
  const list = (qs) => http.get(`/api/services/${service.id}/checks?${qs}`);

  it('pages through checks newest first and reports totals', async () => {
    const first = await list('limit=5&page=1');
    expect(first.body.data).toHaveLength(5);
    expect(first.body.meta).toMatchObject({ page: 1, limit: 5, total: 12, pages: 3 });
    const last = await list('limit=5&page=3');
    expect(last.body.data).toHaveLength(2);
    expect(
      new Date(first.body.data[0].checkedAt) > new Date(last.body.data[0].checkedAt)
    ).toBe(true);
  });

  it('filters by status', async () => {
    const down = await list('status=DOWN');
    expect(down.body.data).toHaveLength(4);
    expect(down.body.data.every((c) => c.status === 'DOWN')).toBe(true);
    expect(down.body.meta.total).toBe(4);
  });

  it('still works without any query (default 50)', async () => {
    const res = await list('');
    expect(res.body.data).toHaveLength(12);
  });

  it('rejects a bad status or page', async () => {
    expect((await list('status=MAYBE')).status).toBe(400);
    expect((await list('page=0')).status).toBe(400);
  });
});

describe('Telegram alerts', () => {
  it('accepts the telegram format and sends plain text', async () => {
    axios.post.mockResolvedValue({ status: 200 });
    const url = 'https://api.telegram.org/bot123:abc/sendMessage?chat_id=42';
    const res = await http.post('/api/services').send({
      name: 'Tele API',
      url: 'https://tele.com',
      alertWebhookUrl: url,
      alertWebhookType: 'telegram',
    });
    expect(res.status).toBe(201);
    const service = await Service.findById(res.body.data._id);
    const results = await notificationService.sendTest(service);
    expect(results[0].ok).toBe(true);
    expect(axios.post.mock.calls[0][0]).toBe(url);
    const body = JSON.parse(axios.post.mock.calls[0][1]);
    expect(Object.keys(body)).toEqual(['text']);
    expect(body.text).toContain('Tele API');
  });

  it('rejects an unknown format', async () => {
    const res = await http.post('/api/services').send({
      name: 'Bad fmt',
      url: 'https://bad.com',
      alertWebhookType: 'carrier-pigeon',
    });
    expect(res.status).toBe(400);
  });
});

describe('incident postmortem', () => {
  let service;
  beforeEach(async () => {
    service = await createService({
      name: 'Post API',
      url: 'https://post.com',
      isPublic: true,
    });
  });
  const write = (id, text, c = http) =>
    c.put(`/api/incidents/${id}/postmortem`).send({ text });

  it('saves a postmortem on a resolved incident', async () => {
    const incident = await Incident.create({
      service: service._id,
      status: 'RESOLVED',
      resolvedAt: new Date(),
    });
    const res = await write(incident.id, 'Root cause: expired certificate.');
    expect(res.status).toBe(200);
    expect(res.body.data.postmortem).toBe('Root cause: expired certificate.');
    expect(res.body.data.postmortemAt).toBeTruthy();
  });

  it('can clear it again', async () => {
    const incident = await Incident.create({
      service: service._id,
      status: 'RESOLVED',
      postmortem: 'old',
    });
    const res = await write(incident.id, '');
    expect(res.body.data.postmortem).toBe('');
    expect(res.body.data.postmortemAt).toBeNull();
  });

  it('refuses an open incident', async () => {
    const incident = await Incident.create({ service: service._id });
    expect((await write(incident.id, 'too early')).status).toBe(409);
  });

  it('refuses text over 5000 characters', async () => {
    const incident = await Incident.create({ service: service._id, status: 'RESOLVED' });
    expect((await write(incident.id, 'x'.repeat(5001))).status).toBe(400);
  });

  it("hides other users' incidents", async () => {
    const incident = await Incident.create({ service: service._id, status: 'RESOLVED' });
    const other = await createUser();
    expect((await write(incident.id, 'hi', client(other.token))).status).toBe(404);
  });

  it('shows the postmortem on the public status page', async () => {
    const incident = await Incident.create({
      service: service._id,
      status: 'RESOLVED',
      resolvedAt: new Date(),
      postmortem: 'We rotated the certificate.',
    });
    const page = await request(app).get(`/api/public/status/${user.statusSlug}`);
    expect(page.body.data.incidents[0].postmortem).toBe('We rotated the certificate.');
    expect(page.body.data.incidents[0].id).toBe(incident.id);
  });
});

describe('RSS feed of the status page', () => {
  it('lists recent incidents with updates and escapes XML', async () => {
    const service = await createService({
      name: 'Tom & <Jerry>',
      url: 'https://tj.com',
      isPublic: true,
    });
    await Incident.create({
      service: service._id,
      status: 'RESOLVED',
      resolvedAt: new Date(),
      reason: 'Timeout > 5s',
      updates: [{ status: 'identified', message: 'Found "it"' }],
      postmortem: 'Fixed',
    });
    const res = await request(app).get(`/api/public/status/${user.statusSlug}/rss`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/rss+xml');
    expect(res.text).toContain('<rss version="2.0">');
    expect(res.text).toContain('[Resolved] Tom &amp; &lt;Jerry&gt;');
    expect(res.text).toContain('Timeout &gt; 5s');
    expect(res.text).toContain('IDENTIFIED: Found &quot;it&quot;');
    expect(res.text).toContain('Postmortem: Fixed');
    expect(res.text).not.toContain('https://tj.com');
  });

  it('leaves out incidents of private services', async () => {
    const service = await createService({ name: 'Secret svc', url: 'https://s.com' });
    await Incident.create({ service: service._id, reason: 'boom' });
    const res = await request(app).get(`/api/public/status/${user.statusSlug}/rss`);
    expect(res.text).not.toContain('Secret svc');
    expect(res.text).not.toContain('<item>');
  });

  it('returns 404 for an unknown page and 400 for a bad address', async () => {
    expect((await request(app).get('/api/public/status/abcdefghij/rss')).status).toBe(
      404
    );
    expect((await request(app).get('/api/public/status/nope/rss')).status).toBe(400);
  });
});
