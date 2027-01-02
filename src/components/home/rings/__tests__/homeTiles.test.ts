import { carbsTile, checkInTile, habitsTile, plannedToday, stepsTile, waterTile, weightTile } from '../homeTiles';
import type { WeightLog } from '../../../../types';

const log = (date: string, weight: number): WeightLog =>
  ({ id: date, userId: 'u1', coachId: '', date, weight, unit: 'lbs', notes: '', createdAt: date });

describe('carbsTile', () => {
  it('shows grams against the target, with the fat against its own under it', () => {
    expect(carbsTile({ ready: true, carbs: 131.6, fat: 23.2, target: 230, fatTarget: 70 })).toEqual({ value: '132 g', small: 'of 230', sub: 'Fat 23 g of 70', progress: 132 / 230 });
    expect(carbsTile({ ready: true, carbs: 260, fat: 23, target: 230 })).toMatchObject({ value: '260 g', sub: 'Fat 23 g', progress: 1 });
  });
  it('dashes while the day is pending and draws no bar without a target', () => {
    expect(carbsTile({ ready: false, carbs: 132, target: 230 })).toEqual({ value: '\u2014', small: 'of 230', sub: '', progress: null });
    expect(carbsTile({ ready: true, carbs: 20 })).toEqual({ value: '20 g', small: '', sub: 'Fat 0 g', progress: null });
  });
});

describe('waterTile', () => {
  it('reads ounces against the goal, or approximate ml in metric', () => {
    expect(waterTile({ ready: true, oz: 48, goalOz: 100, metric: false })).toMatchObject({ value: '48', small: 'of 100 oz' });
    expect(waterTile({ ready: true, oz: 48, goalOz: 100, metric: true })).toMatchObject({ value: '≈ 1,420', small: 'of 2,957 ml' });
    expect(waterTile({ ready: false, oz: 48, goalOz: 100, metric: false }).value).toBe('—');
  });
});

describe('weightTile', () => {
  const today = '2026-10-13';
  it('shows the newest weigh-in and, only when the trend of the 30 days went down, says that it is the trend', () => {
    const down = weightTile([log('2026-09-14', 180.4), log('2026-10-12', 168.4)], 'lb', today);
    expect(down).toMatchObject({ value: '168.4', small: 'lb', sub: 'Trend down 1.2 lb in 30 days' });
    expect(down.points).toHaveLength(30); // its line has each of the 30 days, as the chart of Progress
    expect(down.points.slice(-3).map((lbs) => lbs.toFixed(1))).toEqual(['180.4', '179.2', '179.2']);
    expect(weightTile([log('2026-09-14', 168), log('2026-10-12', 169)], 'lb', today).sub).toBe('');
    expect(weightTile([log('2026-10-12', 168.4)], 'kg', today)).toMatchObject({ value: '76.4', small: 'kg', sub: '', points: [] });
  });
  it('says the number alone while half the line is still asked for', () => {
    expect(weightTile([log('2026-09-14', 180.4), log('2026-10-12', 168.4)], 'lb', today, false)).toMatchObject({ value: '168.4', sub: '', points: [] });
  });
  it('says what a tap does with no weigh-ins, and dashes while a read is pending or failed', () => {
    expect(weightTile([], 'lb', today)).toEqual({ value: 'Log weight', small: '', sub: '', progress: null, points: [] });
    expect(weightTile([], 'lb', today, false).value).toBe('—'); // a scale may still answer
    expect(weightTile(null, 'lb', today).value).toBe('—');
  });
});

describe('habitsTile', () => {
  const habits = [{ id: 'a', name: 'Water' }, { id: 'b', name: 'Steps' }, { id: 'c', name: 'Stretch' }];
  const wed = '2026-10-14'; // a Wednesday; its week starts Monday 2026-10-12
  it('counts done habits today and names done and open ones', () => {
    expect(habitsTile(habits, [{ habit_id: 'a', completed: true }, { habit_id: 'b', completed: true }], wed))
      .toMatchObject({ value: '2', small: 'of 3', sub: 'Water and Steps done. Stretch open.' });
    expect(habitsTile(habits, [], wed).sub).toBe('Water, Steps and Stretch open.');
    expect(habitsTile(habits, [{ habit_id: 'c', completed: false }], wed).value).toBe('0');
  });
  it('says what a tap does with no habits at all', () => {
    expect(habitsTile([], [], wed)).toEqual({ value: 'Start with one', small: '', sub: '', progress: null });
  });
  it('dashes with none planned today, or a read that has not answered', () => {
    expect(habitsTile(undefined, [], wed).value).toBe('—');
    expect(habitsTile([], undefined, wed).value).toBe('—');
    expect(habitsTile(habits, undefined, wed).value).toBe('—');
    expect(habitsTile([{ id: 'a', name: 'Run', schedule_kind: 'days', schedule_days: [1, 5] }], [], wed).value).toBe('—');
  });
  it("follows the ring: only today's planned habits, as the coach or client set them (HB1 plan)", () => {
    const rows = [
      { id: 'a', name: 'Walk', schedule_kind: 'daily' },
      { id: 'b', name: 'Run', schedule_kind: 'days', schedule_days: [1, 3, 5] }, // Mon, Wed, Fri
      { id: 'c', name: 'Yoga', schedule_kind: 'days', schedule_days: [2, 4] }, // not on Wednesday
      { id: 'd', name: 'Swim', schedule_kind: 'daily', starts_on: '2026-10-15T00:00:00.000Z' }, // starts tomorrow
      { id: 'e', name: 'Lift', schedule_kind: 'times_per_week', times_per_week: 2,
        logs: [{ date: '2026-10-12T00:00:00.000Z', completed: true }, { date: '2026-10-09T00:00:00.000Z', completed: true }] },
      { id: 'f', name: 'Read', schedule_kind: 'times_per_week', times_per_week: 1,
        logs: [{ date: '2026-10-13T00:00:00.000Z', completed: true }] }, // met this week
    ];
    expect(habitsTile(rows, [{ habit_id: 'a', completed: true }], wed))
      .toMatchObject({ value: '1', small: 'of 3', sub: 'Walk done. Run and Lift open.' });
    // A habit ticked today stays in today's ring, planned or not.
    expect(habitsTile(rows, [{ habit_id: 'c', completed: true }, { habit_id: 'f', completed: true }], wed))
      .toMatchObject({ value: '2', small: 'of 5', sub: 'Yoga and Read done. Walk, Run and Lift open.' });
  });
  it('plannedToday: a Sunday is day 0, and the week count resets on Monday', () => {
    expect(plannedToday({ id: 'a', name: 'Rest', schedule_kind: 'days', schedule_days: [0] }, '2026-10-18')).toBe(true);
    const lift = { id: 'e', name: 'Lift', schedule_kind: 'times_per_week', times_per_week: 1,
      logs: [{ date: '2026-10-18T00:00:00.000Z', completed: true }] };
    expect(plannedToday(lift, '2026-10-18')).toBe(true); // the tick is today's own
    expect(plannedToday(lift, '2026-10-19')).toBe(true); // Monday: new week
    expect(plannedToday({ ...lift, logs: [{ date: '2026-10-17T00:00:00.000Z', completed: true }] }, '2026-10-18')).toBe(false);
  });
});

describe('checkInTile', () => {
  it("names today's mood, then energy and sleep", () => {
    expect(checkInTile({ mood: 4, energy: 3, sleep_hours: 7.5 })).toMatchObject({ value: 'Good', sub: 'Energy normal, slept 7.5\u00a0h' }); // the h never wraps alone
    expect(checkInTile({ mood: 5, sleep_hours: '6.25' }).sub).toBe('Slept 6.3\u00a0h');
  });
  it('says what a tap does with no check-in today, and dashes until the read has answered', () => {
    expect(checkInTile(null)).toEqual({ value: 'Check in', small: '', sub: '', progress: null });
    expect(checkInTile(undefined).value).toBe('—');
  });
  // CHECKIN-FINISH-M: a check-in holds only what the client chose, so each mix of answers is one the tile meets.
  it.each<[string, Parameters<typeof checkInTile>[0], string, string]>([
    ['a line only', { mood: null, energy: null, sleep_hours: null }, 'Done', ''],
    ['energy only', { energy: 3 }, 'Done', 'Energy normal'],
    ['sleep only', { mood: null, energy: null, sleep_hours: 7 }, 'Done', 'Slept 7\u00a0h'],
    ['energy and sleep', { energy: 3, sleep_hours: 7 }, 'Done', 'Energy normal, slept 7\u00a0h'],
    ['a mood only', { mood: 4 }, 'Good', ''],
    ['a mood and energy', { mood: 4, energy: 2 }, 'Good', 'Energy low'],
    ['a mood and sleep', { mood: 4, energy: null, sleep_hours: 7 }, 'Good', 'Slept 7\u00a0h'],
    ['all three', { mood: 4, energy: 2, sleep_hours: 7 }, 'Good', 'Energy low, slept 7\u00a0h'],
  ])('%s: the mood, or Done, over what there is', (_name, row, value, sub) => {
    expect(checkInTile(row)).toEqual({ value, small: '', sub, progress: null });
  });
});

describe('stepsTile', () => {
  it("shows today's steps against the Starter goal with the source", () => {
    expect(stepsTile({ today: 6412, connected: true, goal: 5000, source: 'Apple Health' }))
      .toEqual({ value: '6,412', small: '', sub: 'Of 5,000, Apple Health', progress: 1 });
  });
  it('says Connect with no Health source, and dashes when connected with nothing today', () => {
    expect(stepsTile({ today: null, connected: false, goal: 5000, source: null }).value).toBe('Connect');
    expect(stepsTile({ today: null, connected: true, goal: 5000, source: null }).value).toBe('—');
  });
});
