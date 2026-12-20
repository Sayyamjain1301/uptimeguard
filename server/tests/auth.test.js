const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const User = require('../src/models/User');
const { createUser, client, serviceFactory } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

beforeAll(startTestDb);
afterEach(clearTestDb);
afterAll(stopTestDb);

const valid = {
  name: 'Sayyam Jain',
  email: 'Sayyam@Example.com',
  password: 'supersecret1',
};
const register = (body = valid) => request(app).post('/api/auth/register').send(body);

describe('POST /api/auth/register', () => {
  it('creates an account, returns a token and never returns the password hash', async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user).toMatchObject({
      name: 'Sayyam Jain',
      email: 'sayyam@example.com',
    });
    expect(res.body.data.user.statusSlug).toHaveLength(10);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|supersecret1/);
  });

  it('stores a hashed password, not the plain one', async () => {
    await register();
    const user = await User.findOne().select('+passwordHash');
    expect(user.passwordHash).not.toBe(valid.password);
    expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('rejects a duplicate email with 409 (case-insensitive)', async () => {
    await register();
    const res = await register({ ...valid, email: 'sayyam@example.com' });
    expect(res.status).toBe(409);
  });

  it.each([
    ['short name', { name: 'a' }, 'name'],
    ['bad email', { email: 'nope' }, 'email'],
    ['short password', { password: 'short' }, 'password'],
    ['missing password', { password: undefined }, 'password'],
  ])('rejects %s', async (_label, override, field) => {
    const res = await register({ ...valid, ...override });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e) => e.field)).toContain(field);
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(register);
  const login = (body) => request(app).post('/api/auth/login').send(body);

  it('logs in with the right password', async () => {
    const res = await login({ email: 'SAYYAM@example.com', password: valid.password });
    expect(res.status).toBe(200);
    expect(res.body.data.token).toEqual(expect.any(String));
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    const wrong = await login({ email: 'sayyam@example.com', password: 'wrongpassword' });
    const unknown = await login({
      email: 'nobody@example.com',
      password: 'wrongpassword',
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.message).toBe(unknown.body.message);
  });
});

describe('authentication middleware', () => {
  it('GET /api/auth/me returns the current user', async () => {
    const { user, token } = await createUser({ name: 'Me Myself' });
    const res = await client(token).get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(user.email);
  });

  it.each([
    ['no header', undefined],
    ['wrong scheme', 'Basic abc'],
    ['garbage token', 'Bearer not.a.token'],
  ])('rejects %s with 401', async (_label, header) => {
    const req = request(app).get('/api/services');
    const res = await (header ? req.set('Authorization', header) : req);
    expect(res.status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const { user } = await createUser();
    const expired = jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, {
      expiresIn: -10,
    });
    const res = await client(expired).get('/api/services');
    expect(res.status).toBe(401);
  });

  it('rejects a token signed with another secret', async () => {
    const { user } = await createUser();
    const forged = jwt.sign({ sub: String(user._id) }, 'other-secret');
    expect((await client(forged).get('/api/services')).status).toBe(401);
  });

  it('protects incidents and dashboard too', async () => {
    expect((await request(app).get('/api/incidents')).status).toBe(401);
    expect((await request(app).get('/api/dashboard/summary')).status).toBe(401);
  });
});

describe('data isolation between users', () => {
  it('never shows or changes another user’s data', async () => {
    const alice = await createUser();
    const bob = await createUser();
    const aliceService = await serviceFactory(alice.user._id)({
      name: 'Alice API',
      url: 'https://alice.com',
    });

    const bobHttp = client(bob.token);
    expect((await bobHttp.get('/api/services')).body.data).toHaveLength(0);
    expect((await bobHttp.get(`/api/services/${aliceService._id}`)).status).toBe(404);
    expect(
      (await bobHttp.put(`/api/services/${aliceService._id}`).send({ name: 'Hacked' }))
        .status
    ).toBe(404);
    expect((await bobHttp.delete(`/api/services/${aliceService._id}`)).status).toBe(404);
    expect((await bobHttp.post(`/api/services/${aliceService._id}/check`)).status).toBe(
      404
    );
    expect((await bobHttp.get('/api/dashboard/summary')).body.data.totalServices).toBe(0);
  });

  it('lets two users monitor the same URL', async () => {
    const a = await createUser();
    const b = await createUser();
    const body = { name: 'Shared', url: 'https://shared.example.com' };
    expect((await client(a.token).post('/api/services').send(body)).status).toBe(201);
    expect((await client(b.token).post('/api/services').send(body)).status).toBe(201);
    expect((await client(a.token).post('/api/services').send(body)).status).toBe(409);
  });
});
