/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * COACH-BOOK-M: the plain functions of the page. The number at the head of a case is the point of the order it holds.
 */
import type { BookingDate, SessionType } from '../../../../api/schedulingApi';
import { calendarErrorMessage, COACH_INTENT_CODE_MESSAGES } from '../../../../calendar/schedulingErrors';
import { jan, NOW } from '../../../../testSupport/coachDay';
import { buttonWords, firstKind, firstOpen, justTaken, listFrom, offered, wayIn, whatStands, whoIs, whole } from '../bookSession';

const kind = (id: string, over: Partial<SessionType> = {}) => ({ id, name: id, duration_minutes: 60, archived_at: null, is_welcome: false, ...over }) as SessionType;
const date = (at: string, state: BookingDate['state'] = 'open', over: Partial<BookingDate> = {}): BookingDate =>
  ({ start_at: jan(at).toISOString(), end_at: jan(at).toISOString(), state, skipped: false, taken_by: null, ...over });
const by = (client_name: string | null, at: string) => ({ client_name, start_at: jan(at).toISOString(), end_at: jan(at).toISOString() });

it.each<[string, string | undefined, string | null, Date]>([
  ['nothing', undefined, null, jan('14')], ['a day', '2027-01-18', null, jan('18')], ['tomorrow', '2027-01-14', null, jan('14')],
  ['today', '2027-01-13', null, NOW], ['a day that is gone', '2027-01-02', null, NOW], ['a day of the next month', '2027-02-01', null, new Date(2027, 1, 1)],
  ['a moment', jan('18 6:15').toISOString(), jan('18 6:15').toISOString(), jan('18')], ['a moment today', jan('13 10:00').toISOString(), jan('13 10:00').toISOString(), jan('13')],
  ['a moment five minutes ahead', jan('13 9:46').toISOString(), jan('13 9:46').toISOString(), jan('13')], ['a moment four minutes ahead', jan('13 9:45').toISOString(), null, NOW],
  ['a moment that is gone', jan('12 9:00').toISOString(), null, NOW], ['no date at all', 'soon', null, jan('14')],
])('1, 3: startAt is %s', (_name, startAt, start, from) => {
  expect(wayIn(startAt, NOW)).toEqual({ start, from });
});

it('3: the list of open times starts at a later day only when a list from today would not reach it', () => {
  expect(['2027-01-26', '2027-01-27', '2027-03-01'].map((day) => listFrom(wayIn(day, NOW), NOW))).toEqual([undefined, jan('27'), new Date(2027, 2, 1)]);
  expect([listFrom(wayIn(undefined, NOW), NOW), listFrom(wayIn(jan('30 7:00').toISOString(), NOW), NOW)]).toEqual([undefined, jan('30')]);
});

it('3: the kind is the first that is no welcome call; an archived one is never offered', () => {
  const list = [kind('old', { archived_at: '2026-01-01' }), kind('hello', { is_welcome: true }), kind('strength'), kind('form')];
  expect([firstKind(list)?.id, offered(list).map((k) => k.id), firstKind(list.slice(0, 2)), firstKind(undefined)]).toEqual(['strength', ['hello', 'strength', 'form'], undefined, undefined]);
});

it('3: the time is the earliest of the list that is at least 5 minutes ahead', () => {
  const at = (...times: string[]) => times.map((t) => ({ start_at: jan(t).toISOString() }));
  expect(firstOpen(at('18 9:00', '14 9:00', '13 9:45'), +NOW)).toBe(jan('14 9:00').toISOString());
  expect([firstOpen(at('13 9:45'), +NOW), firstOpen([], +NOW)]).toEqual([null, null]);
});

it.each<[string, BookingDate[], string | null, string[]]>([
  ['open', [date('18 9:00')], null, ['18 9:00']], ['outside the hours', [date('18 6:00', 'outside_hours')], 'Outside your hours.', ['18 6:00']],
  ['a day off, or hours of it', [date('18 9:00', 'time_off')], 'This is your time off.', ['18 9:00']], ['taken', [date('18 9:00', 'taken', { skipped: true, taken_by: by('Ana Reyes', '18 9:00') })], 'Ana has 9:00 AM.', []],
  ['taken by one that began before', [date('18 9:00', 'taken', { skipped: true, taken_by: by('Ana Reyes', '18 8:30') })], 'Ana has 8:30 AM.', []],
  ['taken, by a client without a name', [date('18 9:00', 'taken', { skipped: true, taken_by: by(null, '18 9:00') })], 'Another session is there.', []],
  ['taken, by one saved under an address', [date('18 9:00', 'taken', { skipped: true, taken_by: by('ana@example.com', '18 9:00') })], 'Another session is there.', []],
  ['taken, and nobody knows by what', [date('18 9:00', 'taken', { skipped: true })], 'Another session is there.', []], ['nothing yet', [], null, []],
  ['11: three weeks, the second left out', [date('18 9:00'), date('25 9:00', 'time_off', { skipped: true }), date('30 9:00')], null, ['18 9:00', '30 9:00']],
])('5: what stands there: %s', (_name, dates, line, starts) => {
  expect(whatStands(dates)).toEqual({ line, starts: starts.map((at) => jan(at).toISOString()) });
});

it('6, 7: the words of the button and of a time that was just taken', () => {
  const start = jan('18 9:00').toISOString();
  expect([buttonWords(true, start), buttonWords(false, start), buttonWords(true, null), justTaken(start)])
    .toEqual(['Book Mon, Jan 18, 9:00 AM', 'Pick a client', 'Pick a time', '9:00 AM was just taken. Pick a different time.']);
  expect(whole(buttonWords(true, start))).toBe('Book Mon, Jan\u00A018, 9:00\u00A0AM');
});

it('6: whom the page speaks of', () => {
  expect([['Jordan Fox', ''], ['  Jordan ', ''], ['jo@example.com', 'jo@example.com'], ['Unnamed client', '']].map(([name, email]) => whoIs({ name, email })).concat(whoIs(undefined)))
    .toEqual(['Jordan', 'Jordan', 'Your client', 'Your client', 'Your client']);
});

it.each([
  ['COACH_NOT_BOOKABLE', 403, 'This client cannot book sessions with you.'], ['WELCOME_ALREADY_BOOKED', 409, 'This client has a welcome call already.'],
  ['SESSION_IN_PAST', 400, 'Pick a time at least 5 minutes from now.'], ['BEYOND_BOOKING_HORIZON', 400, 'Pick a date within the next year.'],
  ['SESSION_TYPE_UNAVAILABLE', 400, 'This appointment type is archived. Pick another one.'], ['INVALID_TIME', 400, 'That time could not be read. Pick it again.'],
])('7: %s in the words of this page, which never send the coach to the inbox', (code, status, words) => {
  expect(calendarErrorMessage({ response: { status, data: { code } } }, 'book the session', 'coach', 'book')).toBe(words);
  expect(Object.values(COACH_INTENT_CODE_MESSAGES.book ?? {}).join(' ')).not.toMatch(/inbox|refresh/i);
});
