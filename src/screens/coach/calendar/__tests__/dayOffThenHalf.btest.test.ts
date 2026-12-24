/**
 * COACH-DAY-M, review: a whole day off with the next morning off as well. The server joins time off that touches into one
 * stretch (backend slot-computer, computeCalendar), so the answer holds one time_off from Thursday 0:00 to Friday 13:00.
 */
import { jan, lies, NOW } from '../../../../testSupport/coachDay';
import { dayOf } from '../calendarDay';

const answer = (note: string | null) => ({
  timezone: 'UTC', sessions: [], full_days: [],
  stretches: [
    { kind: 'time_off', start_at: jan('14').toISOString(), end_at: jan('15 13:00').toISOString(), note },
    ...lies(15, 'open 13:00 17:00, outside 17:00 24:00'),
  ],
});

it.each([['Trip'], [null]])('off all Thursday and on Friday until 1 PM (note %p): Thursday is a day off, Friday is not', (note) => {
  const [thursday, friday] = ['14', '15'].map((d) => dayOf(answer(note), [], jan(d), NOW));
  expect([thursday.off, thursday.facts[0]]).toEqual([expect.objectContaining({ note }), 'Day off']);
  // Friday: four hours that clients can book, and the morning drawn as time off, not "all day".
  expect([friday.off, friday.facts]).toEqual([null, ['No sessions', '4\u00A0h\u00A0open']]);
  expect(friday.pieces.filter((p) => p.kind !== 'outside').map((p) => [p.kind, p.from, p.to])).toEqual([['off', 0, 780], ['open', 780, 1020]]);
});
