const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const Service = require('../src/models/Service');
const Incident = require('../src/models/Incident');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

let serviceA;
let serviceB;
let openIncident;

beforeAll(startTestDb);
beforeEach(async () => {
  serviceA = await Service.create({ name: 'Alpha', url: 'https://a.com' });
  serviceB = await Service.create({ name: 'Bravo', url: 'https://b.com' });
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
    const res = await request(app).get('/api/incidents');
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].service.name).toBeDefined();
  });

  it('filters by status', async () => {
    const open = await request(app).get('/api/incidents?status=OPEN');
    expect(open.body.data).toHaveLength(1);
    const resolved = await request(app).get('/api/incidents?status=RESOLVED');
    expect(resolved.body.data[0].status).toBe('RESOLVED');
  });

  it('filters by service', async () => {
    const res = await request(app).get(`/api/incidents?service=${serviceB._id}`);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].service.name).toBe('Bravo');
  });

  it('rejects bad filters', async () => {
    expect((await request(app).get('/api/incidents?status=NOPE')).status).toBe(400);
    expect((await request(app).get('/api/incidents?service=123')).status).toBe(400);
  });
});

describe('GET /api/incidents/:id', () => {
  it('returns one incident', async () => {
    const res = await request(app).get(`/api/incidents/${openIncident._id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.reason).toBe('boom');
  });

  it('returns 400 for a bad id and 404 for a missing one', async () => {
    expect((await request(app).get('/api/incidents/xyz')).status).toBe(400);
    const missing = new mongoose.Types.ObjectId();
    expect((await request(app).get(`/api/incidents/${missing}`)).status).toBe(404);
  });
});

describe('POST /api/incidents/:id/notes', () => {
  const post = (id, body) => request(app).post(`/api/incidents/${id}/notes`).send(body);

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
