import { foodDial, formatCount, formatHm, noHealthSource, proteinDial } from '../homeRings';
import { sleepTile } from '../homeTiles';

describe('UI-1 Home dials: each its own number, never invented', () => {
  it('formats counts and sleep the way the mockup does', () => {
    expect(formatCount(1850)).toBe('1,850');
    expect(formatCount(820)).toBe('820');
    expect(formatHm(440)).toBe('7 h 20 m');
    expect(formatHm(420)).toBe('7 h');
    expect(formatHm(45)).toBe('45 m');
  });

  it('Food: kcal left of the daily target, with eaten of target under it', () => {
    expect(foodDial({ ready: true, eaten: 1030, target: 1850 })).toEqual({ value: '820', unit: 'kcal left', sub: '1,030 of 1,850', progress: 1030 / 1850 });
    // Over the target: nothing left and a full ring, never a negative number.
    expect(foodDial({ ready: true, eaten: 2000, target: 1850 })).toMatchObject({ value: '0', unit: 'kcal left', progress: 1 });
    // No target: the eaten number only, empty ring, no made-up goal.
    expect(foodDial({ ready: true, eaten: 640, target: undefined })).toEqual({ value: '640', unit: 'kcal', sub: '', progress: 0 });
    // Not loaded (or failed): a dash, never zero totals.
    expect(foodDial({ ready: false, eaten: 1030, target: 1850 })).toMatchObject({ value: '—', progress: 0 });
  });

  it('Protein: grams left of the daily target, with eaten of target under it (RINGS-TODAY-M)', () => {
    expect(proteinDial({ ready: true, eaten: 66, target: 165 })).toEqual({ value: '99 g', unit: 'left', sub: '66 of 165 g', progress: 66 / 165 });
    expect(proteinDial({ ready: true, eaten: 0, target: 165 })).toEqual({ value: '165 g', unit: 'left', sub: '0 of 165 g', progress: 0 });
    expect(proteinDial({ ready: true, eaten: 168, target: 165 })).toEqual({ value: '0 g', unit: 'left', sub: '168 of 165 g', progress: 1 });
    // What is left and what is eaten add up to the target as they are drawn, whatever the food says after the point.
    expect(proteinDial({ ready: true, eaten: 66.5, target: 165.5 })).toMatchObject({ value: '99 g', sub: '67 of 166 g' });
    expect(proteinDial({ ready: true, eaten: 66, target: undefined })).toEqual({ value: '66 g', unit: 'eaten', sub: '', progress: 0 });
    expect(proteinDial({ ready: true, eaten: undefined, target: 0 })).toEqual({ value: '0 g', unit: 'eaten', sub: '', progress: 0 });
    expect(proteinDial({ ready: false, eaten: 66, target: 165 })).toEqual({ value: '\u2014', unit: 'left', sub: '', progress: 0 });
    expect(proteinDial({ ready: false, eaten: 66, target: undefined })).toEqual({ value: '\u2014', unit: 'eaten', sub: '', progress: 0 });
  });

  const ok = { reads: { health: 'ok', checkIn: 'ok' }, noSource: false } as const;
  it('Sleep: recovered and asleep from Health, then the check-in, then Connect only with no source (never "coming soon")', () => {
    expect(sleepTile({ recovery: 78, asleepMin: 440, checkInHours: 6, ...ok })).toEqual({ value: '78%', small: 'recovered', sub: '7 h 20 m asleep', progress: null, source: 'health' });
    expect(sleepTile({ recovery: null, asleepMin: 440, checkInHours: null, ...ok })).toMatchObject({ value: '7.3 h', small: 'asleep', source: 'health' });
    expect(sleepTile({ recovery: null, asleepMin: null, checkInHours: 7.5, ...ok })).toMatchObject({ value: '7.5 h', small: 'asleep', source: 'checkin' });
    // #HEALTH-PAGES: a connected client with nothing for last night keeps the dash.
    expect(sleepTile({ recovery: null, asleepMin: null, checkInHours: null, ...ok })).toMatchObject({ value: '—', source: 'unknown' });
    const none = sleepTile({ recovery: null, asleepMin: null, checkInHours: null, ...ok, noSource: true });
    expect(none).toEqual({ value: 'Connect', small: '', sub: '', progress: null, source: 'none' });
    expect(JSON.stringify(none)).not.toMatch(/soon/i);
  });

  it('Sleep: "—", never Connect, while a read is pending or failed; a verified check-in still shows', () => {
    const dash = { value: '—', small: '', sub: '', progress: null, source: 'unknown' };
    const empty = { recovery: null, asleepMin: null, checkInHours: null, noSource: true };
    expect(sleepTile({ ...empty, reads: { health: 'pending', checkIn: 'ok' } })).toEqual(dash);
    expect(sleepTile({ ...empty, reads: { health: 'failed', checkIn: 'ok' } })).toEqual(dash);
    expect(sleepTile({ ...empty, reads: { health: 'ok', checkIn: 'pending' } })).toEqual(dash);
    expect(sleepTile({ ...empty, reads: { health: 'ok', checkIn: 'failed' } })).toEqual(dash);
    // Health pending: no check-in number first, so the tile does not jump from one source to another.
    expect(sleepTile({ ...empty, checkInHours: 7.5, reads: { health: 'pending', checkIn: 'ok' } })).toEqual(dash);
    expect(sleepTile({ ...empty, checkInHours: 7.5, reads: { health: 'failed', checkIn: 'ok' } }))
      .toMatchObject({ value: '7.5 h', small: 'asleep', source: 'checkin' });
    // Data already read stays, even if the latest refresh failed.
    expect(sleepTile({ ...empty, recovery: 78, reads: { health: 'failed', checkIn: 'failed' } })).toMatchObject({ value: '78%', source: 'health' });
  });

  it('noHealthSource: only an answered connection list with nothing connected; pending or failed is never "no source"', () => {
    const read = (isSuccess: boolean, ...status: string[]) => noHealthSource({ isSuccess, data: status.map((s) => ({ status: s })) });
    expect([read(true), read(true, 'disconnected', 'expired'), read(true, 'expired', 'connected'), read(false), noHealthSource({ isSuccess: false })])
      .toEqual([true, true, false, false, false]);
  });
});
