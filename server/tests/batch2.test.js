const crypto = require('crypto');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const nodemailer = require('nodemailer');
const app = require('../src/app');
const Service = require('../src/models/Service');
const Incident = require('../src/models/Incident');
const Check = require('../src/models/Check');
const User = require('../src/models/User');
const ApiKey = require('../src/models/ApiKey');
const Subscriber = require('../src/models/Subscriber');
const AuditLog = require('../src/models/AuditLog');
const MaintenanceWindow = require('../src/models/MaintenanceWindow');
const checkService = require('../src/services/checkService');
const auditService = require('../src/services/auditService');
const notificationService = require('../src/services/notificationService');
const { runIncidentJobs } = require('../src/jobs/incidentJobs');
const { createUser, client, serviceFactory } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

jest.mock('axios');
jest.mock('nodemailer');

let user;
let token;
let http;
let createService;
let sendMail;

const MIN = 60 * 1000;
const minutesAgo = (m) => new Date(Date.now() - m * MIN);

beforeAll(startTestDb);
beforeEach(async () => {
  ({ user, token } = await createUser());
  http = client(token);
  createService = serviceFactory(user._id);
  axios.post.mockResolvedValue({ status: 200 });
  sendMail = jest.fn().mockResolvedValue({});
  nodemailer.createTransport.mockReturnValue({ sendMail });
});
afterEach(async () => {
  jest.resetAllMocks();
  delete process.env.SMTP_HOST;
  await clearTestDb();
});
afterAll(stopTestDb);

const posted = (n = 0) => JSON.parse(axios.post.mock.calls[n][1]);

describe('acknowledge incidents', () => {
  let service;
  let incident;
  beforeEach(async () => {
    service = await createService({ name: 'Pay API', url: 'https://pay.com' });
    incident = await Incident.create({ service: service._id, startedAt: minutesAgo(10) });
  });
  const ack = (id = incident._id, c = http) => c.post(`/api/incidents/${id}/acknowledge`);

  it('records who acknowledged and when, and shows the name', async () => {
    const res = await ack();
    expect(res.status).toBe(200);
    expect(res.body.data.acknowledgedAt).toBeTruthy();
    expect(res.body.data.acknowledgedBy.name).toBe('Test User');
    const list = await http.get('/api/incidents');
    expect(list.body.data[0].acknowledgedBy.name).toBe('Test User');
  });

  it('cannot be acknowledged twice or after it resolved', async () => {
    await ack();
    expect((await ack()).status).toBe(409);
    const resolved = await Incident.create({
      service: service._id,
      status: 'RESOLVED',
      resolvedAt: new Date(),
    });
    expect((await ack(resolved._id)).status).toBe(409);
  });

  it('is private to the owner and validates the id', async () => {
    const other = client((await createUser()).token);
    expect((await ack(incident._id, other)).status).toBe(404);
    expect((await ack('abc')).status).toBe(400);
  });

  it('adds MTTA (mean time to acknowledge) to the report', async () => {
    await Incident.updateOne(
      { _id: incident._id },
      { acknowledgedAt: new Date(incident.startedAt.getTime() + 120000) }
    );
    const report = (await http.get('/api/reports?days=30')).body.data;
    expect(report.services[0].mttaSeconds).toBe(120);
    expect(report.totals.mttaSeconds).toBe(120);
  });

  it('MTTA is null when nobody acknowledged', async () => {
    expect(
      (await http.get('/api/reports?days=30')).body.data.services[0].mttaSeconds
    ).toBeNull();
  });
});

describe('escalation and reminders', () => {
  const make = (extra = {}) =>
    createService({
      name: 'Pay API',
      url: 'https://pay.com',
      alertWebhookUrl: 'https://hooks.example.com/primary',
      escalationMinutes: 15,
      escalationWebhookUrl: 'https://hooks.example.com/boss',
      ...extra,
    });
  const open = (service, ago) =>
    Incident.create({ service: service._id, startedAt: minutesAgo(ago), reason: 'boom' });

  it('escalates once to the escalation contacts when nobody reacts in time', async () => {
    const incident = await open(await make(), 20);
    expect(await runIncidentJobs()).toEqual({ escalated: 1, reminded: 0 });
    expect(axios.post.mock.calls[0][0]).toBe('https://hooks.example.com/boss');
    expect(posted()).toMatchObject({ event: 'incident.escalated' });
    expect(posted().text).toMatch(/nobody acknowledged/);
    expect((await Incident.findById(incident._id)).escalatedAt).toBeTruthy();
    expect(await runIncidentJobs()).toEqual({ escalated: 0, reminded: 0 });
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('does not escalate too early, when acknowledged, or when switched off', async () => {
    await open(await make(), 5);
    const acked = await open(await make({ name: 'Other', url: 'https://o.com' }), 30);
    await Incident.updateOne({ _id: acked._id }, { acknowledgedAt: new Date() });
    await open(
      await make({ name: 'Off', url: 'https://off.com', escalationMinutes: 0 }),
      60
    );
    expect(await runIncidentJobs()).toEqual({ escalated: 0, reminded: 0 });
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('sends reminders to the normal contacts at the chosen interval until acknowledged', async () => {
    const service = await make({ escalationMinutes: 0, reminderMinutes: 30 });
    const incident = await open(service, 35);
    expect(await runIncidentJobs()).toEqual({ escalated: 0, reminded: 1 });
    expect(axios.post.mock.calls[0][0]).toBe('https://hooks.example.com/primary');
    expect(posted().text).toMatch(/Reminder: Pay API is still DOWN/);
    expect(await runIncidentJobs()).toEqual({ escalated: 0, reminded: 0 });
    const later = Date.now() + 31 * MIN;
    expect(await runIncidentJobs(later)).toEqual({ escalated: 0, reminded: 1 });
    await Incident.updateOne({ _id: incident._id }, { acknowledgedAt: new Date() });
    expect(await runIncidentJobs(later + 40 * MIN)).toEqual({
      escalated: 0,
      reminded: 0,
    });
  });

  it('ignores resolved incidents and paused services, and survives a failing webhook', async () => {
    const resolved = await make();
    await Incident.create({
      service: resolved._id,
      status: 'RESOLVED',
      startedAt: minutesAgo(60),
    });
    const paused = await make({ name: 'Paused', url: 'https://p.com', isActive: false });
    await open(paused, 60);
    axios.post.mockRejectedValue(new Error('hook down'));
    await open(await make({ name: 'Broken hook', url: 'https://b.com' }), 60);
    const result = await runIncidentJobs();
    expect(result.escalated).toBe(1);
  });

  it('validates the new service fields', async () => {
    const base = { name: 'Svc', url: 'https://s.com' };
    const post = (extra) => http.post('/api/services').send({ ...base, ...extra });
    const noContact = await post({ escalationMinutes: 10 });
    expect(noContact.body.errors[0].field).toBe('escalationMinutes');
    expect(
      (await post({ escalationMinutes: 10, escalationEmail: 'boss@example.com' })).status
    ).toBe(201);
    expect((await post({ url: 'https://s2.com', escalationMinutes: 500 })).status).toBe(
      400
    );
    expect((await post({ url: 'https://s3.com', reminderMinutes: 3 })).status).toBe(400);
    expect((await post({ url: 'https://s4.com', reminderMinutes: 60 })).status).toBe(201);
    expect((await post({ url: 'https://s5.com', alertWebhookType: 'sms' })).status).toBe(
      400
    );
    expect(
      (await post({ url: 'https://s6.com', escalationWebhookUrl: 'http://localhost/x' }))
        .status
    ).toBe(400);
  });
});

describe('webhook formats and signing', () => {
  const incident = { _id: 'i1', status: 'OPEN', startedAt: new Date(), reason: 'boom' };
  const service = { _id: 's1', name: 'Pay API', url: 'https://pay.com' };

  it('shapes the payload for Slack, Discord, Teams and generic receivers', () => {
    const slack = notificationService.shapePayload('slack', service, 'opened', incident);
    expect(slack.text).toMatch(/DOWN/);
    expect(slack.attachments[0].color).toBe('#dc2626');
    const discord = notificationService.shapePayload('discord', service, 'resolved', {
      ...incident,
      durationSeconds: 90,
    });
    expect(discord.content).toMatch(/back UP after 1m 30s/);
    expect(discord.embeds[0]).toMatchObject({ title: 'Pay API', color: 0x16a34a });
    const teams = notificationService.shapePayload('teams', service, 'opened', incident);
    expect(teams).toMatchObject({ '@type': 'MessageCard', themeColor: 'dc2626' });
    const generic = notificationService.shapePayload(
      'generic',
      service,
      'opened',
      incident
    );
    expect(generic).toMatchObject({
      event: 'incident.opened',
      service: { name: 'Pay API' },
    });
  });

  const checkDown = async (extra) => {
    const svc = await createService({
      name: 'Pay API',
      url: 'https://pay.com',
      alertWebhookUrl: 'https://hooks.example.com/x',
      ...extra,
    });
    axios.request.mockResolvedValue({ status: 500, data: '' });
    return checkService.performCheck(await Service.findById(svc._id));
  };

  it('sends the chosen format when an incident opens', async () => {
    await checkDown({ alertWebhookType: 'discord' });
    expect(posted()).toHaveProperty('content');
    expect(posted()).toHaveProperty('embeds');
  });

  it('signs the exact body with HMAC-SHA256 when a secret is set', async () => {
    await checkDown({ webhookSecret: 's3cret', webhookSecretSet: true });
    const [, body, options] = axios.post.mock.calls[0];
    const expected = crypto.createHmac('sha256', 's3cret').update(body).digest('hex');
    expect(options.headers['X-UptimeGuard-Signature']).toBe(`sha256=${expected}`);
    expect(options.headers['X-UptimeGuard-Event']).toBe('incident.opened');
    expect(options.headers['Content-Type']).toBe('application/json');
  });

  it('adds no signature header without a secret', async () => {
    await checkDown({});
    expect(
      axios.post.mock.calls[0][2].headers['X-UptimeGuard-Signature']
    ).toBeUndefined();
  });

  it('never returns the secret, only whether one is set, and lets you clear it', async () => {
    const created = await http
      .post('/api/services')
      .send({ name: 'Pay', url: 'https://pay.com', webhookSecret: 'abc' });
    expect(created.body.data.webhookSecretSet).toBe(true);
    expect(JSON.stringify(created.body)).not.toContain('abc');
    const fetched = await http.get(`/api/services/${created.body.data._id}`);
    expect(fetched.body.data.webhookSecretSet).toBe(true);
    expect(fetched.body.data.webhookSecret).toBeUndefined();
    const cleared = await http
      .put(`/api/services/${created.body.data._id}`)
      .send({ webhookSecret: '' });
    expect(cleared.body.data.webhookSecretSet).toBe(false);
  });
});

describe('send test alert', () => {
  let service;
  beforeEach(async () => {
    service = await createService({
      name: 'Pay API',
      url: 'https://pay.com',
      alertWebhookUrl: 'https://hooks.example.com/x',
      alertEmail: 'oncall@example.com',
    });
  });
  const test = (id = service._id, c = http) => c.post(`/api/services/${id}/test-alert`);

  it('sends the webhook and explains why email was skipped', async () => {
    const res = await test();
    expect(res.status).toBe(200);
    const byChannel = Object.fromEntries(res.body.data.map((r) => [r.channel, r]));
    expect(byChannel.webhook).toMatchObject({ ok: true, message: 'Sent' });
    expect(byChannel.email).toMatchObject({ ok: false, skipped: true });
    expect(byChannel.email.message).toMatch(/SMTP_HOST/);
    expect(posted()).toMatchObject({ event: 'incident.test' });
    expect(posted().text).toMatch(/Test alert/);
  });

  it('sends the email when SMTP is configured', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    const res = await test();
    expect(res.body.data.find((r) => r.channel === 'email').ok).toBe(true);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'oncall@example.com' })
    );
  });

  it('reports a failing channel instead of crashing', async () => {
    axios.post.mockRejectedValue(new Error('connection refused'));
    const res = await test();
    expect(res.status).toBe(200);
    expect(res.body.data.find((r) => r.channel === 'webhook')).toMatchObject({
      ok: false,
      message: 'connection refused',
    });
  });

  it('says what is missing when nothing is configured', async () => {
    const bare = await createService({ name: 'Bare', url: 'https://bare.com' });
    const res = await test(bare._id);
    expect(res.body.data.every((r) => r.skipped)).toBe(true);
  });

  it('only works on your own services', async () => {
    const other = client((await createUser()).token);
    expect((await test(service._id, other)).status).toBe(404);
  });
});

describe('SLA targets and error budget', () => {
  const report = async (target, up, down) => {
    const svc = await createService({
      name: `Sla ${target}`,
      url: `https://s${target}${up}${down}.com`,
      slaTargetPercent: target,
    });
    const checks = [];
    for (let i = 0; i < up; i += 1)
      checks.push({ service: svc._id, status: 'UP', checkedAt: minutesAgo(i + 1) });
    for (let i = 0; i < down; i += 1)
      checks.push({ service: svc._id, status: 'DOWN', checkedAt: minutesAgo(i + 100) });
    await Check.create(checks);
    return (await http.get('/api/reports?days=7')).body.data.services.find(
      (r) => r.name === `Sla ${target}`
    );
  };

  it('reports a met SLA with the budget that is left', async () => {
    const row = await report(90, 95, 5);
    expect(row).toMatchObject({
      slaTargetPercent: 90,
      slaMet: true,
      errorBudgetRemainingPercent: 50,
    });
  });

  it('reports a breached SLA with an empty budget', async () => {
    const row = await report(99, 2, 1);
    expect(row).toMatchObject({ slaMet: false, errorBudgetRemainingPercent: 0 });
  });

  it('handles a 100% target and services without a target or checks', async () => {
    expect((await report(100, 10, 0)).errorBudgetRemainingPercent).toBe(100);
    await createService({ name: 'No target', url: 'https://nt.com' });
    await createService({
      name: 'No checks',
      url: 'https://nc.com',
      slaTargetPercent: 99,
    });
    const rows = (await http.get('/api/reports?days=7')).body.data.services;
    expect(rows.find((r) => r.name === 'No target')).toMatchObject({
      slaTargetPercent: null,
      slaMet: null,
    });
    expect(rows.find((r) => r.name === 'No checks')).toMatchObject({
      slaTargetPercent: 99,
      slaMet: null,
      errorBudgetRemainingPercent: null,
    });
  });

  it('validates the target range', async () => {
    const body = { name: 'Svc', url: 'https://s.com' };
    expect(
      (await http.post('/api/services').send({ ...body, slaTargetPercent: 89 })).status
    ).toBe(400);
    expect(
      (await http.post('/api/services').send({ ...body, slaTargetPercent: 101 })).status
    ).toBe(400);
    expect(
      (await http.post('/api/services').send({ ...body, slaTargetPercent: 99.9 })).status
    ).toBe(201);
  });
});

describe('status page email subscribers', () => {
  const slug = () => user.statusSlug;
  const subscribe = (email) =>
    request(app).post(`/api/public/status/${slug()}/subscribe`).send({ email });
  const lastMail = () => sendMail.mock.calls[sendMail.mock.calls.length - 1][0];

  beforeEach(() => {
    process.env.SMTP_HOST = 'smtp.example.com';
  });

  it('sends a confirmation link, and only confirmed addresses get updates', async () => {
    expect((await subscribe('Fan@Example.com')).status).toBe(200);
    const pending = await Subscriber.findOne();
    expect(pending).toMatchObject({ email: 'fan@example.com', status: 'pending' });
    expect(lastMail().to).toBe('fan@example.com');
    expect(lastMail().text).toContain(`/subscribe/confirm/${pending.confirmToken}`);

    const svc = await createService({
      name: 'Pay API',
      url: 'https://pay.com',
      isPublic: true,
    });
    axios.request.mockResolvedValue({ status: 500, data: '' });
    await checkService.performCheck(await Service.findById(svc._id));
    expect(sendMail).toHaveBeenCalledTimes(1); // still pending: no incident email

    const confirmed = await request(app).post(
      `/api/public/subscribe/confirm/${pending.confirmToken}`
    );
    expect(confirmed.status).toBe(200);
    expect((await Subscriber.findOne()).status).toBe('confirmed');

    axios.request.mockResolvedValue({ status: 200, data: '' });
    await checkService.performCheck(await Service.findById(svc._id));
    const mail = lastMail();
    expect(mail.to).toBe('fan@example.com');
    expect(mail.subject).toMatch(/back UP/);
    expect(mail.text).toContain(`/unsubscribe/${pending.unsubscribeToken}`);
  });

  it('does not email subscribers about private services', async () => {
    await Subscriber.create({
      owner: user._id,
      email: 'fan@example.com',
      status: 'confirmed',
    });
    const svc = await createService({ name: 'Private', url: 'https://private.com' });
    axios.request.mockResolvedValue({ status: 500, data: '' });
    await checkService.performCheck(await Service.findById(svc._id));
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('emails confirmed subscribers when a public update is posted', async () => {
    await Subscriber.create({
      owner: user._id,
      email: 'fan@example.com',
      status: 'confirmed',
    });
    await Subscriber.create({
      owner: user._id,
      email: 'new@example.com',
      status: 'pending',
    });
    const svc = await createService({
      name: 'Pay API',
      url: 'https://pay.com',
      isPublic: true,
    });
    const incident = await Incident.create({ service: svc._id });
    const res = await http
      .post(`/api/incidents/${incident._id}/updates`)
      .send({ status: 'identified', message: 'Found it' });
    expect(res.status).toBe(201);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(lastMail()).toMatchObject({
      to: 'fan@example.com',
      subject: 'Pay API: identified',
    });
    expect(lastMail().text).toContain('Found it');
  });

  it('answers the same for known confirmed addresses (no enumeration) and sends nothing', async () => {
    await Subscriber.create({
      owner: user._id,
      email: 'fan@example.com',
      status: 'confirmed',
    });
    const res = await subscribe('fan@example.com');
    expect(res.status).toBe(200);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('re-sends the confirmation to a pending address without duplicating it', async () => {
    await subscribe('fan@example.com');
    await subscribe('fan@example.com');
    expect(await Subscriber.countDocuments()).toBe(1);
    expect(sendMail).toHaveBeenCalledTimes(2);
  });

  it('is unavailable without SMTP, and validates input', async () => {
    expect((await subscribe('bad')).status).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/public/status/aaaaaaaaaa/subscribe')
          .send({ email: 'a@b.co' })
      ).status
    ).toBe(404);
    delete process.env.SMTP_HOST;
    expect((await subscribe('fan@example.com')).status).toBe(503);
    const page = (await request(app).get(`/api/public/status/${slug()}`)).body.data;
    expect(page.subscriptionsEnabled).toBe(false);
    process.env.SMTP_HOST = 'smtp.example.com';
    expect(
      (await request(app).get(`/api/public/status/${slug()}`)).body.data
        .subscriptionsEnabled
    ).toBe(true);
  });

  it('rejects bad tokens and lets people unsubscribe', async () => {
    const sub = await Subscriber.create({ owner: user._id, email: 'fan@example.com' });
    expect(
      (await request(app).post(`/api/public/subscribe/confirm/${'a'.repeat(40)}`)).status
    ).toBe(404);
    expect((await request(app).post('/api/public/subscribe/confirm/short')).status).toBe(
      400
    );
    expect(
      (await request(app).post(`/api/public/unsubscribe/${sub.unsubscribeToken}`)).status
    ).toBe(200);
    expect(await Subscriber.countDocuments()).toBe(0);
    expect(
      (await request(app).post(`/api/public/unsubscribe/${sub.unsubscribeToken}`)).status
    ).toBe(404);
  });

  it('lets the owner list and remove subscribers, and nobody else', async () => {
    const sub = await Subscriber.create({
      owner: user._id,
      email: 'fan@example.com',
      status: 'confirmed',
    });
    const list = await http.get('/api/subscribers');
    expect(list.body.data).toEqual([
      expect.objectContaining({ email: 'fan@example.com', status: 'confirmed' }),
    ]);
    expect(JSON.stringify(list.body)).not.toContain(sub.unsubscribeToken);
    const other = client((await createUser()).token);
    expect((await other.get('/api/subscribers')).body.data).toEqual([]);
    expect((await other.delete(`/api/subscribers/${sub._id}`)).status).toBe(404);
    expect((await http.delete(`/api/subscribers/${sub._id}`)).status).toBe(200);
  });
});

describe('account settings', () => {
  it('updates the name and the public page title and description', async () => {
    const res = await http.put('/api/auth/me').send({
      name: 'New Name',
      statusTitle: 'Acme Status',
      statusDescription: 'We keep things running.',
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: 'New Name', statusTitle: 'Acme Status' });
    const page = (await request(app).get(`/api/public/status/${user.statusSlug}`)).body
      .data;
    expect(page).toMatchObject({
      name: 'Acme Status',
      description: 'We keep things running.',
    });
    await http.put('/api/auth/me').send({ statusTitle: '' });
    expect(
      (await request(app).get(`/api/public/status/${user.statusSlug}`)).body.data.name
    ).toBe('New Name');
  });

  it('validates profile fields', async () => {
    expect((await http.put('/api/auth/me').send({ name: 'x' })).status).toBe(400);
    expect(
      (await http.put('/api/auth/me').send({ statusTitle: 'x'.repeat(81) })).status
    ).toBe(400);
    expect(
      (await http.put('/api/auth/me').send({ statusDescription: 'x'.repeat(301) })).status
    ).toBe(400);
  });

  describe('password change', () => {
    let account;
    let oldToken;
    beforeEach(async () => {
      const reg = await request(app)
        .post('/api/auth/register')
        .send({ name: 'Pat Doe', email: 'pat@example.com', password: 'oldpassword1' });
      account = reg.body.data;
      oldToken = jwt.sign(
        { sub: account.user.id, iat: Math.floor(Date.now() / 1000) - 120 },
        process.env.JWT_SECRET
      );
    });
    const change = (body, c = client(account.token)) =>
      c.put('/api/auth/password').send(body);

    it('needs the current password and a long enough new one', async () => {
      expect(
        (await change({ currentPassword: 'wrong-one', newPassword: 'newpassword1' }))
          .status
      ).toBe(400);
      expect(
        (await change({ currentPassword: 'oldpassword1', newPassword: 'short' })).status
      ).toBe(400);
      expect((await change({ newPassword: 'newpassword1' })).status).toBe(400);
    });

    it('logs out older tokens, returns a fresh one, and the new password works', async () => {
      expect((await client(oldToken).get('/api/auth/me')).status).toBe(200);
      const res = await change({
        currentPassword: 'oldpassword1',
        newPassword: 'newpassword1',
      });
      expect(res.status).toBe(200);
      expect((await client(oldToken).get('/api/auth/me')).status).toBe(401);
      expect((await client(res.body.data.token).get('/api/auth/me')).status).toBe(200);
      const login = (password) =>
        request(app).post('/api/auth/login').send({ email: 'pat@example.com', password });
      expect((await login('oldpassword1')).status).toBe(401);
      expect((await login('newpassword1')).status).toBe(200);
    });

    it('cannot be done with an API key', async () => {
      const key = (
        await client(account.token).post('/api/api-keys').send({ name: 'CI pipeline' })
      ).body.data.key;
      const res = await request(app)
        .put('/api/auth/password')
        .set('X-API-Key', key)
        .send({ currentPassword: 'oldpassword1', newPassword: 'newpassword1' });
      expect(res.status).toBe(401);
      expect(
        (
          await request(app)
            .put('/api/auth/me')
            .set('X-API-Key', key)
            .send({ name: 'Hacker' })
        ).status
      ).toBe(401);
      expect(
        (
          await request(app)
            .delete('/api/auth/me')
            .set('X-API-Key', key)
            .send({ password: 'oldpassword1' })
        ).status
      ).toBe(401);
    });

    it('deletes the account and everything in it, after checking the password', async () => {
      const mine = client(account.token);
      const svc = (
        await mine.post('/api/services').send({ name: 'Mine', url: 'https://mine.com' })
      ).body.data;
      await Check.create({ service: svc._id, status: 'UP' });
      await Incident.create({ service: svc._id });
      await mine.post('/api/api-keys').send({ name: 'CI pipeline' });
      await Subscriber.create({ owner: account.user.id, email: 'fan@example.com' });
      await MaintenanceWindow.create({
        owner: account.user.id,
        title: 'Work',
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 3600000),
      });

      expect(
        (await mine.delete('/api/auth/me').send({ password: 'wrong-one' })).status
      ).toBe(400);
      expect(await User.countDocuments({ email: 'pat@example.com' })).toBe(1);

      expect(
        (await mine.delete('/api/auth/me').send({ password: 'oldpassword1' })).status
      ).toBe(200);
      expect(await User.countDocuments({ email: 'pat@example.com' })).toBe(0);
      for (const model of [
        Service,
        Check,
        Incident,
        ApiKey,
        Subscriber,
        MaintenanceWindow,
        AuditLog,
      ]) {
        expect(
          await model.countDocuments({
            ...(model === Check || model === Incident ? {} : { owner: account.user.id }),
          })
        ).toBe(model === Check || model === Incident ? 0 : 0);
      }
      expect((await mine.get('/api/auth/me')).status).toBe(401);
      expect(await Service.countDocuments({ owner: user._id })).toBe(0);
    });
  });

  it('a token of a deleted account is rejected everywhere', async () => {
    await User.deleteOne({ _id: user._id });
    expect((await http.get('/api/services')).status).toBe(401);
  });
});

describe('audit log', () => {
  it('records sign-ins and changes, newest first, with page info', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Pat Doe', email: 'pat@example.com', password: 'password123' });
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'pat@example.com', password: 'password123' });
    const mine = client(login.body.data.token);
    const svc = (
      await mine.post('/api/services').send({ name: 'Mine', url: 'https://mine.com' })
    ).body.data;
    await mine.put(`/api/services/${svc._id}`).send({ name: 'Renamed' });
    await mine.delete(`/api/services/${svc._id}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const res = await mine.get('/api/audit?limit=10');
    expect(res.body.data.map((e) => e.action)).toEqual(
      expect.arrayContaining([
        'auth.login',
        'service.created',
        'service.updated',
        'service.deleted',
      ])
    );
    expect(
      res.body.data[0].createdAt >= res.body.data[res.body.data.length - 1].createdAt
    ).toBe(true);
    expect(res.body.meta.total).toBe(res.body.data.length);
    expect(res.body.data.find((e) => e.action === 'service.updated').target).toBe(
      'Renamed'
    );
  });

  it('only shows your own entries and is paginated', async () => {
    for (let i = 0; i < 3; i += 1)
      await auditService.record(user._id, 'test.action', `n${i}`);
    const other = (await createUser()).user;
    await auditService.record(other._id, 'other.action');
    const page = await http.get('/api/audit?limit=2&page=2');
    expect(page.body.meta).toEqual({ page: 2, limit: 2, total: 3, pages: 2 });
    expect(page.body.data).toHaveLength(1);
    expect(JSON.stringify(page.body)).not.toContain('other.action');
    expect((await http.get('/api/audit?limit=0')).status).toBe(400);
  });

  it('never throws when writing fails', async () => {
    const spy = jest
      .spyOn(AuditLog, 'create')
      .mockRejectedValueOnce(new Error('db down'));
    await expect(auditService.record(user._id, 'x')).resolves.toBeUndefined();
    spy.mockRestore();
  });

  it('records api key, maintenance and subscriber actions too', async () => {
    const key = (await http.post('/api/api-keys').send({ name: 'CI pipeline' })).body
      .data;
    await http.delete(`/api/api-keys/${key.id}`);
    const win = (
      await http.post('/api/maintenance').send({
        title: 'Work',
        startsAt: new Date(Date.now() + 3600000).toISOString(),
        endsAt: new Date(Date.now() + 7200000).toISOString(),
      })
    ).body.data;
    await http.delete(`/api/maintenance/${win._id}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const actions = (await http.get('/api/audit')).body.data.map((e) => e.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'apikey.created',
        'apikey.deleted',
        'maintenance.created',
        'maintenance.deleted',
      ])
    );
  });
});

describe('audit ip address', () => {
  it('stores the plain IPv4 address without the IPv6 prefix', async () => {
    await auditService.record(user._id, 'test.ip', 'x', '::ffff:10.1.2.3');
    await auditService.record(user._id, 'test.ip2', 'x', '203.0.113.9');
    await auditService.record(user._id, 'test.ip3', 'x');
    const ips = (await AuditLog.find({ owner: user._id }).sort({ action: 1 })).map(
      (e) => e.ip
    );
    expect(ips).toEqual(['10.1.2.3', '203.0.113.9', '']);
  });
});
