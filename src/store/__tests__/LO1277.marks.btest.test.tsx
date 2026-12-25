/** LO round 1, m#1277: Done, Undo, leaving, reads and sendings in every order, against a server that holds the truth. */
import { act, renderHook } from '@testing-library/react-native';

type Post = { client: string; id: string; ok: () => void; no: () => void; done: boolean; over: boolean; tap?: Tap };
type Tap = { id: string; at: number; undone: boolean; failed: boolean; answered?: number };
const mockPosts: Post[] = [];
let mockOnPost: (p: Post) => void = () => undefined;
jest.mock('../../services/api', () => ({
  coachApi: {
    markClientMessagesDone: (client: string, id: string) => new Promise<void>((yes, no) => { const p: Post = { client, id, ok: () => yes(), no: () => no(new Error('no signal')), done: false, over: false }; mockPosts.push(p); mockOnPost(p); }),
  },
}));
import { NOT_READ, markDone, nextInOrder, sendDone, undoDone, useWaiting, type WaitingRead } from '../doneMarksStore';
import { readWaiting } from '../../utils/coach/clientLookup';

const NOBODY = new Set<string>();
const IDS = ['a', 'b', 'c'];

async function run(seed: number, steps: number) {
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  mockPosts.length = 0;
  const coach = `coach-${seed}-${Math.random()}`;
  let t = Date.parse('2026-12-01T00:00:00Z');
  let n = 0;
  const server: Record<string, { msgs: { id: string; at: number; read: boolean }[]; answered: number; done: number }> = Object.fromEntries(IDS.map((id) => [id, { msgs: [], answered: 0, done: 0 }]));
  const snap = () => {
    const by_client: Record<string, number> = {}; const map: Record<string, object> = {};
    for (const id of IDS) {
      const s = server[id];
      const u = s.msgs.filter((m) => !m.read).length; if (u) by_client[id] = u;
      const w = s.msgs.filter((m) => m.at > Math.max(s.answered, s.done));
      if (w.length) map[id] = { count: w.length, since: new Date(w[0].at).toISOString(), last_at: new Date(w[w.length - 1].at).toISOString(), last_message_id: w[w.length - 1].id };
    }
    return { by_client, unanswered_by_client: map };
  };
  const reads: { began: number; data: ReturnType<typeof snap> | null; over: boolean }[] = [];
  let newest = 0;
  let read: WaitingRead = NOT_READ;
  let unread: Record<string, number> = {};
  const hook = await renderHook((p: { read: WaitingRead }) => useWaiting(coach, p.read, NOBODY), { initialProps: { read } });
  const shown = () => hook.result.current;
  const taps: Record<string, Tap | undefined> = {};
  const everTapped: Record<string, number> = {};
  const live = () => Object.entries(taps).filter(([, x]) => x && !x.undone);
  mockOnPost = (p) => { p.tap = taps[p.client]; expect([p.id, p.tap?.undone]).toEqual([p.tap?.id, false]); };
  const answerRead = async (r: (typeof reads)[number]) => {
    r.over = true;
    if (r.began < newest) return; // ClientLookupScreen.tsx:149
    newest = r.began; read = { map: readWaiting(r.data), began: r.began }; unread = r.data!.by_client;
    await hook.rerender({ read });
  };
  const check = () => {
    for (const id of IDS) {
      const w = read.map[id];
      const [a, b] = [!!shown().waiting[id], !!shown().undo[id]];
      expect(a && b).toBe(false);
      if (!w) { expect([a, b]).toEqual([false, false]); continue; }
      if (Date.parse(w.lastAt) > (everTapped[id] ?? 0)) expect([id, a]).toEqual([id, true]); // nobody is lost: a newer message always stands
      const tap = taps[id];
      if (tap && tap.id === w.lastId && !tap.undone && !tap.failed && (tap.answered === undefined || read.began < tap.answered)) expect([id, a]).toEqual([id, false]); // marked: not back by itself
      if (tap?.undone || tap?.failed) if (w.lastId === tap.id) expect([id, a]).toEqual([id, true]); // taken back or refused: on the list
    }
  };
  for (let i = 0; i < steps; i += 1) {
    t += 60_000;
    const id = IDS[rnd(3)];
    const s = server[id];
    switch (rnd(13)) {
      case 0: case 1: s.msgs.push({ id: `m${++n}`, at: t, read: false }); break;
      case 2: case 3: s.msgs.forEach((m) => { m.read = true; }); break;
      case 4: if (rnd(3) === 0) s.answered = t; break;
      case 5: case 6: {
        const w = shown().waiting[id];
        if (!w || unread[id]) break;
        const before = mockPosts.length;
        taps[id] = { id: w.lastId, at: Date.parse(w.lastAt), undone: false, failed: false };
        everTapped[id] = Math.max(everTapped[id] ?? 0, Date.parse(w.lastAt));
        await act(async () => markDone(coach, id, w));
        expect([mockPosts.length, !!shown().undo[id], !!shown().waiting[id]]).toEqual([before, true, false]);
        break;
      }
      case 7: if (shown().undo[id]) { const before = mockPosts.length; taps[id]!.undone = true; await act(async () => undoDone(coach, id)); expect([mockPosts.length, !!shown().waiting[id]]).toEqual([before, true]); } break;
      case 8: {
        const due = live().filter(([c, x]) => !mockPosts.some((p) => p.tap === x) && c).length;
        const before = mockPosts.length;
        await act(async () => sendDone(coach));
        expect(mockPosts.length - before).toBe(due); // each once, and only those that stand
        expect(Object.keys(shown().undo)).toEqual([]);
        break;
      }
      case 9: { const open = mockPosts.filter((x) => !x.over); const p = open[rnd(open.length || 1)]; if (!p) break; if (!p.done) { const m = server[p.client].msgs.find((x) => x.id === p.id)!; server[p.client].done = Math.max(server[p.client].done, m.at); p.done = true; } break; }
      case 10: {
        const open = mockPosts.filter((x) => !x.over); const p = open[rnd(open.length || 1)]; if (!p) break;
        p.over = true;
        if (p.done && rnd(5)) { await act(async () => p.ok()); if (taps[p.client] === p.tap) p.tap!.answered = nextInOrder(); }
        else { await act(async () => p.no()); if (taps[p.client] === p.tap) p.tap!.failed = true; }
        break;
      }
      case 11: reads.push({ began: nextInOrder(), data: null, over: false }); break;
      default: {
        const open = reads.filter((r) => !r.over); const r = open[rnd(open.length || 1)]; if (!r) break;
        if (!r.data) r.data = snap(); else if (rnd(6)) await answerRead(r); else r.over = true;
      }
    }
    check();
  }
  // The coach leaves, all that is on its way lands, and the next look asks again.
  await act(async () => sendDone(coach));
  for (const p of mockPosts.filter((x) => !x.over)) { if (!p.done) { const m = server[p.client].msgs.find((x) => x.id === p.id)!; server[p.client].done = Math.max(server[p.client].done, m.at); } p.over = true; await act(async () => p.ok()); }
  const last = { began: nextInOrder(), data: snap(), over: false };
  await answerRead(last);
  expect(Object.keys(shown().waiting).sort()).toEqual(Object.keys(last.data.unanswered_by_client).sort());
  expect(shown().undo).toEqual({});
  await hook.unmount();
  return mockPosts.length;
}

it('240 walks of 70 steps: nobody is lost, nothing goes out before the coach leaves, each mark goes once, and the server has the last word', async () => {
  let sent = 0;
  for (let i = 1; i <= 240; i += 1) sent += await run(i * 7919, 70);
  expect(sent).toBeGreaterThan(200); // the walks did send
}, 240_000);
