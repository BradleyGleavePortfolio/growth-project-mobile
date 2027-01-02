/**
 * QUIET-ENDED-M: who wrote to the coach in the last three days is not quiet, though nothing was logged (`activity.last_message_at`).
 * "Last logged" stays true to the letter. A server that does not send it: every answer as before.
 */
import { needsAndSteady } from '../../../screens/coach/home-v11/useCoachHomeV11';
import { nudgeSentences } from '../../../screens/coach/client-detail/nudgeWords';
import { lookupReason, matchesLookupFilter } from '../clientLookup';
import { rosterActivityFromWire, rosterActivityLine, type RosterClient } from '../clientRoster';
import { needsYouAreas } from '../needsYou';

const NOW = new Date(2027, 0, 5, 10, 0);
const AWAY = 'Marcus, I have not seen you here in a while. How are you?';
const WAY = 'Is anything in the way? One line back is enough.';
/** Marcus as the list holds him: last logged on `logged`, last wrote `wrote` (ISO), or `undefined` from today's server. */
const marcus = (logged: string | null, wrote?: unknown) => ({
  id: 'c1', firstName: 'Marcus', lastName: 'Webb', email: 'marcus@example.org', status: 'active', createdAt: '2026-07-03T09:00:00.000Z',
  activity: rosterActivityFromWire({ last_active_on: logged, check_ins_to_review: 0, ...(wrote === undefined ? {} : { last_message_at: wrote }) }),
}) as unknown as RosterClient;
const at = (day: number, hour = 9) => new Date(2027, 0, day, hour, 0).toISOString();

const seen = (c: RosterClient) => ({
  goneQuiet: needsYouAreas(needsAndSteady([c], {}, NOW).needs, {}, null).quiet.length,
  nudge: lookupReason(c, {}, 'recent', NOW).action,
  chip: matchesLookupFilter(c, 'quiet', {}, NOW),
  first: nudgeSentences('Marcus', c, NOW)[0],
  line: rosterActivityLine(c, NOW).text,
});

it.each([
  ['wrote yesterday', '2026-12-24', at(4), 'Last logged 12 days ago'],
  ['wrote two days ago, just after midnight', '2026-12-24', at(3, 0), 'Last logged 12 days ago'],
  ['wrote today and has never logged', null, at(5), 'Joined Jul 3 · Nothing logged yet'],
])('%s: not quiet, no nudge, and the line says the same', (_case, logged, wrote, line) => {
  const c = marcus(logged, wrote);
  expect(seen(c)).toEqual({ goneQuiet: 0, nudge: null, chip: false, first: WAY, line });
  expect(lookupReason(c, {}, 'recent', NOW).ok).toBe(false); // no dot of "logged lately"
});

it.each([
  ['wrote three days ago', at(2)],
  ['never wrote', null],
  ["today's server, which does not say", undefined],
  ['no date', 'yesterday'],
  ['no text', 7],
])('%s: quiet, as before', (_case, wrote) => {
  expect(seen(marcus('2026-12-24', wrote))).toEqual({ goneQuiet: 1, nudge: 'nudge', chip: true, first: AWAY, line: 'Last logged 12 days ago' });
});
