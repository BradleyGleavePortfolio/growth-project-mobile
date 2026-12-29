/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 *
 * PLAN-DAY-MOVE-M: which days a workout can go to, and the words of the move. The coach's phone is in Los Angeles here;
 * every day is the client's, as the server gives it.
 */
import { canGoTo, canMove, firstWeek, lastDay, moveButton, moveTop, overLine, takenLine, weekAfter } from '../planMove';
import type { PlanDay, PlanWeek } from '../planTypes';

const day = (date: string, name = 'Full body A', more: Partial<PlanDay> = {}): PlanDay => ({
  id: `${date} ${name}`, day: date, name, type: 'strength', program: { id: 'p', name: 'Strength foundations', week: 3, weeks: 6 }, program_day: 2, state: 'open',
  can_change: true, version: 'v', note: null, kept_earlier: false, exercises: [], removed: [], ...more,
});
const week = (days: PlanDay[], can = ['save', 'move']): PlanWeek => ({ week_start: '2026-10-12', today: '2026-10-13', can, days });
const TUE = day('2026-10-13');
const LEFT = day('2026-10-15', 'Full body A', { state: 'left_out', can_change: false });

it.each<[PlanDay['state'], string[], boolean]>([
  ['open', ['save', 'move'], true], ['missed', ['move'], true], ['left_out', ['save', 'move'], true], ['done', ['save', 'move'], false], ['open', ['save', 'later', 'undo'], false],
])('a workout that is %s, on a server that can %j: it moves: %s', (state, can, moves) => {
  expect(canMove(week([], can), day('2026-10-13', 'A', { state }))).toBe(moves);
});

it.each<[string, PlanDay, string, string, boolean]>([
  ['today', day('2026-10-16'), '2026-10-13', '2026-10-13', true],
  ['yesterday', day('2026-10-16'), '2026-10-13', '2026-10-12', false],
  ['the next month', TUE, '2026-10-13', '2026-11-01', true],
  ['the last day of the month before', day('2026-11-03'), '2026-11-01', '2026-10-31', false],
  ['the same date a year on', TUE, '2026-10-13', '2027-10-13', true],
  ['one day more', TUE, '2026-10-13', '2027-10-14', false],
  ['a year from the last day of February', TUE, '2028-02-29', '2029-02-28', true],
  ['one day more than that', TUE, '2028-02-29', '2029-03-01', false],
  ['its own day', TUE, '2026-10-13', '2026-10-13', false],
  ['the own day of a missed one', day('2026-10-12', 'A', { state: 'missed' }), '2026-10-13', '2026-10-12', false],
  ['its own day, left out', LEFT, '2026-10-13', '2026-10-15', true],
  ['its own day, left out and over', LEFT, '2026-10-16', '2026-10-15', false],
])('%s', (_, own, today, to, goes) => {
  expect(canGoTo(own, today, to)).toBe(goes);
});

it('the choosing begins in the week of the workout, for one of a week that is over in the client\'s own', () => {
  expect([firstWeek('2026-10-27', '2026-10-13'), firstWeek('2026-10-18', '2026-10-13'), firstWeek('2026-10-11', '2026-10-13')]).toEqual(['2026-10-26', '2026-10-12', '2026-10-12']);
  expect(lastDay('2026-12-31')).toBe('2027-12-31');
});

it.each<[string, string, 7 | -7, string, string]>([
  ['forward', '2026-10-12', 7, '2026-10-13', '2026-10-19'],
  ['back', '2026-10-26', -7, '2026-10-13', '2026-10-19'],
  ['not before the client\'s week', '2026-10-12', -7, '2026-10-13', '2026-10-12'],
  ['into the week of the last day', '2027-10-04', 7, '2026-10-13', '2027-10-11'],
  ['no further', '2027-10-11', 7, '2026-10-13', '2027-10-11'],
  ['forward from a week that ended meanwhile', '2026-10-12', 7, '2026-10-19', '2026-10-26'],
])('an arrow, %s', (_, week_, days, today, then) => {
  expect(weekAfter(week_, days, today)).toBe(then);
});

it('a tapped day that has ended is named, and whose day it is', () => {
  expect([overLine('2026-10-13', 'Jordan'), overLine('2026-10-13', null)]).toEqual(['Tuesday is already over for Jordan. Tap another day.', 'Tuesday is already over for your client. Tap another day.']);
});

it('the top says what moves and, in another week than its own, which week it shows', () => {
  const top = (own: PlanDay, w: string) => { const { program, small, large } = moveTop(own, w, '2026-10-13'); return [program, small, large]; };
  expect(top(TUE, '2026-10-12')).toEqual(['Strength foundations \u00b7 Week 3 of 6', 'Move to another day', 'Tap the new day.']);
  expect(top(TUE, '2026-10-26')[1]).toBe('Move to another day \u00b7 Oct 26 to Nov 1');
  expect(top(day('2026-10-06'), '2026-10-12')[1]).toBe('Move to another day \u00b7 This week');
  const part = (program: unknown) => top({ ...TUE, program } as PlanDay, '2026-10-12')[0];
  expect([part(null), part({ id: 'p', name: 'Base', week: null, weeks: null }), part({ id: 'p', name: 'Base', week: 2, weeks: null })]).toEqual([null, 'Base', 'Base \u00b7 Week 2']);
});

it('the button names the weekday, in another week the date too, and is always spoken with the date', () => {
  expect(moveButton(TUE, '2026-10-15')).toEqual({ label: 'Move to Thursday', accessibilityLabel: 'Move to Thursday, Oct 15' });
  expect(moveButton(TUE, '2026-10-22')).toEqual({ label: 'Move to Thu, Oct 22', accessibilityLabel: 'Move to Thursday, Oct 22' });
  expect(moveButton(day('2026-10-06'), '2026-10-13').label).toBe('Move to Tue, Oct 13'); // today, but no "Today" in a button
});

it.each<[string, PlanDay[], string | null, string | null]>([
  ['free', [], 'Jordan', null],
  ['one planned', [day('2026-10-15', 'Push day')], 'Jordan', 'Thursday already has Push day. Jordan will have two workouts that day.'],
  ['one finished, no name', [day('2026-10-15', 'Push day', { state: 'done' })], null, 'Thursday already has Push day. Your client will have two workouts that day.'],
  ['one left out', [day('2026-10-15', 'Push day', { state: 'left_out' })], 'Jordan', null],
  ['two', [day('2026-10-15', 'Push day'), day('2026-10-15', 'Pull day')], 'Jordan', 'Thursday has 2 workouts.'],
  ['itself', [TUE, { ...TUE, day: '2026-10-15' }], 'Jordan', null],
])('a day that is taken: %s', (_, on, first, line) => {
  expect(takenLine(week(on), TUE, '2026-10-15', first)).toBe(line);
});
