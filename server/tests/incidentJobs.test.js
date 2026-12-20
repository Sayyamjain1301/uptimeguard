const mongoose = require('mongoose');
const Service = require('../src/models/Service');
const Incident = require('../src/models/Incident');
const { runIncidentJobs } = require('../src/jobs/incidentJobs');
const notificationService = require('../src/services/notificationService');
const { createUser, serviceFactory } = require('./helpers');
const { startTestDb, clearTestDb, stopTestDb } = require('./testDb');

jest.mock('../src/services/notificationService');

let createService;

beforeAll(startTestDb);
beforeEach(async () => {
  const { user } = await createUser();
  createService = serviceFactory(user._id);
  notificationService.notifyIncident = jest.fn().mockResolvedValue([]);
});
afterEach(async () => {
  jest.resetAllMocks();
  await clearTestDb();
});
afterAll(stopTestDb);

const minutesAgo = (m) => new Date(Date.now() - m * 60 * 1000);

const openIncident = async (service, extra) =>
  Incident.create({ service: service._id, startedAt: minutesAgo(60), ...extra });

describe('runIncidentJobs: isRunning guard', () => {
  it('skips a run while another run is in progress', async () => {
    let release;
    notificationService.notifyIncident.mockImplementation(
      () => new Promise((resolve) => (release = () => resolve([])))
    );
    const service = await createService({
      name: 'Slow',
      url: 'https://slow.com',
      escalationMinutes: 5,
      escalationEmail: 'a@b.com',
    });
    await openIncident(service);
    const first = runIncidentJobs();
    await new Promise((r) => setTimeout(r, 50));
    expect(await runIncidentJobs()).toEqual({ escalated: 0, reminded: 0 });
    release();
    expect(await first).toEqual({ escalated: 1, reminded: 0 });
  });
});

describe('runIncidentJobs: escalation', () => {
  it('escalates once and does not escalate again on a later run', async () => {
    const service = await createService({
      name: 'Escalates',
      url: 'https://e.com',
      escalationMinutes: 5,
      escalationEmail: 'a@b.com',
    });
    const incident = await openIncident(service);
    expect(await runIncidentJobs()).toEqual({ escalated: 1, reminded: 0 });
    expect((await Incident.findById(incident._id)).escalatedAt).not.toBeNull();
    // Still open, still overdue, but already escalated: must not escalate twice.
    expect(await runIncidentJobs(Date.now() + 60 * 60 * 1000)).toEqual({
      escalated: 0,
      reminded: 0,
    });
    expect(notificationService.notifyIncident).toHaveBeenCalledTimes(1);
  });

  it('does not escalate without an escalation webhook or email configured', async () => {
    const service = await createService({
      name: 'No target',
      url: 'https://n.com',
      escalationMinutes: 5,
    });
    await openIncident(service);
    expect(await runIncidentJobs()).toEqual({ escalated: 0, reminded: 0 });
  });
});

describe('runIncidentJobs: reminders', () => {
  it('reminds repeatedly while the incident stays open and unacknowledged', async () => {
    const service = await createService({
      name: 'Reminds',
      url: 'https://r.com',
      reminderMinutes: 5,
    });
    const incident = await openIncident(service);
    expect(await runIncidentJobs()).toEqual({ escalated: 0, reminded: 1 });
    const afterFirst = await Incident.findById(incident._id);
    expect(afterFirst.lastReminderAt).not.toBeNull();
    // Too soon for the next reminder.
    expect(await runIncidentJobs()).toEqual({ escalated: 0, reminded: 0 });
    // Far enough past the last reminder: reminds again.
    expect(await runIncidentJobs(Date.now() + 10 * 60 * 1000)).toEqual({
      escalated: 0,
      reminded: 1,
    });
  });

  it('stops reminding once the incident is acknowledged (by design: "I am on it")', async () => {
    // Acknowledging means someone is working on it, so escalation and reminders stop.
    // docs/API.md documents this. The job only selects incidents with acknowledgedAt: null.
    const service = await createService({
      name: 'Acked',
      url: 'https://acked.com',
      reminderMinutes: 5,
    });
    const incident = await openIncident(service, {
      acknowledgedAt: minutesAgo(50),
      acknowledgedBy: new mongoose.Types.ObjectId(),
    });
    const result = await runIncidentJobs();
    expect(result).toEqual({ escalated: 0, reminded: 0 });
    expect((await Incident.findById(incident._id)).lastReminderAt).toBeNull();
  });
});

describe('runIncidentJobs: service deleted mid-run', () => {
  it('does not crash when a service is deleted between the query and processing', async () => {
    const serviceA = await createService({
      name: 'Will be deleted',
      url: 'https://gone.com',
      reminderMinutes: 5,
    });
    const serviceB = await createService({
      name: 'Still here',
      url: 'https://here.com',
      reminderMinutes: 5,
    });
    await openIncident(serviceA);
    await openIncident(serviceB);
    // Simulate a delete racing with the job after incidents are already populated
    // with their service documents, by deleting the owning service mid-processing.
    const original = notificationService.notifyIncident;
    notificationService.notifyIncident = jest.fn(async (service, ...rest) => {
      if (service._id.equals(serviceA._id)) await Service.findByIdAndDelete(serviceA._id);
      return original(service, ...rest);
    });
    const result = await runIncidentJobs();
    expect(result.reminded).toBe(2);
  });

  it('skips an incident whose service no longer exists at query time', async () => {
    const service = await createService({
      name: 'Orphan owner',
      url: 'https://orphan.com',
      reminderMinutes: 5,
    });
    const incident = await openIncident(service);
    await Service.findByIdAndDelete(service._id);
    const result = await runIncidentJobs();
    expect(result).toEqual({ escalated: 0, reminded: 0 });
    expect((await Incident.findById(incident._id)).lastReminderAt).toBeNull();
  });
});
