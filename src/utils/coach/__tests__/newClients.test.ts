/** NEW-CLIENTS: who is stuck in the first seven days, in the coach's words, from the roster row's `first_week`. */
import { firstWeekFromWire, messagedWord, newClients, quietLine, readyMessage, stuckLine, type FirstWeek } from '../newClients';
import type { RosterClient } from '../clientRoster';

const week = (over: Partial<FirstWeek> = {}): FirstWeek => ({ day: 3, signedUp: true, plan: true, workout: true, meal: true, stuck: null, messagedOn: null, ...over });
const person = (id: string, firstName: string, firstWeek: FirstWeek | null | undefined, more: object = {}): RosterClient =>
  ({ id, firstName, lastName: 'Miles', email: `${id}@example.test`, status: 'active', role: 'client', firstWeek, ...more }) as unknown as RosterClient;

it('reads the server\'s row; an older server and a broken row name nobody, a mark it does not give stays unknown', () => {
  const wire = { day: 3, signed_up: true, plan: true, workout: false, meal: null, stuck: 'workout', messaged_on: '2027-01-05' };
  expect(firstWeekFromWire(wire)).toEqual({ day: 3, signedUp: true, plan: true, workout: false, meal: null, stuck: 'workout', messagedOn: '2027-01-05' });
  expect([undefined, null, 'x', { ...wire, day: 0 }, { ...wire, day: 8 }, { ...wire, day: '3' }].map(firstWeekFromWire)).toEqual([null, null, null, null, null, null]);
  expect(firstWeekFromWire({ day: 2, stuck: 'a word of a later server' })).toEqual({ day: 2, signedUp: null, plan: null, workout: null, meal: null, stuck: null, messagedOn: null });
});

it('the stuck stand first, the longest in front; the blocked and the archived are nowhere', () => {
  const g = newClients([
    person('a', 'Ana', week({ day: 3, stuck: 'meal' })), person('b', 'Ben', week({ day: 7, stuck: 'workout', messagedOn: '2027-01-06' })),
    person('c', 'Cleo', week({ day: 5, stuck: 'workout', messagedOn: '2027-01-02' })), person('d', 'Dee', week({ day: 1 })), person('e', 'Eli', week({ day: 6 })),
    person('f', 'Fay', null), person('g', 'Gus', undefined), person('h', 'Hal', week({ stuck: 'plan' })), person('i', 'Ida', week({ stuck: 'plan' }), { status: 'archived' }),
  ], new Set(['h']));
  expect([g.stuck.map((r) => r.client.id), g.quiet.map((r) => r.client.id), g.total]).toEqual([['b', 'c', 'a'], ['e', 'd'], 5]);
});

it('one reason in plain words, and a message that names the person and never the health questions', () => {
  const reasons = (['sign_up', 'plan', 'workout', 'meal'] as const).map((stuck) => stuckLine(week({ stuck })));
  expect(reasons).toEqual(['Sign-up not finished, day 3', 'No program yet, day 3', 'No workout done yet, day 3', 'No meal logged yet, day 3']);
  expect((['sign_up', 'workout', 'meal'] as const).map((stuck) => readyMessage(person('a', 'Jordan', null), stuck))).toEqual([
    'Hi Jordan, the questions in the app help me build your program. They take a few minutes, and your answers so far are kept. Is anything unclear?',
    'Hi Jordan, how is your first week going? Your first workout is ready in the app. Is anything in the way that I can help with?',
    'Hi Jordan, how is eating going this week? Log one meal today, any meal, and I can help you from there.',
  ]);
  expect(readyMessage(person('a', '', null), 'meal')).toMatch(/^Hi, how is eating going/);
  const at = new Date(2027, 0, 6, 9);
  expect([null, '2027-01-06', '2027-01-05', '2027-01-02'].map((messagedOn) => messagedWord(week({ messagedOn }), at))).toEqual([null, 'Messaged today', 'Messaged yesterday', 'Messaged Sat']);
  expect([quietLine(1), quietLine(6)]).toEqual(['1 new client is on the way.', '6 new clients are on their way.']);
});
