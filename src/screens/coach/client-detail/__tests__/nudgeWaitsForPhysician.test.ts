/**
 * A client with a yes among the health questions reads on Home "Start once your physician gives you the OK." for as long
 * as that takes, often longer than the first week. The coach's phone is not told; it does know that no workout was ever
 * done. So "Ready for a short workout today?" is for a client who has trained before.
 */
import { nudgeSentences } from '../nudgeWords';
import type { RosterClient } from '../../../../utils/coach/clientRoster';

const now = new Date(2027, 0, 12, 10, 0);
const row = (activity: object, firstWeek: object | null = null) =>
  ({ id: 'c1', firstName: 'Marcus', email: 'm@example.org', createdAt: '2027-01-04T09:00:00.000Z', activity, firstWeek }) as unknown as RosterClient;
const WORKOUT = 'Ready for a short workout today?';

it('day 7, no workout ever: not offered', () => {
  expect(nudgeSentences('Marcus', row({ lastActiveOn: '2027-01-12' }, { day: 7, workout: false }), now)).not.toContain(WORKOUT);
});
it('day 9, logs food, no workout ever: still not offered', () => {
  expect(nudgeSentences('Marcus', row({ lastActiveOn: '2027-01-12' }), now)).not.toContain(WORKOUT);
});
it('the row is not on this phone: nothing is known, not offered', () => {
  expect(nudgeSentences('Marcus', undefined, now)).not.toContain(WORKOUT);
});
it('trained last week: offered', () => {
  expect(nudgeSentences('Marcus', row({ lastActiveOn: '2027-01-12', lastWorkoutOn: '2027-01-08' }), now)).toContain(WORKOUT);
});
