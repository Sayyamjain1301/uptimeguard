const mongoose = require('mongoose');
const Service = require('../src/models/Service');
const { syncIndexes } = require('../src/config/db');
const { createUser, serviceFactory } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

beforeAll(startTestDb);
afterEach(clearTestDb);
afterAll(stopTestDb);

describe('syncIndexes', () => {
  it('drops the old unique index on url so users can share a URL after upgrading', async () => {
    // Simulate a database created by the first version of the app.
    await Service.collection.createIndex({ url: 1 }, { unique: true, name: 'url_1' });
    const a = await createUser();
    const b = await createUser();
    await serviceFactory(a.user._id)({ name: 'First', url: 'https://same.com' });
    await expect(
      serviceFactory(b.user._id)({ name: 'Second', url: 'https://same.com' })
    ).rejects.toMatchObject({ code: 11000 });

    await syncIndexes();

    await expect(
      serviceFactory(b.user._id)({ name: 'Second', url: 'https://same.com' })
    ).resolves.toBeDefined();
    const names = (await Service.collection.indexes()).map((index) => index.name);
    expect(names).not.toContain('url_1');
    expect(names).toContain('owner_1_url_1');
  });

  it('keeps the one-open-incident rule index', async () => {
    await syncIndexes();
    const indexes = await mongoose.model('Incident').collection.indexes();
    expect(indexes.map((i) => i.name)).toContain('one_open_incident_per_service');
  });
});
