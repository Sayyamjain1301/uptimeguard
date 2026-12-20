import {
  averageUptime,
  daysUntil,
  formatDuration,
  formatMs,
  formatPercent,
  formatRelative,
} from '../utils/format';

const NOW = new Date('2026-12-20T12:00:00Z').getTime();
const ago = (seconds) => new Date(NOW - seconds * 1000).toISOString();

describe('format helpers', () => {
  it('formatRelative', () => {
    expect(formatRelative(null, NOW)).toBe('never');
    expect(formatRelative(ago(10), NOW)).toBe('just now');
    expect(formatRelative(ago(5 * 60), NOW)).toBe('5m ago');
    expect(formatRelative(ago(3 * 3600), NOW)).toBe('3h ago');
    expect(formatRelative(ago(2 * 86400), NOW)).toBe('2d ago');
  });

  it('formatDuration', () => {
    expect(formatDuration(null)).toBe('-');
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(125)).toBe('2m 5s');
    expect(formatDuration(3700)).toBe('1h 1m');
  });

  it('formatMs and formatPercent show a dash for missing values', () => {
    expect(formatMs(null)).toBe('-');
    expect(formatMs(120)).toBe('120 ms');
    expect(formatPercent(undefined)).toBe('-');
    expect(formatPercent(99.5)).toBe('99.5%');
  });

  it('daysUntil counts days and goes negative when expired', () => {
    expect(daysUntil(null, NOW)).toBeNull();
    expect(daysUntil(new Date(NOW + 10 * 86400000).toISOString(), NOW)).toBe(10);
    expect(daysUntil(new Date(NOW - 2 * 86400000).toISOString(), NOW)).toBe(-2);
  });

  it('averageUptime weights days by number of checks and ignores empty days', () => {
    expect(averageUptime([{ total: 0, up: 0 }])).toBeNull();
    const days = [
      { total: 100, up: 100 },
      { total: 0, up: 0 },
      { total: 100, up: 50 },
    ];
    expect(averageUptime(days)).toBe(75);
  });
});
