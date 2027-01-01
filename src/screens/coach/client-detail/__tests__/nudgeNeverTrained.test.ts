/**
 * "Ready for a short workout today?" is for a client who has trained before. Who never has may still wait for the
 * physician's OK ("Start once your physician gives you the OK."), or has no program: also after the first week, and
 * with a server that sends no first week.
 */
import { nudgeSentences } from '../nudgeWords';
import type { RosterClient } from '../../../../utils/coach/clientRoster';

const WORKOUT = 'Ready for a short workout today?';
const now = new Date(2027, 0, 5, 10, 0);
const client = (activity: object | null, extra: object = {}) => ({
  id: 'c1', firstName: 'Marcus', lastName: 'Webb', email: 'marcus@example.org', createdAt: '2026-12-20T09:00:00.000Z',
  readOn: '2027-01-05', firstWeek: null, activity, ...extra,
}) as unknown as RosterClient;

it.each([
  ['day 17, logs food, never trained', client({ lastActiveOn: '2027-01-04', checkInsToReview: null })],
  ['day 17, nothing logged yet', client({ lastActiveOn: null, checkInsToReview: null })],
  ['joined today, a server without a first week', client({ lastActiveOn: null, checkInsToReview: null }, { createdAt: '2027-01-05T08:00:00.000Z' })],
  ['the row is not loaded: nothing is known', undefined],
])('%s: no workout is offered', (_who, row) => {
  expect(nudgeSentences('Marcus', row, now)).not.toContain(WORKOUT);
});

it('has trained before, not today: the workout is offered', () => {
  expect(nudgeSentences('Marcus', client({ lastActiveOn: '2027-01-04', lastWorkoutOn: '2027-01-03', checkInsToReview: null }), now)).toContain(WORKOUT);
});
