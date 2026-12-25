/** LO round 1, m#1277: the rule against an oracle of its own, and against main's own code when nobody waits. */
import { needsYouReason } from '../../../screens/coach/home-v11/blockList';
import { needsAndSteady } from '../../../screens/coach/home-v11/useCoachHomeV11';
import { lookupReason, readWaiting, type WaitingByClient } from '../clientLookup';
import type { RosterClient } from '../clientRoster';
import { needsYouAreas } from '../needsYou';
import * as mainLookup from './lo1277main/clientLookup';
import * as mainNeeds from './lo1277main/needsYou';

const NOW = new Date(2026, 11, 25, 12, 0);
const ago = (d: number, h = 9) => new Date(2026, 11, 25 - d, h, 0).toISOString();
let seed = 7;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const one = (i: number): RosterClient => ({
  id: `c${i}`, firstName: `F${rnd(30)}`, lastName: `L${i}`, email: `c${i}@example.com`, status: 'active', createdAt: ago(rnd(12) < 3 ? rnd(8) : 60),
  activity: rnd(8) === 0 ? null : { lastActiveOn: rnd(5) === 0 ? null : ago(rnd(20)).slice(0, 10), checkInsToReview: rnd(3) === 0 ? 1 + rnd(3) : 0, ...(rnd(4) === 0 ? { lastWorkoutOn: ago(rnd(3)).slice(0, 10) } : {}) },
}) as unknown as RosterClient;

it('an older server, or one where nobody waits: the reasons, the areas, the order and the numbers are main\'s, 400 rosters', () => {
  for (let t = 0; t < 400; t += 1) {
    const roster = Array.from({ length: 1 + rnd(40) }, (_, i) => one(i));
    const unread = Object.fromEntries(roster.filter(() => rnd(4) === 0).map((c) => [c.id, 1 + rnd(4)]));
    const blocked = new Set(roster.filter(() => rnd(9) === 0).map((c) => c.id));
    const waiting = readWaiting({ by_client: unread, ...(rnd(2) ? { unanswered_by_client: [null, [], 'x', {}, { c0: { count: 1 } }][rnd(5)] } : {}) });
    expect(waiting).toEqual({});
    for (const c of roster) for (const kind of ['needs', 'recent'] as const) expect(lookupReason(c, unread, kind, NOW, waiting)).toEqual(mainLookup.lookupReason(c, unread, kind, NOW));
    const mainRows = roster.map((client) => {
      const r = mainLookup.lookupReason(client, unread, 'needs', NOW);
      return { client, reason: r.action && r.action !== 'review' && blocked.has(client.id) ? { ...r, action: null } : r };
    }).filter((r) => r.reason.action !== null);
    const nowRows = roster.map((client) => ({ client, reason: needsYouReason(client, unread, blocked, NOW, waiting) })).filter((r) => r.reason.action !== null);
    expect(nowRows).toEqual(mainRows);
    expect(needsYouAreas(nowRows, unread, null, blocked, waiting)).toEqual(mainNeeds.needsYouAreas(mainRows as never, unread, null, blocked));
  }
});

it('with who waits: each client stands in one place, the numbers add up, and the order is new reasons first, then the longest wait, 400 rosters', () => {
  for (let t = 0; t < 400; t += 1) {
    const roster = Array.from({ length: 1 + rnd(45) }, (_, i) => one(i));
    const unread: Record<string, number> = {};
    const waiting: WaitingByClient = {};
    const blocked = new Set(roster.filter(() => rnd(9) === 0).map((c) => c.id));
    for (const c of roster) {
      if (rnd(4) === 0) unread[c.id] = 1 + rnd(4);
      if (!blocked.has(c.id) && (unread[c.id] || rnd(3) === 0)) waiting[c.id] = { since: ago(1 + rnd(30)), lastAt: ago(0), lastId: `m${c.id}` }; // useWaiting leaves the blocked out
    }
    const { needs, steady } = needsAndSteady(roster, unread, NOW, blocked, waiting);
    const a = needsYouAreas(needs, unread, null, blocked, waiting);
    expect([a.total, a.total + steady.count]).toEqual([needs.length, roster.length]);
    const place = (id: string) => ['quiet', 'fresh', 'routine'].filter((k) => (a[k as 'quiet'] as { client: RosterClient }[]).some((r) => r.client.id === id));
    for (const c of roster) {
      const out = blocked.has(c.id);
      const review = c.activity?.checkInsToReview ?? 0;
      const row = a.routine.find((r) => r.client.id === c.id);
      if (!out && unread[c.id]) expect([row?.reason.action, row?.reason.since, !!row?.also]).toEqual(['reply', undefined, review > 0]);
      else if (!out && waiting[c.id]) expect([row?.reason.text, row?.reason.since, !!row?.also]).toEqual(['Read, not answered', waiting[c.id].since, review > 0]);
      else if (review > 0) expect([row?.reason.action, row?.also]).toEqual(['review', undefined]);
      else expect(row).toBeUndefined();
      expect(place(c.id).length).toBeLessThanOrEqual(1);
      if (row) expect(place(c.id)).toEqual(['routine']);
    }
    const waits = a.routine.map((r) => r.reason.since ?? '');
    expect(waits).toEqual([...waits].sort((x, y) => (x && y ? Date.parse(x) - Date.parse(y) : x ? 1 : y ? -1 : 0)));
  }
});
