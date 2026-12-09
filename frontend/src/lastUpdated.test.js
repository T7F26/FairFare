
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  AGENCY_ROWS,
  buildAgencyDates,
  parseLastUpdated,
  formatLastUpdated,
  isOutOfDate,
} from './lastUpdated.js';

describe('See Last-Updated Date - Issue #259', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 8, 12));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('includes all six transit agencies', () => {
    expect(AGENCY_ROWS).toHaveLength(6);

    const agencies = buildAgencyDates([]);
    expect(agencies).toHaveLength(6);
  });

  it('shows Never when an agency was never published', () => {
    expect(formatLastUpdated(null)).toBe('Never');

    const agencies = buildAgencyDates([]);
    expect(agencies.every(a => a.lastUpdated === null))
      .toBe(true);
  });

  it('does not mark today as out of date', () => {
    const today = parseLastUpdated('2026-12-08');
    expect(isOutOfDate(today)).toBe(false);
  });

  it('does not mark 30 days ago as out of date', () => {
    const date = parseLastUpdated('2026-11-08');
    expect(isOutOfDate(date)).toBe(false);
  });

  it('marks 31 days ago as out of date', () => {
    const date = parseLastUpdated('2026-11-07');
    expect(isOutOfDate(date)).toBe(true);
  });

  it('formats a valid date correctly', () => {
    const date = parseLastUpdated('2026-12-08');
    expect(formatLastUpdated(date)).toBe('Dec 8, 2026');
  });

  it('handles missing agency dates', () => {
    const agencies = buildAgencyDates({
      agencies: [
        {
          agency_id: 'ttc',
          last_updated: '2026-12-08',
        },
      ],
    });

    expect(agencies).toHaveLength(6);
    expect(agencies[0].lastUpdated).not.toBeNull();
    expect(agencies.slice(1).every(a => a.lastUpdated === null))
      .toBe(true);
  });

  it('updates an agency date after publishing', () => {
    const before = buildAgencyDates([
      { agency_id: 'ttc', last_updated: '2026-11-01' },
    ]);

    const after = buildAgencyDates([
      { agency_id: 'ttc', last_updated: '2026-12-08' },
    ]);

    expect(isOutOfDate(before[0].lastUpdated)).toBe(true);
    expect(isOutOfDate(after[0].lastUpdated)).toBe(false);
  });
});
