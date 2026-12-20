const axios = require('axios');
const Check = require('../src/models/Check');
const { runDueChecks, isDue } = require('../src/jobs/scheduler');
const { createUser, serviceFactory } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

jest.mock('axios');

let createService;

beforeAll(startTestDb);
beforeEach(async () => {
  const { user } = await createUser();
  createService = serviceFactory(user._id);
});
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

  it('BUG: never becomes due if intervalMinutes is missing (NaN comparison)', () => {
    // intervalMinutes * 60000 is NaN when intervalMinutes is undefined, so
    // `elapsed >= NaN - SLACK_MS` is always false — the service is silently
    // skipped forever instead of being treated as due (or erroring loudly).
    const service = { lastCheckedAt: minutesAgo(1000), intervalMinutes: undefined };
    expect(isDue(service, Date.now())).toBe(false);
  });

  describe('heartbeat services', () => {
    const now = Date.now();
    const heartbeat = (extra) => ({
      type: 'heartbeat',
      intervalMinutes: 5,
      lastHeartbeatAt: null,
      createdAt: new Date(now - 100 * 60 * 1000),
      lastCheckedAt: null,
      ...extra,
    });

    it('is not due while the heartbeat is still within its interval + grace', () => {
      const svc = heartbeat({ lastHeartbeatAt: new Date(now - 1 * 60 * 1000) });
      expect(isDue(svc, now)).toBe(false);
    });

    it('is due the first time it becomes overdue', () => {
      const svc = heartbeat({ lastHeartbeatAt: new Date(now - 10 * 60 * 1000) });
      expect(isDue(svc, now)).toBe(true);
    });

    it('is not re-checked again within 55 seconds of the last check, even while overdue', () => {
      const svc = heartbeat({
        lastHeartbeatAt: new Date(now - 10 * 60 * 1000),
        lastCheckedAt: new Date(now - 30 * 1000),
      });
      expect(isDue(svc, now)).toBe(false);
    });

    it('is due again about once a minute while it stays overdue', () => {
      const svc = heartbeat({
        lastHeartbeatAt: new Date(now - 10 * 60 * 1000),
        lastCheckedAt: new Date(now - 56 * 1000),
      });
      expect(isDue(svc, now)).toBe(true);
    });
  });
});

describe('runDueChecks', () => {
  it('checks only active services that are due', async () => {
    axios.request.mockResolvedValue({ status: 200 });
    await createService([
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
    axios.request.mockResolvedValue({ status: 200 });
    await createService([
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
    axios.request.mockImplementation(
      () => new Promise((resolve) => (release = () => resolve({ status: 200 })))
    );
    await createService({ name: 'Slow', url: 'https://slow.com' });
    const first = runDueChecks();
    await new Promise((r) => setTimeout(r, 200));
    expect(await runDueChecks()).toBe(0);
    release();
    expect(await first).toBe(1);
  });

  it('BUG: a check that never settles locks the scheduler forever, not just for one tick', async () => {
    // isRunning has no timeout of its own — it depends entirely on every check
    // eventually resolving or rejecting. If one never does (e.g. axios given an
    // invalid/NaN timeout so its own timer never fires), isRunning stays true
    // permanently and every future tick is skipped, not just the current one.
    axios.request.mockImplementation(() => new Promise(() => {}));
    await createService({ name: 'Hung', url: 'https://hung.com' });
    runDueChecks();
    await new Promise((r) => setTimeout(r, 50));
    const farFuture = Date.now() + 10 * 60 * 1000;
    expect(await runDueChecks(farFuture)).toBe(0);
  });
});
