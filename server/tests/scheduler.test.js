const axios = require('axios');
const Service = require('../src/models/Service');
const Check = require('../src/models/Check');
const { runDueChecks, isDue } = require('../src/jobs/scheduler');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

jest.mock('axios');

beforeAll(startTestDb);
afterEach(async () => {
  jest.resetAllMocks();
  await clearTestDb();
});
afterAll(stopTestDb);

const minutesAgo = (m) => new Date(Date.now() - m * 60 * 1000);

describe('isDue', () => {
  it('is due when never checked', () => {
    expect(isDue({ lastCheckedAt: null, intervalMinutes: 5 }, Date.now())).toBe(true);
  });

  it('is not due before the interval has passed', () => {
    expect(isDue({ lastCheckedAt: minutesAgo(2), intervalMinutes: 5 }, Date.now())).toBe(
      false
    );
  });

  it('is due when the interval has passed', () => {
    expect(isDue({ lastCheckedAt: minutesAgo(5), intervalMinutes: 5 }, Date.now())).toBe(
      true
    );
  });

  it('is due a few seconds early so 1-minute services are not skipped', () => {
    const lastCheckedAt = new Date(Date.now() - 55 * 1000);
    expect(isDue({ lastCheckedAt, intervalMinutes: 1 }, Date.now())).toBe(true);
  });
});

describe('runDueChecks', () => {
  it('checks only active services that are due', async () => {
    axios.get.mockResolvedValue({ status: 200 });
    await Service.create([
      { name: 'Due', url: 'https://due.com', lastCheckedAt: minutesAgo(10) },
      { name: 'Fresh', url: 'https://fresh.com', lastCheckedAt: minutesAgo(1) },
      { name: 'Paused', url: 'https://paused.com', isActive: false },
      { name: 'Never', url: 'https://never.com' },
    ]);
    const count = await runDueChecks();
    expect(count).toBe(2);
    expect(await Check.countDocuments()).toBe(2);
  });

  it('keeps going when one check blows up', async () => {
    axios.get.mockResolvedValue({ status: 200 });
    await Service.create([
      { name: 'One', url: 'https://one.com' },
      { name: 'Two', url: 'https://two.com' },
    ]);
    const spy = jest
      .spyOn(Check, 'create')
      .mockRejectedValueOnce(new Error('db write failed'));
    await runDueChecks();
    spy.mockRestore();
    expect(await Check.countDocuments()).toBe(1);
  });

  it('skips a run while another run is in progress', async () => {
    let release;
    axios.get.mockImplementation(
      () => new Promise((resolve) => (release = () => resolve({ status: 200 })))
    );
    await Service.create({ name: 'Slow', url: 'https://slow.com' });
    const first = runDueChecks();
    await new Promise((r) => setTimeout(r, 200));
    expect(await runDueChecks()).toBe(0);
    release();
    expect(await first).toBe(1);
  });
});
