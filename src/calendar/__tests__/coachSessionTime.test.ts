/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * COACH-SESSION-C-M: the words about time on the coach's page of one session, and the server's own notice of a cancel.
 */
import { cancelledNotice, dayInWords, sessionHours, theirClock } from '../calendarTime';

const NOW = new Date('2026-10-14T13:41:00Z'); // Wednesday, October 14, 9:41 AM
const at = (iso: string) => new Date(iso).toISOString();
const FRI = at('2026-10-16T13:00:00-04:00');

it.each([
  ['before noon', '2026-10-16T09:00:00-04:00', '2026-10-16T09:30:00-04:00', '9:00 to 9:30\u00A0AM'],
  ['after noon', '2026-10-16T13:00:00-04:00', '2026-10-16T13:30:00-04:00', '1:00 to 1:30\u00A0PM'],
  ['over noon', '2026-10-16T11:30:00-04:00', '2026-10-16T12:15:00-04:00', '11:30\u00A0AM to 12:15\u00A0PM'],
  ['over midnight', '2026-10-16T23:30:00-04:00', '2026-10-17T00:15:00-04:00', '11:30\u00A0PM to 12:15\u00A0AM'],
])('2: the hours of a session %s', (_name, from, to, words) => expect(sessionHours(at(from), at(to))).toBe(words));

describe('2: the client\'s own time, never guessed', () => {
  it.each([
    ['no zone', undefined, null], ['no zone', null, null], ['a zone this phone does not know', 'Mars/Olympus', null],
    ['the same zone', 'America/New_York', null], ['another zone with the same clock', 'America/Toronto', null],
    ['another clock', 'America/Los_Angeles', '10:00\u00A0AM for Jordan, Pacific'],
    ['another day', 'Australia/Sydney', 'Sat 4:00\u00A0AM for Jordan, Australian Eastern'],
  ])('%s (%s)', (_name, zone, words) => expect(theirClock(FRI, zone, 'Jordan')).toBe(words));
  it('without a name', () => expect(theirClock(FRI, 'America/Los_Angeles', null)).toBe('10:00\u00A0AM for your client, Pacific'));
  it('late in the evening the client still has the day before', () => expect(theirClock(at('2026-10-16T01:00:00-04:00'), 'America/Los_Angeles', 'Jordan')).toBe('Thu 10:00\u00A0PM for Jordan, Pacific'));
  it('on the day only one of the two has changed the clock', () => expect(theirClock(at('2026-10-26T13:00:00-04:00'), 'Europe/Paris', 'Jordan')).toBe('6:00\u00A0PM for Jordan, Central European'));
});

it.each([
  ['today', '2026-10-14T13:00:00-04:00', 'Wednesday', true], ['in six days', '2026-10-20T13:00:00-04:00', 'Tuesday', true],
  ['in seven days', '2026-10-21T13:00:00-04:00', 'Wednesday, October 21', false], ['yesterday', '2026-10-13T23:30:00-04:00', 'Tuesday, October 13', false],
])('7: %s a weekday alone says which day, or it does not', (_name, iso, day, near) => expect(dayInWords(at(iso), NOW)).toEqual({ day, near }));

describe('7: what the server writes to the client about a cancel, letter by letter (booking.emitter.ts, emitCancelled)', () => {
  const s = { coach_name: 'Sam Doe', session_type: { name: 'Check-in call' }, start_at: FRI };
  it('in the client\'s zone', () => expect(cancelledNotice(s, 'America/Los_Angeles')).toBe('Sam Doe cancelled the Check-in call on Fri, Oct 16, 10:00 AM PDT. You can book a new time in Calendar.'));
  it.each([undefined, null, '', 'Mars/Olympus'])('no zone the phone can write in (%s): nothing', (zone) => expect(cancelledNotice(s, zone)).toBeNull());
  it('a coach saved as an address: no preview, for the phone prints no address', () => expect(cancelledNotice({ ...s, coach_name: 'sam@example.com' }, 'America/Los_Angeles')).toBeNull());
  it('no kind, no name of the coach: the server\'s own words for both', () => expect(cancelledNotice({ ...s, session_type: null, coach_name: null }, 'America/Los_Angeles'))
    .toBe('Someone cancelled the session on Fri, Oct 16, 10:00 AM PDT. You can book a new time in Calendar.'));
  it('the kind is cut at 60 letters, the name at 32, the whole at 160', () => {
    const long = cancelledNotice({ ...s, session_type: { name: 'k'.repeat(80) }, coach_name: 'n'.repeat(50) }, 'America/Los_Angeles')!;
    expect(long).toHaveLength(160);
    expect(long.startsWith(`${'n'.repeat(32)} cancelled the ${'k'.repeat(60)} on Fri, Oct 16, 10:00 AM PDT. You can`)).toBe(true);
  });
});
