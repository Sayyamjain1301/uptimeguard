const axios = require('axios');
const Service = require('../src/models/Service');
const Check = require('../src/models/Check');
const { createUser, serviceFactory, client } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

jest.mock('axios');

let service;

let createService;
let http;

beforeAll(startTestDb);
beforeEach(async () => {
  const { user, token } = await createUser();
  http = client(token);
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

const runCheck = () => http.post(`/api/services/${service._id}/check`);

describe('POST /api/services/:id/check', () => {
  it('records an UP check when the status matches', async () => {
    axios.request.mockResolvedValue({ status: 200 });
    const res = await runCheck();
    expect(res.status).toBe(201);
    expect(res.body.data.check).toMatchObject({
      status: 'UP',
      statusCode: 200,
      error: null,
    });
    expect(res.body.data.check.responseTimeMs).toEqual(expect.any(Number));
    const saved = await Service.findById(service._id);
    expect(saved.currentStatus).toBe('UP');
    expect(saved.lastCheckedAt).toBeTruthy();
  });

  it('records DOWN when the status code is not the expected one', async () => {
    axios.request.mockResolvedValue({ status: 500 });
    const res = await runCheck();
    expect(res.body.data.check).toMatchObject({ status: 'DOWN', statusCode: 500 });
    expect(res.body.data.check.error).toMatch(/expected status 200 but got 500/i);
    expect((await Service.findById(service._id)).currentStatus).toBe('DOWN');
  });

  it('respects a custom expectedStatus', async () => {
    await Service.updateOne({ _id: service._id }, { expectedStatus: 204 });
    axios.request.mockResolvedValue({ status: 204 });
    const res = await runCheck();
    expect(res.body.data.check.status).toBe('UP');
  });

  it('records DOWN on timeout without crashing', async () => {
    axios.request.mockRejectedValue(
      Object.assign(new Error('timeout of 10000ms exceeded'), { code: 'ECONNABORTED' })
    );
    const res = await runCheck();
    expect(res.status).toBe(201);
    expect(res.body.data.check).toMatchObject({ status: 'DOWN', statusCode: null });
    expect(res.body.data.check.error).toMatch(/ECONNABORTED/);
  });

  it('records DOWN on a network error', async () => {
    axios.request.mockRejectedValue(
      Object.assign(new Error('getaddrinfo ENOTFOUND example.com'), { code: 'ENOTFOUND' })
    );
    const res = await runCheck();
    expect(res.body.data.check.status).toBe('DOWN');
    expect(res.body.data.check.error).toMatch(/ENOTFOUND/);
  });

  it('passes the url, method and timeout in milliseconds to axios', async () => {
    axios.request.mockResolvedValue({ status: 200 });
    await runCheck();
    expect(axios.request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://example.com',
        method: 'GET',
        timeout: 10000,
      })
    );
  });

  it('returns 404 for an unknown service', async () => {
    const res = await http.post('/api/services/64b7f0f0f0f0f0f0f0f0f0f0/check');
    expect(res.status).toBe(404);
  });
});

describe('GET /api/services/:id/checks', () => {
  it('returns recent checks newest first, honouring limit', async () => {
    const base = Date.now();
    await Check.create(
      [1, 2, 3].map((i) => ({
        service: service._id,
        status: 'UP',
        checkedAt: new Date(base - i * 1000),
      }))
    );
    const res = await http.get(`/api/services/${service._id}/checks?limit=2`);
    expect(res.body.data).toHaveLength(2);
    expect(
      new Date(res.body.data[0].checkedAt) > new Date(res.body.data[1].checkedAt)
    ).toBe(true);
  });

  it('rejects an invalid limit', async () => {
    const res = await http.get(`/api/services/${service._id}/checks?limit=0`);
    expect(res.status).toBe(400);
  });
});

describe('GET /api/services/:id/uptime', () => {
  it('returns null uptime when there are no checks', async () => {
    const res = await http.get(`/api/services/${service._id}/uptime`);
    expect(res.body.data).toMatchObject({ totalChecks: 0, uptimePercent: null });
  });

  it('computes uptime percent and average response time inside the window', async () => {
    const now = Date.now();
    await Check.create([
      {
        service: service._id,
        status: 'UP',
        responseTimeMs: 100,
        checkedAt: new Date(now - 1000),
      },
      {
        service: service._id,
        status: 'UP',
        responseTimeMs: 200,
        checkedAt: new Date(now - 2000),
      },
      { service: service._id, status: 'DOWN', checkedAt: new Date(now - 3000) },
      // outside the 24h window, must be ignored
      {
        service: service._id,
        status: 'DOWN',
        checkedAt: new Date(now - 48 * 3600 * 1000),
      },
    ]);
    const res = await http.get(`/api/services/${service._id}/uptime?hours=24`);
    expect(res.body.data).toMatchObject({
      totalChecks: 3,
      upChecks: 2,
      uptimePercent: 66.67,
      avgResponseTimeMs: 150,
    });
  });

  it('rejects invalid hours', async () => {
    const res = await http.get(`/api/services/${service._id}/uptime?hours=abc`);
    expect(res.status).toBe(400);
  });
});
