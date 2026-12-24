/** COACH-HOURS-CHART-M: the sentences a coach's rules make for a client. No number, no sentence. */
import { bookAheadLine, changeRuleFor, changesLockedLine, formatDuration, hoursWords, lockHours, moveOrCancelLine } from '../bookingRules';

const HOUR = 3_600_000;
const START = '2030-10-07T16:00:00.000Z';
const before = (hours: number) => new Date(+new Date(START) - hours * HOUR).toISOString();

it('how early and how far ahead: from both numbers, never from one', () => {
  expect([[720, 60], [5, 1], [90, 120], [1440, 365], [60, 2]].map(([min_notice_minutes, booking_window_days]) => bookAheadLine({ min_notice_minutes, booking_window_days }))).toEqual([
    'Book at least 12 hours ahead, up to 60 days out.', 'Book at least 5 minutes ahead, up to 1 day out.', 'Book at least 90 minutes ahead, up to 120 days out.',
    'Book at least 1 day ahead, up to 365 days out.', 'Book at least 1 hour ahead, up to 2 days out.']);
  expect([undefined, {}, { min_notice_minutes: 5 }, { booking_window_days: 5 }].map(bookAheadLine)).toEqual([null, null, null, null]);
});

it('until when a client can move or cancel', () => {
  expect([24, 1, 168, 0, undefined].map(moveOrCancelLine)).toEqual([
    'You can move or cancel up to 24 hours before it starts.', 'You can move or cancel up to 1 hour before it starts.', 'You can move or cancel up to 168 hours before it starts.',
    'You can move or cancel until it starts.', null]);
  expect([hoursWords(24), formatDuration(24 * 60)]).toEqual(['24 hours', '1 day']);
});

it.each([
  ['outside', 24, 24.1, moveOrCancelLine(24)], ['at the last moment', 24, 24, changesLockedLine(24)], ['inside', 48, 30, 'Changes are locked within 48 hours of the start.'],
  ['inside one hour', 1, 0.5, 'Changes are locked within 1 hour of the start.'], ['0 is never inside, not even at the start', 0, 0, 'You can move or cancel until it starts.'], ['no number', undefined, 1, null],
] as const)('a start that is %s', (_name, hours, ahead, line) => expect(changeRuleFor(START, hours, +new Date(before(ahead)))).toBe(line));

it('the hours of a lock: from the server, 24 from one that does not say it, none for less than one', () => {
  expect([before(48), before(1), before(0), before(0.5), before(-1), undefined, null].map((at) => lockHours(START, at))).toEqual([48, 1, null, null, null, 24, 24]);
});
