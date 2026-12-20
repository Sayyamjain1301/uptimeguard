const request = require('supertest');
const app = require('../src/app');
const Service = require('../src/models/Service');
const Incident = require('../src/models/Incident');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

beforeAll(startTestDb);
afterEach(clearTestDb);
afterAll(stopTestDb);

describe('GET /api/dashboard/summary', () => {
  it('returns zeros when empty', async () => {
    const res = await request(app).get('/api/dashboard/summary');
    expect(res.body.data).toEqual({
      totalServices: 0,
      up: 0,
      down: 0,
      unknown: 0,
      openIncidents: 0,
    });
  });

  it('counts services and open incidents', async () => {
    const [, down] = await Service.create([
      { name: 'Up', url: 'https://up.com', currentStatus: 'UP' },
      { name: 'Down', url: 'https://down.com', currentStatus: 'DOWN' },
      { name: 'New', url: 'https://new.com' },
    ]);
    await Incident.create({ service: down._id });
    await Incident.create({ service: down._id, status: 'RESOLVED' });
    const res = await request(app).get('/api/dashboard/summary');
    expect(res.body.data).toEqual({
      totalServices: 3,
      up: 1,
      down: 1,
      unknown: 1,
      openIncidents: 1,
    });
  });
});
