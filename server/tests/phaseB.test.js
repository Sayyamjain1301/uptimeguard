const request = require('supertest');
const axios = require('axios');
const nodemailer = require('nodemailer');
const app = require('../src/app');
const Service = require('../src/models/Service');
const Check = require('../src/models/Check');
const Incident = require('../src/models/Incident');
const checkService = require('../src/services/checkService');
const { createUser, client, serviceFactory } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

jest.mock('axios');
jest.mock('nodemailer');

let user;
let token;
let http;
let createService;

beforeAll(startTestDb);
beforeEach(async () => {
  ({ user, token } = await createUser());
  http = client(token);
  createService = serviceFactory(user._id);
  axios.post.mockResolvedValue({ status: 200 });
});
afterEach(async () => {
  jest.resetAllMocks();
  delete process.env.SMTP_HOST;
  delete process.env.ALLOW_PRIVATE_URLS;
  await clearTestDb();
});
afterAll(stopTestDb);

const checkWith = async (service, status) => {
  axios.request.mockResolvedValue({ status });
  return checkService.performCheck(await Service.findById(service._id));
};

describe('failure threshold', () => {
  it('only marks DOWN after N failures in a row, then opens one incident', async () => {
    const service = await createService({
      name: 'Flaky',
      url: 'https://f.com',
      failureThreshold: 3,
    });
    await checkWith(service, 200);
    await checkWith(service, 500);
    await checkWith(service, 500);
    expect((await Service.findById(service._id)).currentStatus).toBe('UP');
    expect(await Incident.countDocuments()).toBe(0);

    await checkWith(service, 500);
    expect((await Service.findById(service._id)).currentStatus).toBe('DOWN');
    expect(await Incident.countDocuments({ status: 'OPEN' })).toBe(1);
    expect(await Check.countDocuments({ status: 'DOWN' })).toBe(3);
  });

  it('a success resets the failure counter', async () => {
    const service = await createService({
      name: 'Flaky',
      url: 'https://f.com',
      failureThreshold: 2,
    });
    await checkWith(service, 200);
    await checkWith(service, 500);
    await checkWith(service, 200);
    await checkWith(service, 500);
    expect((await Service.findById(service._id)).currentStatus).toBe('UP');
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('validates the threshold range', async () => {
    const body = { name: 'Svc', url: 'https://x.com' };
    expect(
      (await http.post('/api/services').send({ ...body, failureThreshold: 6 })).status
    ).toBe(400);
    expect(
      (await http.post('/api/services').send({ ...body, failureThreshold: 0 })).status
    ).toBe(400);
    const ok = await http.post('/api/services').send({ ...body, failureThreshold: 3 });
    expect(ok.body.data.failureThreshold).toBe(3);
  });
});

describe('alerts', () => {
  const makeAlerting = () =>
    createService({
      name: 'Pay',
      url: 'https://pay.com',
      alertWebhookUrl: 'https://hooks.example.com/abc',
      alertEmail: 'oncall@example.com',
    });

  it('sends a webhook when an incident opens and when it resolves', async () => {
    const service = await makeAlerting();
    await checkWith(service, 500);
    expect(axios.post).toHaveBeenCalledTimes(1);
    const [url, body] = axios.post.mock.calls[0];
    const payload = JSON.parse(body);
    expect(url).toBe('https://hooks.example.com/abc');
    expect(payload).toMatchObject({
      event: 'incident.opened',
      service: { name: 'Pay' },
      incident: { status: 'OPEN' },
    });
    expect(payload.text).toMatch(/Pay is DOWN/);

    await checkWith(service, 200);
    expect(axios.post).toHaveBeenCalledTimes(2);
    const resolved = JSON.parse(axios.post.mock.calls[1][1]);
    expect(resolved).toMatchObject({ event: 'incident.resolved' });
    expect(resolved.text).toMatch(/back UP/);
  });

  it('does not alert on repeated DOWN checks or normal UP checks', async () => {
    const service = await makeAlerting();
    await checkWith(service, 200);
    await checkWith(service, 500);
    await checkWith(service, 500);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('sends an email when SMTP is configured', async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    nodemailer.createTransport.mockReturnValue({ sendMail });
    process.env.SMTP_HOST = 'smtp.example.com';
    await checkWith(await makeAlerting(), 500);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'oncall@example.com',
        subject: expect.stringMatching(/DOWN/),
      })
    );
  });

  it('skips email when SMTP is not configured', async () => {
    await checkWith(await makeAlerting(), 500);
    expect(nodemailer.createTransport).not.toHaveBeenCalled();
  });

  it('a failing webhook never breaks the check or the incident', async () => {
    axios.post.mockRejectedValue(new Error('hook down'));
    const service = await makeAlerting();
    const { check } = await checkWith(service, 500);
    expect(check.status).toBe('DOWN');
    expect(await Incident.countDocuments({ status: 'OPEN' })).toBe(1);
  });

  it('refuses to call a private webhook address', async () => {
    const service = await createService({
      name: 'Pay',
      url: 'https://pay.com',
      alertWebhookUrl: 'http://169.254.169.254/latest',
    });
    await checkWith(service, 500);
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('validates webhook and email when saving a service', async () => {
    const body = { name: 'Svc', url: 'https://x.com' };
    const bad = await http
      .post('/api/services')
      .send({ ...body, alertEmail: 'nope', alertWebhookUrl: 'http://localhost/hook' });
    expect(bad.status).toBe(400);
    expect(bad.body.errors.map((e) => e.field)).toEqual(
      expect.arrayContaining(['alertEmail', 'alertWebhookUrl'])
    );
    const empty = await http
      .post('/api/services')
      .send({ ...body, alertEmail: '', alertWebhookUrl: '' });
    expect(empty.status).toBe(201);
  });
});

describe('SSL expiry', () => {
  const sslService = require('../src/services/sslService');

  afterEach(() => {
    process.env.SSL_CHECK_ENABLED = 'false';
  });

  it('stores the certificate expiry for https services and rechecks only when stale', async () => {
    process.env.SSL_CHECK_ENABLED = 'true';
    const expiry = new Date(Date.now() + 40 * 24 * 3600 * 1000);
    const spy = jest.spyOn(sslService, 'getCertExpiry').mockResolvedValue(expiry);
    const service = await createService({ name: 'Secure', url: 'https://secure.com' });

    await checkWith(service, 200);
    const saved = await Service.findById(service._id);
    expect(saved.sslExpiresAt.getTime()).toBe(expiry.getTime());

    await checkWith(service, 200);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('does not check certificates of plain http services', async () => {
    process.env.SSL_CHECK_ENABLED = 'true';
    process.env.ALLOW_PRIVATE_URLS = 'true';
    const spy = jest.spyOn(sslService, 'getCertExpiry');
    await checkWith(await createService({ name: 'Plain', url: 'http://plain.com' }), 200);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('GET /api/services/:id/uptime-history', () => {
  it('returns one entry per day with null for days without data', async () => {
    const service = await createService({ name: 'Hist', url: 'https://h.com' });
    const today = new Date();
    await Check.create([
      { service: service._id, status: 'UP', checkedAt: today },
      { service: service._id, status: 'UP', checkedAt: today },
      { service: service._id, status: 'DOWN', checkedAt: today },
    ]);
    const res = await http.get(`/api/services/${service._id}/uptime-history?days=7`);
    expect(res.body.data).toHaveLength(7);
    expect(res.body.data[0].uptimePercent).toBeNull();
    const last = res.body.data[6];
    expect(last).toMatchObject({
      date: today.toISOString().slice(0, 10),
      total: 3,
      up: 2,
    });
    expect(last.uptimePercent).toBe(66.67);
  });

  it('validates days and ownership', async () => {
    const service = await createService({ name: 'Hist', url: 'https://h.com' });
    expect(
      (await http.get(`/api/services/${service._id}/uptime-history?days=91`)).status
    ).toBe(400);
    const other = await createUser();
    const res = await client(other.token).get(
      `/api/services/${service._id}/uptime-history`
    );
    expect(res.status).toBe(404);
  });
});

describe('public status page', () => {
  it('shows only public services, without private details', async () => {
    const [shown] = await createService([
      { name: 'Public API', url: 'https://p.com', isPublic: true, currentStatus: 'UP' },
      {
        name: 'Secret admin',
        url: 'https://secret.internal.example.com',
        currentStatus: 'UP',
      },
    ]);
    await Incident.create({
      service: shown._id,
      reason: 'boom',
      notes: [{ text: 'private note about DB password' }],
    });
    const res = await request(app).get(`/api/public/status/${user.statusSlug}`);
    expect(res.status).toBe(200);
    expect(res.body.data.services.map((s) => s.name)).toEqual(['Public API']);
    expect(res.body.data.services[0].days).toHaveLength(90);
    expect(res.body.data.incidents).toHaveLength(1);
    expect(res.body.data.overallStatus).toBe('operational');
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/secret|private note|https:\/\/p\.com|@test\.com/i);
  });

  it('reports partial and major outages', async () => {
    await createService([
      { name: 'A1', url: 'https://a1.com', isPublic: true, currentStatus: 'UP' },
      { name: 'B1', url: 'https://b1.com', isPublic: true, currentStatus: 'DOWN' },
    ]);
    let res = await request(app).get(`/api/public/status/${user.statusSlug}`);
    expect(res.body.data.overallStatus).toBe('partial_outage');
    await Service.updateMany({}, { currentStatus: 'DOWN' });
    res = await request(app).get(`/api/public/status/${user.statusSlug}`);
    expect(res.body.data.overallStatus).toBe('major_outage');
  });

  it('handles empty pages, unknown and malformed slugs', async () => {
    const empty = await request(app).get(`/api/public/status/${user.statusSlug}`);
    expect(empty.body.data.overallStatus).toBe('no_services');
    expect((await request(app).get('/api/public/status/aaaaaaaaaa')).status).toBe(404);
    expect((await request(app).get('/api/public/status/bad!')).status).toBe(400);
  });
});

describe('API docs', () => {
  it('serves the OpenAPI spec and Swagger UI', async () => {
    const spec = await request(app).get('/api/openapi.json');
    expect(spec.body.openapi).toMatch(/^3\./);
    expect(Object.keys(spec.body.paths).length).toBeGreaterThan(10);
    const ui = await request(app).get('/api/docs/');
    expect(ui.status).toBe(200);
    expect(ui.headers['content-security-policy']).toBeUndefined();
  });
});
