const net = require('net');
const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const Service = require('../src/models/Service');
const Check = require('../src/models/Check');
const Incident = require('../src/models/Incident');
const MaintenanceWindow = require('../src/models/MaintenanceWindow');
const checkService = require('../src/services/checkService');
const { runDueChecks } = require('../src/jobs/scheduler');
const { createUser, client, serviceFactory } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

jest.mock('axios');

let user;
let token;
let http;
let createService;

beforeAll(startTestDb);
beforeEach(async () => {
  ({ user, token } = await createUser());
  http = client(token);
  createService = serviceFactory(user._id);
});
afterEach(async () => {
  jest.resetAllMocks();
  delete process.env.ALLOW_PRIVATE_URLS;
  await clearTestDb();
});
afterAll(stopTestDb);

const checkNow = async (service) =>
  checkService.performCheck(await Service.findById(service._id));
const HOUR = 3600 * 1000;

describe('keyword monitoring', () => {
  const make = (keywordMode, keyword = 'Welcome') =>
    createService({ name: 'Site', url: 'https://site.com', keyword, keywordMode });

  it('is UP when a required keyword is present', async () => {
    axios.request.mockResolvedValue({ status: 200, data: '<h1>Welcome back</h1>' });
    expect((await checkNow(await make('contains'))).check.status).toBe('UP');
  });

  it('is DOWN with a clear error when a required keyword is missing', async () => {
    axios.request.mockResolvedValue({ status: 200, data: '<h1>Error page</h1>' });
    const { check } = await checkNow(await make('contains'));
    expect(check.status).toBe('DOWN');
    expect(check.error).toBe('Keyword "Welcome" not found in the response');
  });

  it('is DOWN when a forbidden keyword appears', async () => {
    axios.request.mockResolvedValue({ status: 200, data: 'Fatal error: database' });
    const { check } = await checkNow(await make('absent', 'Fatal error'));
    expect(check.status).toBe('DOWN');
    expect(check.error).toMatch(/Forbidden keyword/);
  });

  it('is UP when a forbidden keyword is absent', async () => {
    axios.request.mockResolvedValue({ status: 200, data: 'all good' });
    expect((await checkNow(await make('absent', 'Fatal error'))).check.status).toBe('UP');
  });

  it('still fails on the wrong status code before looking at the body', async () => {
    axios.request.mockResolvedValue({ status: 500, data: 'Welcome' });
    expect((await checkNow(await make('contains'))).check.error).toMatch(
      /Expected status 200/
    );
  });

  it('is validated when saving', async () => {
    const body = { name: 'Site', url: 'https://site.com' };
    const noKeyword = await http
      .post('/api/services')
      .send({ ...body, keywordMode: 'contains' });
    expect(noKeyword.body.errors[0].field).toBe('keyword');
    const head = await http
      .post('/api/services')
      .send({ ...body, method: 'HEAD', keyword: 'x', keywordMode: 'contains' });
    expect(head.body.errors[0].field).toBe('keywordMode');
    expect(
      (await http.post('/api/services').send({ ...body, keywordMode: 'sometimes' }))
        .status
    ).toBe(400);
  });
});

describe('custom request (method, headers, body)', () => {
  it('sends the configured method, headers and body', async () => {
    axios.request.mockResolvedValue({ status: 200, data: '' });
    const service = await createService({
      name: 'Api',
      url: 'https://api.example.com',
      method: 'POST',
      requestHeaders: [{ name: 'Authorization', value: 'Bearer abc' }],
      requestBody: '{"ping":true}',
    });
    await checkNow(service);
    const config = axios.request.mock.calls[0][0];
    expect(config.method).toBe('POST');
    expect(config.data).toBe('{"ping":true}');
    expect(config.headers).toMatchObject({
      Authorization: 'Bearer abc',
      'User-Agent': 'UptimeGuard/1.0',
    });
  });

  it('does not send a body for GET requests', async () => {
    axios.request.mockResolvedValue({ status: 200, data: '' });
    await checkNow(
      await createService({ name: 'Api', url: 'https://a.com', requestBody: 'x' })
    );
    expect(axios.request.mock.calls[0][0].data).toBeUndefined();
  });

  it.each([
    [
      'too many headers',
      {
        requestHeaders: Array.from({ length: 6 }, (_, i) => ({
          name: `X-${i}`,
          value: 'a',
        })),
      },
    ],
    ['forbidden header', { requestHeaders: [{ name: 'Host', value: 'evil.com' }] }],
    ['bad header name', { requestHeaders: [{ name: 'Bad Name', value: 'a' }] }],
    ['header injection', { requestHeaders: [{ name: 'X-A', value: 'a\r\nX-B: b' }] }],
    ['bad method', { method: 'DELETE' }],
    ['long body', { requestBody: 'x'.repeat(1001) }],
  ])('rejects %s', async (_label, extra) => {
    const res = await http
      .post('/api/services')
      .send({ name: 'Api', url: 'https://a.com', ...extra });
    expect(res.status).toBe(400);
  });
});

describe('slow response flag', () => {
  it('flags a healthy but slow response without opening an incident', async () => {
    axios.request.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve({ status: 200, data: '' }), 120)
        )
    );
    const service = await createService({
      name: 'Slow',
      url: 'https://s.com',
      slowThresholdMs: 50,
    });
    const { check, service: updated } = await checkNow(service);
    expect(check).toMatchObject({ status: 'UP', slow: true });
    expect(updated.lastCheckSlow).toBe(true);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('is not slow without a threshold or when fast enough', async () => {
    axios.request.mockResolvedValue({ status: 200, data: '' });
    expect(
      (await checkNow(await createService({ name: 'Aaa', url: 'https://a.com' }))).check
        .slow
    ).toBe(false);
    const fast = await createService({
      name: 'Bbb',
      url: 'https://b.com',
      slowThresholdMs: 5000,
    });
    expect((await checkNow(fast)).check.slow).toBe(false);
  });

  it('validates the threshold range', async () => {
    const body = { name: 'Aaa', url: 'https://a.com' };
    expect(
      (await http.post('/api/services').send({ ...body, slowThresholdMs: 10 })).status
    ).toBe(400);
    expect(
      (await http.post('/api/services').send({ ...body, slowThresholdMs: 500 })).status
    ).toBe(201);
  });
});

describe('TCP port monitoring', () => {
  let server;
  let port;
  beforeEach(async () => {
    server = net.createServer((socket) => socket.end());
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    ({ port } = server.address());
    process.env.ALLOW_PRIVATE_URLS = 'true';
  });
  afterEach(() => new Promise((resolve) => server.close(resolve)));

  it('is UP when the port accepts connections', async () => {
    const service = await createService({
      name: 'DB',
      type: 'tcp',
      url: `tcp://127.0.0.1:${port}`,
    });
    const { check } = await checkNow(service);
    expect(check).toMatchObject({ status: 'UP', statusCode: null, error: null });
    expect(check.responseTimeMs).toEqual(expect.any(Number));
  });

  it('is DOWN with the error code when the port is closed', async () => {
    const closed = await new Promise((resolve) => {
      const probe = net.createServer().listen(0, '127.0.0.1', () => {
        const { port: free } = probe.address();
        probe.close(() => resolve(free));
      });
    });
    const service = await createService({
      name: 'DB',
      type: 'tcp',
      url: `tcp://127.0.0.1:${closed}`,
    });
    const { check } = await checkNow(service);
    expect(check.status).toBe('DOWN');
    expect(check.error).toMatch(/ECONNREFUSED/);
  });

  it('can be created through the API and validates the target', async () => {
    delete process.env.ALLOW_PRIVATE_URLS;
    const ok = await http
      .post('/api/services')
      .send({ name: 'DB', type: 'tcp', url: 'tcp://db.example.com:5432' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.type).toBe('tcp');
    const bad = [
      'https://db.example.com',
      'tcp://db.example.com',
      'tcp://db.example.com:70000',
      'tcp://127.0.0.1:5432',
      'tcp://192.168.1.5:22',
    ];
    for (const url of bad) {
      const res = await http
        .post('/api/services')
        .send({ name: 'DB2', type: 'tcp', url });
      expect(res.status).toBe(400);
      expect(res.body.errors[0].field).toBe('url');
    }
  });
});

describe('heartbeat monitoring', () => {
  const createHeartbeat = async (overrides = {}) =>
    (
      await http.post('/api/services').send({
        name: 'Nightly backup',
        type: 'heartbeat',
        intervalMinutes: 5,
        ...overrides,
      })
    ).body.data;

  it('creates a service with a secret token and a made-up address', async () => {
    const hb = await createHeartbeat();
    expect(hb.type).toBe('heartbeat');
    expect(hb.heartbeatToken).toMatch(/^[a-f0-9]{32}$/);
    expect(hb.url).toBe(`heartbeat://${hb.heartbeatToken}`);
  });

  it('a ping (GET or POST, no login) records an UP check', async () => {
    const hb = await createHeartbeat();
    expect((await request(app).get(`/api/heartbeat/${hb.heartbeatToken}`)).status).toBe(
      200
    );
    expect((await request(app).post(`/api/heartbeat/${hb.heartbeatToken}`)).status).toBe(
      200
    );
    const saved = await Service.findById(hb._id);
    expect(saved.currentStatus).toBe('UP');
    expect(saved.lastHeartbeatAt).toBeTruthy();
    expect(await Check.countDocuments({ service: hb._id, status: 'UP' })).toBe(2);
  });

  it('rejects unknown and malformed tokens', async () => {
    expect((await request(app).get(`/api/heartbeat/${'a'.repeat(32)}`)).status).toBe(404);
    expect((await request(app).get('/api/heartbeat/nope')).status).toBe(400);
  });

  it('goes DOWN and opens an incident when pings stop, and recovers on the next ping', async () => {
    const hb = await createHeartbeat();
    await request(app).get(`/api/heartbeat/${hb.heartbeatToken}`);
    await Service.updateOne(
      { _id: hb._id },
      { lastHeartbeatAt: new Date(Date.now() - 20 * 60 * 1000) }
    );
    const { check } = await checkNow(hb);
    expect(check.status).toBe('DOWN');
    expect(check.error).toMatch(/No heartbeat for/);
    expect(await Incident.countDocuments({ status: 'OPEN' })).toBe(1);

    await request(app).get(`/api/heartbeat/${hb.heartbeatToken}`);
    expect(await Incident.countDocuments({ status: 'RESOLVED' })).toBe(1);
  });

  it('the scheduler only checks heartbeats that are overdue', async () => {
    const fresh = await createHeartbeat();
    const late = await createHeartbeat({ name: 'Late job' });
    await Service.updateOne({ _id: fresh._id }, { lastHeartbeatAt: new Date() });
    await Service.updateOne(
      { _id: late._id },
      { lastHeartbeatAt: new Date(Date.now() - HOUR) }
    );
    expect(await runDueChecks()).toBe(1);
    expect((await Service.findById(late._id)).currentStatus).toBe('DOWN');
    expect((await Service.findById(fresh._id)).currentStatus).toBe('UNKNOWN');
  });

  it('keeps the address when updated and ignores pings for paused services', async () => {
    const hb = await createHeartbeat();
    const res = await http
      .put(`/api/services/${hb._id}`)
      .send({ url: 'https://evil.com', name: 'Renamed' });
    expect(res.body.data.url).toBe(hb.url);
    await http.put(`/api/services/${hb._id}`).send({ isActive: false });
    await request(app).get(`/api/heartbeat/${hb.heartbeatToken}`);
    expect(await Check.countDocuments({ service: hb._id })).toBe(0);
  });
});

describe('tags', () => {
  it('normalises tags, filters by tag and lists all tags', async () => {
    const body = (name, tags) => ({
      name,
      url: `https://${name.toLowerCase()}.com`,
      tags,
    });
    await http.post('/api/services').send(body('Alpha', ['Prod', 'API']));
    await http.post('/api/services').send(body('Beta', ['staging']));
    const filtered = await http.get('/api/services?tag=PROD');
    expect(filtered.body.data.map((s) => s.name)).toEqual(['Alpha']);
    expect(filtered.body.data[0].tags).toEqual(['prod', 'api']);
    expect((await http.get('/api/services/tags')).body.data).toEqual([
      'api',
      'prod',
      'staging',
    ]);
  });

  it('rejects too many or badly formed tags', async () => {
    const base = { name: 'Alpha', url: 'https://alpha.com' };
    expect(
      (
        await http
          .post('/api/services')
          .send({ ...base, tags: ['a', 'b', 'c', 'd', 'e', 'f'] })
      ).status
    ).toBe(400);
    expect(
      (await http.post('/api/services').send({ ...base, tags: ['<script>'] })).status
    ).toBe(400);
  });

  it('only lists your own tags', async () => {
    await createService({ name: 'Mine', url: 'https://mine.com', tags: ['mine'] });
    const other = await createUser();
    expect((await client(other.token).get('/api/services/tags')).body.data).toEqual([]);
  });
});

describe('maintenance windows', () => {
  const inHours = (h) => new Date(Date.now() + h * HOUR).toISOString();
  const create = (body) => http.post('/api/maintenance').send(body);

  it('skips checks, incidents and alerts while a window covers the service', async () => {
    axios.request.mockResolvedValue({ status: 500, data: '' });
    const service = await createService({ name: 'Db', url: 'https://db.com' });
    await create({ title: 'Upgrade', startsAt: inHours(-1), endsAt: inHours(1) });
    const result = await checkNow(service);
    expect(result).toMatchObject({ skipped: true, reason: 'maintenance' });
    expect(axios.request).not.toHaveBeenCalled();
    expect(await Check.countDocuments()).toBe(0);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('the API reports a skipped manual check and flags services as under maintenance', async () => {
    const service = await createService({ name: 'Db', url: 'https://db.com' });
    await create({ title: 'Upgrade', startsAt: inHours(-1), endsAt: inHours(1) });
    const res = await http.post(`/api/services/${service._id}/check`);
    expect(res.status).toBe(201);
    expect(res.body.data.skipped).toBe(true);
    expect((await http.get('/api/services')).body.data[0].underMaintenance).toBe(true);
    expect(
      (await http.get(`/api/services/${service._id}`)).body.data.underMaintenance
    ).toBe(true);
  });

  it('only affects the selected services, and only while it is active', async () => {
    axios.request.mockResolvedValue({ status: 200, data: '' });
    const [covered, other] = await createService([
      { name: 'Covered', url: 'https://c.com' },
      { name: 'Other', url: 'https://o.com' },
    ]);
    await create({
      title: 'Partial',
      startsAt: inHours(-1),
      endsAt: inHours(1),
      services: [covered._id],
    });
    await create({ title: 'Later', startsAt: inHours(2), endsAt: inHours(3) });
    await create({ title: 'Past', startsAt: inHours(-5), endsAt: inHours(-4) });
    expect((await checkNow(covered)).skipped).toBe(true);
    expect((await checkNow(other)).check.status).toBe('UP');
  });

  it('the scheduler counts skipped services as checked but records nothing', async () => {
    const service = await createService({ name: 'Db', url: 'https://db.com' });
    await create({ title: 'Upgrade', startsAt: inHours(-1), endsAt: inHours(1) });
    await runDueChecks();
    expect(await Check.countDocuments({ service: service._id })).toBe(0);
  });

  it('validates the window', async () => {
    const ok = { title: 'Upgrade', startsAt: inHours(1), endsAt: inHours(2) };
    expect((await create(ok)).status).toBe(201);
    expect((await create({ ...ok, title: 'x' })).status).toBe(400);
    expect((await create({ ...ok, startsAt: 'nope' })).status).toBe(400);
    expect((await create({ ...ok, endsAt: inHours(0.5) })).status).toBe(400);
    expect((await create({ ...ok, endsAt: inHours(24 * 31) })).status).toBe(400);
    expect((await create({ ...ok, services: ['abc'] })).status).toBe(400);
  });

  it('rejects services that belong to someone else', async () => {
    const other = await createUser();
    const theirs = await serviceFactory(other.user._id)({
      name: 'Theirs',
      url: 'https://t.com',
    });
    const res = await create({
      title: 'Sneaky',
      startsAt: inHours(1),
      endsAt: inHours(2),
      services: [theirs._id],
    });
    expect(res.status).toBe(400);
    expect(res.body.errors[0].field).toBe('services');
  });

  it('lists and deletes only your own windows', async () => {
    const created = (
      await create({ title: 'Mine', startsAt: inHours(1), endsAt: inHours(2) })
    ).body.data;
    expect((await http.get('/api/maintenance')).body.data).toHaveLength(1);
    const other = client((await createUser()).token);
    expect((await other.get('/api/maintenance')).body.data).toHaveLength(0);
    expect((await other.delete(`/api/maintenance/${created._id}`)).status).toBe(404);
    expect((await http.delete(`/api/maintenance/${created._id}`)).status).toBe(200);
    expect(await MaintenanceWindow.countDocuments()).toBe(0);
  });
});

describe('public incident updates and the public page', () => {
  let incident;
  beforeEach(async () => {
    const service = await createService({
      name: 'Public API',
      url: 'https://p.com',
      isPublic: true,
    });
    incident = await Incident.create({ service: service._id, reason: 'boom' });
  });
  const post = (body) => http.post(`/api/incidents/${incident._id}/updates`).send(body);

  it('adds updates and rejects bad ones', async () => {
    const res = await post({ status: 'investigating', message: '  Looking into it  ' });
    expect(res.status).toBe(201);
    expect(res.body.data.updates[0]).toMatchObject({
      status: 'investigating',
      message: 'Looking into it',
    });
    expect((await post({ status: 'fixed', message: 'x' })).status).toBe(400);
    expect((await post({ status: 'identified', message: '' })).status).toBe(400);
    expect((await post({ status: 'identified', message: 'x'.repeat(501) })).status).toBe(
      400
    );
  });

  it('cannot update someone else’s incident', async () => {
    const other = client((await createUser()).token);
    const res = await other
      .post(`/api/incidents/${incident._id}/updates`)
      .send({ status: 'identified', message: 'hi' });
    expect(res.status).toBe(404);
  });

  it('shows updates (not notes) and active maintenance on the public page', async () => {
    await post({ status: 'identified', message: 'Database is the cause' });
    await http
      .post(`/api/incidents/${incident._id}/notes`)
      .send({ text: 'secret internal note' });
    await http.post('/api/maintenance').send({
      title: 'Planned upgrade',
      startsAt: new Date(Date.now() - HOUR).toISOString(),
      endsAt: new Date(Date.now() + HOUR).toISOString(),
    });
    const res = await request(app).get(`/api/public/status/${user.statusSlug}`);
    const page = res.body.data;
    expect(page.incidents[0].updates[0]).toMatchObject({
      status: 'identified',
      message: 'Database is the cause',
    });
    expect(page.maintenance[0]).toMatchObject({
      title: 'Planned upgrade',
      active: true,
      services: ['Public API'],
    });
    expect(page.services[0].underMaintenance).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/secret internal note/);
  });

  it('hides maintenance windows that only touch private services', async () => {
    const hidden = await createService({ name: 'Hidden', url: 'https://h.com' });
    await http.post('/api/maintenance').send({
      title: 'Private work',
      startsAt: new Date(Date.now() - HOUR).toISOString(),
      endsAt: new Date(Date.now() + HOUR).toISOString(),
      services: [hidden._id],
    });
    const res = await request(app).get(`/api/public/status/${user.statusSlug}`);
    expect(res.body.data.maintenance).toEqual([]);
  });
});

describe('reports and CSV export', () => {
  let service;
  beforeEach(async () => {
    service = await createService({ name: 'Report API', url: 'https://r.com' });
    const now = Date.now();
    await Check.create([
      {
        service: service._id,
        status: 'UP',
        responseTimeMs: 100,
        checkedAt: new Date(now - HOUR),
      },
      {
        service: service._id,
        status: 'UP',
        responseTimeMs: 200,
        checkedAt: new Date(now - 2 * HOUR),
      },
      { service: service._id, status: 'DOWN', checkedAt: new Date(now - 3 * HOUR) },
      { service: service._id, status: 'DOWN', checkedAt: new Date(now - 40 * 24 * HOUR) },
    ]);
    await Incident.create([
      {
        service: service._id,
        status: 'RESOLVED',
        startedAt: new Date(now - 3 * HOUR),
        durationSeconds: 600,
        resolvedAt: new Date(now - 3 * HOUR + 600000),
      },
      {
        service: service._id,
        status: 'RESOLVED',
        startedAt: new Date(now - 5 * HOUR),
        durationSeconds: 200,
        resolvedAt: new Date(now - 5 * HOUR + 200000),
      },
      {
        service: service._id,
        status: 'RESOLVED',
        startedAt: new Date(now - 50 * 24 * HOUR),
        durationSeconds: 9999,
        resolvedAt: new Date(now - 50 * 24 * HOUR + 1000),
      },
    ]);
  });

  it('computes uptime, incidents, downtime, longest outage and MTTR for the period', async () => {
    const res = await http.get('/api/reports?days=30');
    const row = res.body.data.services[0];
    expect(row).toMatchObject({
      name: 'Report API',
      checks: 3,
      uptimePercent: 66.67,
      avgResponseTimeMs: 150,
      incidents: 2,
      downtimeSeconds: 800,
      longestOutageSeconds: 600,
      mttrSeconds: 400,
    });
    expect(res.body.data.totals).toMatchObject({
      services: 1,
      checks: 3,
      incidents: 2,
      mttrSeconds: 400,
    });
  });

  it('counts an open incident as downtime until now and has no MTTR without resolved ones', async () => {
    await Incident.deleteMany({});
    await Incident.create({
      service: service._id,
      startedAt: new Date(Date.now() - 1000 * 1000),
    });
    const row = (await http.get('/api/reports?days=7')).body.data.services[0];
    expect(row.incidents).toBe(1);
    expect(row.downtimeSeconds).toBeGreaterThanOrEqual(999);
    expect(row.mttrSeconds).toBeNull();
  });

  it('shows empty reports for a user without data and validates days', async () => {
    const other = client((await createUser()).token);
    const res = await other.get('/api/reports');
    expect(res.body.data.services).toEqual([]);
    expect(res.body.data.totals.uptimePercent).toBeNull();
    expect((await http.get('/api/reports?days=0')).status).toBe(400);
    expect((await http.get('/api/reports?days=366')).status).toBe(400);
  });

  it('exports services as CSV', async () => {
    const res = await http.get('/api/reports/export?type=services&days=30');
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toMatch(
      /attachment; filename="uptimeguard-services-30d.csv"/
    );
    const [header, line] = res.text.split('\n');
    expect(header).toBe(
      'Service,Type,Checks,Uptime %,Avg response (ms),Incidents,Downtime (s),Longest outage (s),MTTR (s),MTTA (s),SLA target %,Error budget left %'
    );
    expect(line).toBe('Report API,http,3,66.67,150,2,800,600,400,,,');
  });

  it('exports incidents as CSV within the period', async () => {
    const res = await http.get('/api/reports/export?type=incidents&days=30');
    const lines = res.text.split('\n');
    expect(lines[0]).toBe('Service,Status,Started,Resolved,Duration (s),Reason');
    expect(lines).toHaveLength(3);
  });

  it('protects spreadsheet users from formula injection and quotes special characters', async () => {
    await Service.updateOne(
      { _id: service._id },
      { name: '=HYPERLINK("http://evil.com"),x' }
    );
    const res = await http.get('/api/reports/export?type=services');
    expect(
      res.text.split('\n')[1].startsWith(`"'=HYPERLINK(""http://evil.com""),x"`)
    ).toBe(true);
  });

  it('needs a login and a valid type', async () => {
    expect((await request(app).get('/api/reports')).status).toBe(401);
    expect((await http.get('/api/reports/export?type=everything')).status).toBe(400);
  });
});

describe('API keys', () => {
  it('shows the key once, stores only a hash, and lists metadata without the key', async () => {
    const created = (await http.post('/api/api-keys').send({ name: 'CI pipeline' })).body
      .data;
    expect(created.key).toMatch(/^ug_[a-f0-9]{48}$/);
    expect(created.prefix).toBe(created.key.slice(0, 10));
    const list = (await http.get('/api/api-keys')).body.data;
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(created.key);
    const ApiKey = require('../src/models/ApiKey');
    const stored = await ApiKey.findOne();
    expect(stored.keyHash).not.toContain(created.key);
    expect(stored.keyHash).toHaveLength(64);
  });

  it('authenticates API requests with X-API-Key and records last use', async () => {
    await createService({ name: 'Mine', url: 'https://mine.com' });
    const { key } = (await http.post('/api/api-keys').send({ name: 'CI pipeline' })).body
      .data;
    const res = await request(app).get('/api/services').set('X-API-Key', key);
    expect(res.status).toBe(200);
    expect(res.body.data.map((s) => s.name)).toEqual(['Mine']);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect((await http.get('/api/api-keys')).body.data[0].lastUsedAt).toBeTruthy();
  });

  it('rejects wrong keys and revoked keys', async () => {
    expect(
      (await request(app).get('/api/services').set('X-API-Key', 'ug_wrong')).status
    ).toBe(401);
    const created = (await http.post('/api/api-keys').send({ name: 'CI pipeline' })).body
      .data;
    await http.delete(`/api/api-keys/${created.id}`);
    expect(
      (await request(app).get('/api/services').set('X-API-Key', created.key)).status
    ).toBe(401);
  });

  it('keys cannot manage keys, and keys of other users stay private', async () => {
    const created = (await http.post('/api/api-keys').send({ name: 'CI pipeline' })).body
      .data;
    expect(
      (await request(app).get('/api/api-keys').set('X-API-Key', created.key)).status
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/api-keys')
          .set('X-API-Key', created.key)
          .send({ name: 'Sneaky' })
      ).status
    ).toBe(401);
    const other = client((await createUser()).token);
    expect((await other.get('/api/api-keys')).body.data).toHaveLength(0);
    expect((await other.delete(`/api/api-keys/${created.id}`)).status).toBe(404);
  });

  it('validates the name and limits keys per user', async () => {
    expect((await http.post('/api/api-keys').send({ name: 'x' })).status).toBe(400);
    for (let i = 0; i < 10; i += 1) {
      expect(
        (await http.post('/api/api-keys').send({ name: `key number ${i}` })).status
      ).toBe(201);
    }
    expect((await http.post('/api/api-keys').send({ name: 'one too many' })).status).toBe(
      400
    );
  });
});
