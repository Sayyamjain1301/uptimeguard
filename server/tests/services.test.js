const mongoose = require('mongoose');
const Service = require('../src/models/Service');
const Check = require('../src/models/Check');
const Incident = require('../src/models/Incident');
const { createUser, serviceFactory, client } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

const valid = { name: 'My API', url: 'https://example.com', intervalMinutes: 5 };

let createService;
let http;

beforeAll(startTestDb);
beforeEach(async () => {
  const { user, token } = await createUser();
  http = client(token);
  createService = serviceFactory(user._id);
});
afterEach(clearTestDb);
afterAll(stopTestDb);

describe('POST /api/services', () => {
  it('creates a service with defaults', async () => {
    const res = await http.post('/api/services').send(valid);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      name: 'My API',
      expectedStatus: 200,
      timeoutSeconds: 10,
      isActive: true,
      currentStatus: 'UNKNOWN',
    });
  });

  it('ignores fields clients may not set', async () => {
    const res = await http.post('/api/services').send({ ...valid, currentStatus: 'UP' });
    expect(res.body.data.currentStatus).toBe('UNKNOWN');
  });

  const invalidCases = [
    ['missing name', { url: 'https://a.com' }, 'name'],
    ['short name', { name: 'a', url: 'https://a.com' }, 'name'],
    ['long name', { name: 'x'.repeat(61), url: 'https://a.com' }, 'name'],
    ['missing url', { name: 'Test' }, 'url'],
    ['bad url', { name: 'Test', url: 'not a url' }, 'url'],
    ['ftp url', { name: 'Test', url: 'ftp://a.com' }, 'url'],
    ['localhost url', { name: 'Test', url: 'http://localhost:3000' }, 'url'],
    ['127 url', { name: 'Test', url: 'http://127.0.0.1' }, 'url'],
    ['0.0.0.0 url', { name: 'Test', url: 'http://0.0.0.0' }, 'url'],
    ['10.x url', { name: 'Test', url: 'http://10.1.2.3' }, 'url'],
    ['172.16 url', { name: 'Test', url: 'http://172.16.0.1' }, 'url'],
    ['192.168 url', { name: 'Test', url: 'http://192.168.1.1' }, 'url'],
    ['169.254 url', { name: 'Test', url: 'http://169.254.169.254' }, 'url'],
    ['bad interval', { ...valid, intervalMinutes: 7 }, 'intervalMinutes'],
    ['bad expectedStatus', { ...valid, expectedStatus: 700 }, 'expectedStatus'],
    ['bad timeout', { ...valid, timeoutSeconds: 31 }, 'timeoutSeconds'],
    ['bad isActive', { ...valid, isActive: 'yes' }, 'isActive'],
  ];

  it.each(invalidCases)('rejects %s with 400', async (_label, body, field) => {
    const res = await http.post('/api/services').send(body);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors.map((e) => e.field)).toContain(field);
  });

  it('allows private URLs when ALLOW_PRIVATE_URLS=true', async () => {
    process.env.ALLOW_PRIVATE_URLS = 'true';
    const res = await http
      .post('/api/services')
      .send({ name: 'Local', url: 'http://localhost:3000' });
    delete process.env.ALLOW_PRIVATE_URLS;
    expect(res.status).toBe(201);
  });

  it('returns 409 for a duplicate url', async () => {
    await http.post('/api/services').send(valid);
    const res = await http.post('/api/services').send({ ...valid, name: 'Other' });
    expect(res.status).toBe(409);
  });
});

describe('GET /api/services', () => {
  beforeEach(async () => {
    await createService([
      { name: 'Alpha', url: 'https://alpha.com', currentStatus: 'UP' },
      { name: 'Beta', url: 'https://beta.com', currentStatus: 'DOWN' },
    ]);
  });

  it('lists all services', async () => {
    const res = await http.get('/api/services');
    expect(res.body.data).toHaveLength(2);
  });

  it('filters by status', async () => {
    const res = await http.get('/api/services?status=DOWN');
    expect(res.body.data.map((s) => s.name)).toEqual(['Beta']);
  });

  it('searches by name case-insensitively', async () => {
    const res = await http.get('/api/services?search=alp');
    expect(res.body.data.map((s) => s.name)).toEqual(['Alpha']);
  });

  it('treats search text as plain text, not a regex', async () => {
    const res = await http.get('/api/services?search=.*');
    expect(res.body.data).toHaveLength(0);
  });

  it('rejects an invalid status filter', async () => {
    const res = await http.get('/api/services?status=BROKEN');
    expect(res.status).toBe(400);
  });
});

describe('GET/PUT/DELETE /api/services/:id', () => {
  let service;
  beforeEach(async () => {
    service = await createService({ name: 'Alpha', url: 'https://alpha.com' });
  });

  it('gets one service', async () => {
    const res = await http.get(`/api/services/${service._id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Alpha');
  });

  it('returns 400 for an invalid id', async () => {
    const res = await http.get('/api/services/abc');
    expect(res.status).toBe(400);
  });

  it('returns 404 for a missing id', async () => {
    const res = await http.get(`/api/services/${new mongoose.Types.ObjectId()}`);
    expect(res.status).toBe(404);
  });

  it('updates a service partially', async () => {
    const res = await http
      .put(`/api/services/${service._id}`)
      .send({ name: 'Renamed', isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      name: 'Renamed',
      isActive: false,
      url: 'https://alpha.com',
    });
  });

  it('rejects an invalid update', async () => {
    const res = await http.put(`/api/services/${service._id}`).send({ url: 'bad' });
    expect(res.status).toBe(400);
  });

  it('returns 404 when updating a missing service', async () => {
    const res = await http
      .put(`/api/services/${new mongoose.Types.ObjectId()}`)
      .send({ name: 'Nope' });
    expect(res.status).toBe(404);
  });

  it('deletes a service with its checks and incidents', async () => {
    await Check.create({ service: service._id, status: 'UP' });
    await Incident.create({ service: service._id });
    const res = await http.delete(`/api/services/${service._id}`);
    expect(res.status).toBe(200);
    expect(await Service.countDocuments()).toBe(0);
    expect(await Check.countDocuments()).toBe(0);
    expect(await Incident.countDocuments()).toBe(0);
  });
});

describe('GET /api/services pagination', () => {
  it('returns meta and honours page and limit', async () => {
    await createService(
      Array.from({ length: 5 }, (_, i) => ({
        name: `Svc ${i}`,
        url: `https://s${i}.com`,
      }))
    );
    const res = await http.get('/api/services?limit=2&page=3');
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toEqual({ page: 3, limit: 2, total: 5, pages: 3 });
  });

  it('rejects invalid paging', async () => {
    expect((await http.get('/api/services?limit=0')).status).toBe(400);
  });
});
