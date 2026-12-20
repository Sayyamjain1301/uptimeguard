const axios = require('axios');
const Service = require('../src/models/Service');
const Incident = require('../src/models/Incident');
const checkService = require('../src/services/checkService');
const { createUser, serviceFactory } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

jest.mock('axios');

let service;

let createService;

beforeAll(startTestDb);
beforeEach(async () => {
  const { user } = await createUser();
  createService = serviceFactory(user._id);
});
beforeEach(async () => {
  service = await createService({ name: 'API', url: 'https://example.com' });
});
afterEach(async () => {
  jest.resetAllMocks();
  await clearTestDb();
});
afterAll(stopTestDb);

// Runs one check with the given fake HTTP status, reloading the service first.
const checkWithStatus = async (status) => {
  axios.request.mockResolvedValue({ status });
  const fresh = await Service.findById(service._id);
  return checkService.performCheck(fresh);
};

describe('incident lifecycle', () => {
  it('opens one incident when a service goes DOWN', async () => {
    await checkWithStatus(500);
    const incidents = await Incident.find();
    expect(incidents).toHaveLength(1);
    expect(incidents[0]).toMatchObject({ status: 'OPEN', resolvedAt: null });
    expect(incidents[0].reason).toMatch(/500/);
  });

  it('opens an incident when going UP -> DOWN', async () => {
    await checkWithStatus(200);
    expect(await Incident.countDocuments()).toBe(0);
    await checkWithStatus(503);
    expect(await Incident.countDocuments({ status: 'OPEN' })).toBe(1);
  });

  it('does not duplicate the incident on repeated DOWN checks', async () => {
    await checkWithStatus(500);
    await checkWithStatus(500);
    await checkWithStatus(502);
    expect(await Incident.countDocuments()).toBe(1);
  });

  it('resolves the incident and stores the duration when the service recovers', async () => {
    await checkWithStatus(500);
    await Incident.updateOne({}, { startedAt: new Date(Date.now() - 90 * 1000) });
    await checkWithStatus(200);
    const incident = await Incident.findOne();
    expect(incident.status).toBe('RESOLVED');
    expect(incident.resolvedAt).toBeTruthy();
    expect(incident.durationSeconds).toBeGreaterThanOrEqual(89);
    expect(incident.durationSeconds).toBeLessThan(100);
  });

  it('does nothing for UP checks when no incident is open', async () => {
    await checkWithStatus(200);
    await checkWithStatus(200);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('opens a new incident for a second outage', async () => {
    await checkWithStatus(500);
    await checkWithStatus(200);
    await checkWithStatus(500);
    expect(await Incident.countDocuments()).toBe(2);
    expect(await Incident.countDocuments({ status: 'OPEN' })).toBe(1);
  });

  it('the database rejects a second OPEN incident for the same service', async () => {
    await Incident.create({ service: service._id });
    await expect(Incident.create({ service: service._id })).rejects.toMatchObject({
      code: 11000,
    });
  });
});
