// Shared test helpers: create a logged-in user and call the API with their token.
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Service = require('../src/models/Service');
const { signToken } = require('../src/services/authService');

let counter = 0;

const createUser = async (overrides = {}) => {
  counter += 1;
  const user = await User.create({
    name: 'Test User',
    email: `user${counter}@test.com`,
    passwordHash: 'not-used-in-these-tests',
    ...overrides,
  });
  return { user, token: signToken(user._id) };
};

// http.get('/api/...') is request(app).get(...) with the Authorization header set.
const client = (token) => {
  const withAuth = (req) => (token ? req.set('Authorization', `Bearer ${token}`) : req);
  return {
    get: (url) => withAuth(request(app).get(url)),
    post: (url) => withAuth(request(app).post(url)),
    put: (url) => withAuth(request(app).put(url)),
    delete: (url) => withAuth(request(app).delete(url)),
  };
};

// Creates one service (or an array) owned by the given user.
const serviceFactory = (owner) => (data) =>
  Array.isArray(data)
    ? Service.create(data.map((item) => ({ owner, ...item })))
    : Service.create({ owner, ...data });

module.exports = { createUser, client, serviceFactory };
