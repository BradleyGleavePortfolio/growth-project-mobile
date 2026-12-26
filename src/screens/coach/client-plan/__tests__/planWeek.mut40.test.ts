/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 *
 * PLAN-DAY-PAGE-M: which day opens, the words of the green top, the spoken days. The coach's phone is in Los Angeles
 * here; planWeekTokyo.test.ts runs every case again with a phone in Tokyo.
 */
jest.mock('../planWeek', () => jest.requireActual('../planWeek.mut40'));
import type { PlanDay, PlanWeek } from '../planTypes';
import { dayLine, isDay, lastWeekOf, letterAt, placeAfterArrow, placeFor, plusDays, spokenDay, stripOf, topOf, weekWords, workoutName } from '../planWeek';

const FOUNDATIONS = { id: 'p1', name: 'Strength foundations', week: 3, weeks: 6 };
const day = (date: string, name: string, state: PlanDay['state'], more: Partial<PlanDay> = {}): PlanDay => ({
  id: `${date} ${name}`, day: date, name, type: 'strength', program: FOUNDATIONS, program_day: 1, state,
  can_change: state === 'open' || state === 'missed', version: 'v', note: null, kept_earlier: false, exercises: [], removed: [], ...more,
});
/** Monday Oct 12 to Sunday Oct 18; today is Tuesday the 13th. */
const week = (days: PlanDay[], more: Partial<PlanWeek> = {}): PlanWeek =>
  ({ week_start: '2026-10-12', today: '2026-10-13', can: [], ahead: [], ahead_complete: true, days, ...more });
const MON = day('2026-10-12', 'Upper body', 'done');
const TUE = day('2026-10-13', 'Full body A', 'open');
const THU = day('2026-10-15', 'Lower body', 'open');
const SAT = day('2026-10-17', 'Full body B', 'open');
const FOUR = week([MON, TUE, THU, SAT]);
const PUSH = day('2026-10-13', 'Push day', 'open', { program: null });
const opens = (w: PlanWeek, ask = {}) => { const { day: d, id } = placeFor(w, ask); return [d, id]; };
const top = (w: PlanWeek, d: string, id: string | null = null, first: string | null = 'Jordan') => topOf(w, { day: d, id }, first);
const ahead = (date: string, id = date) => ({ id, day: date, program_id: 'p1', program_day: 1, keys: [] });

describe('the day that opens', () => {
  it('is the one asked for: a day, a rest day too, or a workout wherever it stands now', () => {
    expect(opens(FOUR, { day: '2026-10-17' })).toEqual(['2026-10-17', null]);
    expect(opens(FOUR, { day: '2026-10-14' })).toEqual(['2026-10-14', null]);
    expect(opens(week([MON, TUE, PUSH]), { workoutId: PUSH.id })).toEqual(['2026-10-13', PUSH.id]);
    expect(opens(FOUR, { day: '2026-10-14', workoutId: THU.id })).toEqual(['2026-10-15', THU.id]);
  });
  it('is found in a later week when the workout stands there', () => {
    const w = week([MON, TUE], { ahead: [ahead('2026-10-13'), ahead('2026-11-01', 'moved')] });
    expect(placeFor(w, { workoutId: 'moved' })).toEqual({ week: '2026-10-26', day: '2026-11-01', id: 'moved' });
  });
  it('falls back when what was asked for is not there', () => {
    expect(opens(FOUR, { workoutId: 'gone' })).toEqual(['2026-10-13', null]);
    expect(opens(FOUR, { workoutId: 'gone', day: '2026-10-15' })).toEqual(['2026-10-15', null]);
    expect(opens(FOUR, { day: '2027-01-01' })).toEqual(['2026-10-13', null]);
    expect(opens(FOUR, { day: 'Tuesday' })).toEqual(['2026-10-13', null]);
  });
  // PLAN-DAY-DOORS-M: "Edit" beside a program in the client's file.
  it('of a program: its next open workout, wherever that stands, never one of another program', () => {
    const theirs = (date: string, program_id: string | null, id = date) => ({ ...ahead(date, id), program_id });
    const w = week([MON, TUE, PUSH, THU], { ahead: [theirs('2026-10-13', null, 'x'), theirs('2026-10-13', 'p1', TUE.id), theirs('2026-11-17', 'p2', 'far'), theirs('2026-11-19', 'p2', 'later')] });
    expect(placeFor(w, { programId: 'p1', day: '2026-11-30' })).toEqual({ week: '2026-10-12', day: '2026-10-13', id: TUE.id });
    expect(placeFor(w, { programId: 'p2', day: '2026-11-30' })).toEqual({ week: '2026-11-16', day: '2026-11-17', id: 'far' });
  });
  it('of a program with no open one left: the last in the week of its last day that can still be changed, else that day', () => {
    const missed = (date: string, more: Partial<PlanDay> = {}) => day(date, 'Upper body', 'missed', more);
    const ask = { programId: 'p1', day: '2026-10-17' };
    const [m, t] = [missed('2026-10-12'), missed('2026-10-14')];
    const later = { today: '2026-10-18' };
    expect(opens(week([m, t, { ...THU, state: 'left_out', can_change: false }, day('2026-10-16', 'Push day', 'missed', { program: null })], later), ask)).toEqual(['2026-10-14', t.id]);
    expect(opens(week([{ ...m, can_change: false }], later), ask)).toEqual(['2026-10-17', null]);
    expect(opens(week([], later), ask)).toEqual(['2026-10-17', null]);
    // Its last day lies in another week: that week is asked, by its own answer.
    expect(placeFor(week([m], { today: '2026-10-13' }), { ...ask, day: '2026-09-30' })).toEqual({ week: '2026-09-28', day: '2026-09-30', id: null });
  });
  it('a program without a day that can be read opens as without one; without a program nothing is other than before', () => {
    expect(opens(FOUR, { programId: 'p9' })).toEqual(['2026-10-13', null]);
    expect(opens(FOUR, { programId: 'p9', day: 'soon' })).toEqual(['2026-10-13', null]);
    expect(opens(FOUR, { programId: undefined, day: '2026-10-17' })).toEqual(['2026-10-17', null]);
    expect(opens(FOUR, { programId: 'p1', workoutId: THU.id })).toEqual(['2026-10-15', THU.id]);
  });
  it('is today when a workout of today is still open, one of two too', () => {
    expect(opens(FOUR)).toEqual(['2026-10-13', null]);
    expect(opens(week([MON, { ...TUE, state: 'done' }, PUSH, THU]))).toEqual(['2026-10-13', null]);
  });
  it('else the next open one of this week, else the latest one before today, else today', () => {
    const doneToday: PlanDay = { ...TUE, state: 'done' };
    expect(opens(week([MON, doneToday, { ...THU, state: 'left_out' }, SAT]))).toEqual(['2026-10-17', null]);
    expect(opens(week([MON, THU]))).toEqual(['2026-10-15', null]);
    expect(opens(week([MON, doneToday]))).toEqual(['2026-10-12', null]);
    expect(opens(week([MON, { ...TUE, state: 'missed' }], { today: '2026-10-15' }))).toEqual(['2026-10-13', null]);
    expect(opens(week([doneToday]))).toEqual(['2026-10-13', null]);
    expect(opens(week([]))).toEqual(['2026-10-13', null]);
  });
  it('after an arrow this week opens as at first; another week the first that can be changed, else the first with a workout, else Monday', () => {
    expect(placeAfterArrow(FOUR)).toEqual({ week: '2026-10-12', day: '2026-10-13', id: null });
    expect(placeAfterArrow(week([MON, { ...TUE, state: 'done', can_change: false }])).day).toBe('2026-10-12');
    expect(placeAfterArrow(week([{ ...THU, can_change: false }])).day).toBe('2026-10-15');
    expect(placeAfterArrow(week([])).day).toBe('2026-10-13');
    const missed = week([{ ...MON, state: 'missed', can_change: true }, TUE]);
    const later = { today: '2026-10-20' };
    expect([missed, { ...missed, ...later }, week([MON, { ...THU, can_change: false }], later), week([], later)].map((w) => placeAfterArrow(w).day))
      .toEqual(['2026-10-13', '2026-10-12', '2026-10-12', '2026-10-12']);
    expect(placeAfterArrow(week([{ ...THU, can_change: false }, SAT], later)).day).toBe('2026-10-17');
  });
});

describe('the words of the top', () => {
  const THIS = { program: 'Strength foundations', small: "Jordan's own copy \u00b7 This week", large: 'Week 3', quiet: 'of 6' };
  it('with a program', () => {
    expect(top(FOUR, '2026-10-13')).toEqual(THIS);
    expect(top({ ...FOUR, today: '2026-10-06' }, '2026-10-13')).toEqual({ ...THIS, small: "Jordan's own copy" });
    expect(top(FOUR, '2026-10-13', null, null).small).toBe("Your client's own copy \u00b7 This week");
  });
  it('without one: this week, or its days', () => {
    const own = [{ ...TUE, program: null }];
    expect(top(week(own), '2026-10-13')).toEqual({ program: null, small: "Jordan's own copy", large: 'This week', quiet: null });
    expect(top(week(own, { today: '2026-10-20' }), '2026-10-13').large).toBe('Oct 12 to 18');
    expect(top(week([]), '2026-10-14').large).toBe('This week');
    const unplaced = { ...FOUNDATIONS, week: null } as unknown as PlanDay['program'];
    expect(top(week([{ ...TUE, program: unplaced }]), '2026-10-13')).toEqual({ program: 'Strength foundations', small: "Jordan's own copy", large: 'This week', quiet: null });
  });
  it('of the open workout when the day has two, and of the first program while none is open', () => {
    const w = week([TUE, PUSH]);
    expect([top(w, '2026-10-13', PUSH.id).program, top(w, '2026-10-13', TUE.id).program, top(w, '2026-10-13').program])
      .toEqual([null, 'Strength foundations', 'Strength foundations']);
  });
  it('a rest day belongs to the only program of its week, by the workout before it, and to none when there are two', () => {
    const next = { ...THU, program: { ...FOUNDATIONS, week: 4 } };
    expect([top(FOUR, '2026-10-14'), top(week([TUE, next]), '2026-10-14').large, top(week([TUE, next]), '2026-10-16').large, top(week([next]), '2026-10-12').large])
      .toEqual([THIS, 'Week 3', 'Week 4', 'Week 4']);
    expect(top(week([TUE, { ...THU, program: { ...FOUNDATIONS, id: 'p2' } }]), '2026-10-14')).toMatchObject({ program: null, large: 'This week' });
  });
  it('the days of a week, over the end of a month and of a year', () => {
    expect(['2026-10-19', '2026-10-26', '2026-12-28', '2027-02-22'].map((d) => weekWords(d, '2026-10-13')))
      .toEqual(['Oct 19 to 25', 'Oct 26 to Nov 1', 'Dec 28 to Jan 3', 'Feb 22 to 28']);
    expect([weekWords('2026-10-12', '2026-10-18'), weekWords('2026-10-12', '2026-10-19'), weekWords('2026-10-12')])
      .toEqual(['This week', 'Oct 12 to 18', 'Oct 12 to 18']);
  });
  it('the line over the day', () => {
    expect([dayLine('2026-10-13', '2026-10-13'), dayLine('2026-10-14', '2026-10-13'), dayLine('2027-01-01', '2026-10-13')])
      .toEqual(['Today \u00b7 Tue, Oct 13', 'Wed, Oct 14', 'Fri, Jan 1']);
  });
  it('a sign-up program puts week and program into the name of a workout: the top says them', () => {
    const name = 'Week 3 \u00b7 Foundations \u00b7 Full body A';
    expect([workoutName({ ...TUE, name }), workoutName({ ...TUE, name, program: null }), workoutName(TUE)]).toEqual(['Full body A', name, 'Full body A']);
  });
});

describe('the strip', () => {
  it('marks each day and counts the ring', () => {
    const w = week([MON, TUE, PUSH, { ...THU, state: 'left_out' }, SAT]);
    expect(stripOf(w)).toMatchObject({ days: ['done', 'today', 'rest', 'missed', 'rest', 'planned', 'rest'], dates: [12, 13, 14, 15, 16, 17, 18], done: 1, total: 5 });
  });
  // DECISION 7991572228 on #1166: a day from today on that still has a workout to come is not missed.
  it('a day ahead, or today, with one workout left out and one still planned is planned, or today', () => {
    const w = week([{ ...TUE, state: 'left_out', can_change: false }, PUSH, { ...THU, state: 'left_out', can_change: false }, day('2026-10-15', 'Mobility', 'open')]);
    expect(spokenDay(w, '2026-10-15')).toBe('Thursday 15, planned, 2 workouts');
    expect(spokenDay(w, '2026-10-13')).toBe('Tuesday 13, today, 2 workouts');
    expect(stripOf(w)).toMatchObject({ days: ['rest', 'today', 'rest', 'planned', 'rest', 'rest', 'rest'], segments: ['missed', 'planned', 'missed', 'planned'] });
  });
  it('says each day in full', () => {
    const w = week([MON, TUE, PUSH, { ...THU, state: 'left_out' }, SAT]);
    expect([0, 1, 2, 3, 4, 5].map((i) => spokenDay(w, plusDays('2026-10-12', i)))).toEqual([
      'Monday 12, done, Upper body', 'Tuesday 13, today, 2 workouts', 'Wednesday 14, rest day', 'Thursday 15, left out, Lower body',
      'Friday 16, rest day', 'Saturday 17, planned, Full body B',
    ]);
    const said = (d: PlanDay, today = '2026-10-13') => spokenDay(week([d], { today }), d.day);
    expect([said(TUE), said({ ...TUE, state: 'done' }), said({ ...MON, state: 'missed' }), said(TUE, '2026-11-02'), spokenDay(week([]), '2026-10-13')]).toEqual([
      'Tuesday 13, today, Full body A', 'Tuesday 13, today, done, Full body A', 'Monday 12, missed, Upper body', 'Tuesday 13, missed, Full body A',
      'Tuesday 13, today, rest day',
    ]);
  });
});

it('letters go on with numbers after Z, as on the page of the client', () => {
  expect([0, 25, 26, 199].map(letterAt)).toEqual(['A', 'Z', '27', '200']);
});
it('a day is ten letters of the calendar and nothing else', () => {
  expect(['2026-10-13', '2026-13-01', '2026-10-13T00:00:00Z', '', null, 5].map(isDay)).toEqual([true, false, false, false, false, false]);
  expect([plusDays('2026-12-28', 7), plusDays('2026-03-09', -7), plusDays('2026-11-02', -7)]).toEqual(['2027-01-04', '2026-03-02', '2026-10-26']);
});
it('runs with a phone far from the client', () => {
  expect(new Date(2026, 9, 13).getTimezoneOffset()).not.toBe(0);
});

describe('the arrow to later weeks', () => {
  it('stops at the week of the last planned day, wherever that day stands in the answer', () => {
    expect(lastWeekOf(week([], { ahead: [ahead('2026-10-13'), ahead('2026-11-15'), ahead('2026-11-01')] }))).toBe('2026-11-09');
    // The Sundays on which the clocks go back, in Europe and in America.
    expect(['2026-10-25', '2026-11-01'].map((d) => lastWeekOf(week([], { ahead: [ahead(d)] })))).toEqual(['2026-10-19', '2026-10-26']);
  });
  it('stops at this week when nothing is planned any more, also in a week the coach looks back at', () => {
    expect(lastWeekOf(week([]))).toBe('2026-10-12');
    expect(lastWeekOf(week([], { today: '2027-01-01' }))).toBe('2026-12-28');
  });
  it('has no end while the server does not say that it named every day', () => {
    expect([lastWeekOf(week([], { ahead_complete: false })), lastWeekOf(week([], { ahead_complete: undefined, ahead: undefined }))]).toEqual([null, null]);
  });
});
