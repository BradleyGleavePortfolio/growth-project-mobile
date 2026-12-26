/**
 * NEEDS-ANSWER-M: "Read, not answered" in the one rule behind the Needs you list, the Home's card and the short list,
 * and the server's map of who waits. The numbers are the points of the order. Done and Undo: needsAnswerM.test.tsx.
 */
import { needsAndSteady } from '../../../screens/coach/home-v11/useCoachHomeV11';
import { readWaiting, type WaitingByClient } from '../clientLookup';
import type { RosterClient } from '../clientRoster';
import { needsLead, needsYouAreas } from '../needsYou';

const NOW = new Date(2026, 11, 25, 12, 0);
const ago = (days: number) => new Date(2026, 11, 25 - days, 9, 0).toISOString();
const day = (days: number) => ago(days).slice(0, 10);
const person = (id: string, o: { quiet?: number; joined?: number; review?: number } = {}) => ({
  id, firstName: id, lastName: 'Lee', email: `${id}@example.com`, status: 'active', createdAt: ago(o.joined ?? 90),
  activity: { lastActiveOn: o.joined === undefined ? day(o.quiet ?? 0) : null, checkInsToReview: o.review ?? 0 },
}) as unknown as RosterClient;
const wait = (since: number, id = 'm1') => ({ since: ago(since), lastAt: ago(0), lastId: id });
const NOBODY = new Set<string>();
const areas = (people: RosterClient[], unread: Record<string, number>, waiting: WaitingByClient) =>
  needsYouAreas(needsAndSteady(people, unread, NOW, NOBODY, waiting).needs, unread, null, NOBODY, waiting);
const routine = (a: ReturnType<typeof areas>) => a.routine.map((r) => [r.client.id, r.reason.text, r.reason.action, r.reason.since ?? null, r.also ?? null]);

describe('the rule', () => {
  it('1: a client who was read and not answered stands in Routine with Reply and the time of the oldest message', () => {
    const a = areas([person('jordan'), person('sam')], {}, { jordan: wait(2) });
    expect(routine(a)).toEqual([['jordan', 'Read, not answered', 'reply', ago(2), null]]);
    expect([a.attention, a.routineCount, a.total]).toEqual([0, 1, 1]);
    expect(needsLead(a)).toMatchObject({ kind: 'client', row: { client: { id: 'jordan' }, reason: { text: 'Read, not answered' } } });
  });

  it('2: new messages lead, then the wait; a check-in as well is the tag, and one row counts once', () => {
    const waiting = { news: wait(1), checkin: wait(1), all: wait(1) };
    const a = areas([person('news'), person('checkin', { review: 1 }), person('all', { review: 2 })], { news: 3, all: 1 }, waiting);
    expect(routine(a).sort()).toEqual([
      ['all', '1 new message', 'reply', null, 'Also 2 check-ins to review'],
      ['checkin', 'Read, not answered', 'reply', ago(1), 'Also 1 check-in to review'],
      ['news', '3 new messages', 'reply', null, null], // no time and no Done: reading comes first
    ]);
    expect(a.total).toBe(3);
  });

  it('2: a client who is quiet or new and waits stands in Routine, not in Gone quiet or New this week', () => {
    const people = [person('quiet', { quiet: 8 }), person('new', { joined: 2 })];
    expect([areas(people, {}, {}).quiet.length, areas(people, {}, {}).fresh.length]).toEqual([1, 1]);
    const a = areas(people, {}, { quiet: wait(3), new: wait(1) });
    expect([a.quiet, a.fresh, a.routine.map((r) => r.client.id), a.total]).toEqual([[], [], ['quiet', 'new'], 2]);
  });

  it('3: who waits stands after the others, the longest wait first; the others keep their order', () => {
    const people = [person('w1'), person('b', { quiet: 1 }), person('w4', { review: 1 }), person('a', { quiet: 2, review: 1 }), person('w9')];
    const others = areas(people, { b: 1 }, {}).routine.map((r) => r.client.id).filter((id) => !id.startsWith('w'));
    const a = areas(people, { b: 1 }, { w1: wait(1), w4: wait(4), w9: wait(9) });
    expect(a.routine.map((r) => r.client.id)).toEqual([...others, 'w9', 'w4', 'w1']);
  });
});

describe('what the server sends', () => {
  const good = { count: 2, since: ago(2), last_at: ago(1), last_message_id: 'm7' };
  const read = (map: unknown) => readWaiting({ total: 0, by_client: {}, unanswered_by_client: map });

  it('1: names each client who waits', () => {
    expect(read({ jordan: good })).toEqual({ jordan: { since: good.since, lastAt: good.last_at, lastId: 'm7' } });
  });

  it.each([undefined, null, 'jordan', 7, true, [], [good]])('13: without the map, or with another shape (%j), nobody is named', (map) => {
    expect(read(map)).toEqual({});
  });
  it.each([undefined, null, 'x', []])('13: nor in an answer that is no object (%j)', (data) => {
    expect(readWaiting(data)).toEqual({});
  });

  it('13: one bad entry drops that entry only', () => {
    const bad = {
      a: null, b: 'm7', c: [], d: {}, e: { ...good, since: undefined }, f: { ...good, since: 'soon' }, g: { ...good, last_at: 7 },
      h: { ...good, last_at: '' }, i: { ...good, last_message_id: '' }, j: { ...good, last_message_id: 9 }, k: { ...good, count: 0 }, l: { ...good, count: '2' },
    };
    expect(Object.keys(read({ ...bad, jordan: good }))).toEqual(['jordan']);
  });
});
