const mongoose = require('mongoose');
const Incident = require('../src/models/Incident');
const { createUser, serviceFactory, client } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

let serviceA;
let serviceB;
let openIncident;

let createService;
let http;

beforeAll(startTestDb);
beforeEach(async () => {
  const { user, token } = await createUser();
  http = client(token);
  createService = serviceFactory(user._id);
});
beforeEach(async () => {
  serviceA = await createService({ name: 'Alpha', url: 'https://a.com' });
  serviceB = await createService({ name: 'Bravo', url: 'https://b.com' });
  openIncident = await Incident.create({ service: serviceA._id, reason: 'boom' });
  await Incident.create({
    service: serviceB._id,
    status: 'RESOLVED',
    resolvedAt: new Date(),
    durationSeconds: 60,
  });
});
afterEach(clearTestDb);
afterAll(stopTestDb);

describe('GET /api/incidents', () => {
  it('lists all incidents with the service name populated', async () => {
    const res = await http.get('/api/incidents');
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].service.name).toBeDefined();
  });

  it('filters by status', async () => {
    const open = await http.get('/api/incidents?status=OPEN');
    expect(open.body.data).toHaveLength(1);
    const resolved = await http.get('/api/incidents?status=RESOLVED');
    expect(resolved.body.data[0].status).toBe('RESOLVED');
  });

  it('filters by service', async () => {
    const res = await http.get(`/api/incidents?service=${serviceB._id}`);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].service.name).toBe('Bravo');
  });

  it('rejects bad filters', async () => {
    expect((await http.get('/api/incidents?status=NOPE')).status).toBe(400);
    expect((await http.get('/api/incidents?service=123')).status).toBe(400);
  });
});

describe('GET /api/incidents/:id', () => {
  it('returns one incident', async () => {
    const res = await http.get(`/api/incidents/${openIncident._id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.reason).toBe('boom');
  });

  it('returns 400 for a bad id and 404 for a missing one', async () => {
    expect((await http.get('/api/incidents/xyz')).status).toBe(400);
    const missing = new mongoose.Types.ObjectId();
    expect((await http.get(`/api/incidents/${missing}`)).status).toBe(404);
  });
});

describe('POST /api/incidents/:id/notes', () => {
  const post = (id, body) => http.post(`/api/incidents/${id}/notes`).send(body);

  it('adds a trimmed note', async () => {
    const res = await post(openIncident._id, { text: '  Restarted the pod  ' });
    expect(res.status).toBe(201);
    expect(res.body.data.notes).toHaveLength(1);
    expect(res.body.data.notes[0].text).toBe('Restarted the pod');
  });

  it('keeps earlier notes when adding another', async () => {
    await post(openIncident._id, { text: 'first' });
    const res = await post(openIncident._id, { text: 'second' });
    expect(res.body.data.notes.map((n) => n.text)).toEqual(['first', 'second']);
  });

  it.each([
    ['empty text', { text: '' }],
    ['blank text', { text: '   ' }],
    ['missing text', {}],
    ['too long', { text: 'x'.repeat(501) }],
    ['non-string', { text: 123 }],
  ])('rejects %s', async (_label, body) => {
    const res = await post(openIncident._id, body);
    expect(res.status).toBe(400);
    expect(res.body.errors[0].field).toBe('text');
  });

  it('returns 404 for a missing incident', async () => {
    const res = await post(new mongoose.Types.ObjectId(), { text: 'hello' });
    expect(res.status).toBe(404);
  });
});

describe('incident ownership and pagination', () => {
  it('hides incidents of other users', async () => {
    const other = await createUser();
    const stranger = client(other.token);
    expect((await stranger.get('/api/incidents')).body.data).toHaveLength(0);
    expect((await stranger.get(`/api/incidents/${openIncident._id}`)).status).toBe(404);
    expect(
      (
        await stranger
          .post(`/api/incidents/${openIncident._id}/notes`)
          .send({ text: 'hi' })
      ).status
    ).toBe(404);
    expect(
      (await stranger.get(`/api/incidents?service=${serviceA._id}`)).body.data
    ).toHaveLength(0);
  });

  it('paginates and returns meta', async () => {
    const res = await http.get('/api/incidents?limit=1&page=2');
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toEqual({ page: 2, limit: 1, total: 2, pages: 2 });
  });

  it('rejects bad paging values', async () => {
    expect((await http.get('/api/incidents?page=0')).status).toBe(400);
    expect((await http.get('/api/incidents?limit=101')).status).toBe(400);
  });
});
