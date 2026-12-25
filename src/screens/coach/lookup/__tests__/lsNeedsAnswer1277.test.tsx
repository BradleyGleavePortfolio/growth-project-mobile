/**
 * LS round 1 on growth-project-mobile#1277: lose a client. The list and the Home on the real wire (GET and POST stood in
 * for), beside a small server that knows who waits. Reads and sendings are answered in any order, early, late or never.
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';

const mockGet = jest.fn();
const mockPost = jest.fn();
let mockMe: { id: string; role: string } | null = null;
let mockBlocked: string[] = [];
let mockHomeOpen = false;
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useIsFocused: () => mockHomeOpen, useFocusEffect: () => undefined, useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../services/api', () => {
  const real = jest.requireActual('../../../../services/api');
  Object.assign(real.default, { get: (url: string) => mockGet(url), post: (url: string, body: unknown) => mockPost(url, body) });
  return real;
});
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockMe }));
jest.mock('../../../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => 0 }));
jest.mock('../../../../hooks/usePendingAiDrafts', () => ({ usePendingAiDrafts: () => ({ data: { drafts: [] }, isError: false, refetch: jest.fn() }) }));
jest.mock('../../command-center/coachHomeSources', () => ({
  readOpenAlerts: async () => [],
  coachHomeSources: { actionQueue: async () => [], atRisk: async () => [], ltv: async () => null, nextPayout: async () => null, monthSoFar: async () => ({ totals: { netCents: 0 } }) },
}));
jest.mock('../../home-v11/blockList', () => ({
  needsYouReason: jest.requireActual('../../home-v11/blockList').needsYouReason,
  useCoachBlockList: () => ({ blockedIds: mockBlocked, known: true }),
}));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), lightImpact: jest.fn() } }));
jest.mock('../../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../ClientPeekSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('../../client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../../../../ui', () => ({ Overline: jest.requireActual('react-native').Text, useScreenInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import ClientLookupScreen from '../ClientLookupScreen';
import { useCoachStore } from '../../../../store/coachStore';
import { needsYouSentence } from '../../../../utils/coach/clientLookup';
import { coachHomeSources } from '../../command-center/coachHomeSources';
import { useCoachHomeV11 } from '../../home-v11/useCoachHomeV11';

jest.setTimeout(900_000);
const SEEDS = Number(process.env.LS_SEEDS ?? 150);
const STEPS = 45;

type ViewName = 'needs' | 'all';
const REAL = () => new Date().getTime(); // not Date.now, which runs ahead here
const iso = (daysAgo: number) => new Date(REAL() - daysAgo * 86_400_000).toISOString();
const day = (daysAgo: number) => { const d = new Date(REAL() - daysAgo * 86_400_000); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
interface Wire { count: number; since: string; last_at: string; last_message_id: string }
interface Answer { by_client: Record<string, number>; unanswered_by_client?: Record<string, Wire> }

const heard: Record<string, Set<() => void>> = {};
const on = (where: string) => (event: string, run: () => void) => { const key = `${where} ${event}`; (heard[key] ??= new Set()).add(run); return () => { heard[key].delete(run); }; };
const tell = (key: string) => act(async () => { [...(heard[key] ?? [])].forEach((run) => run()); });
const parent = { navigate: jest.fn(), addListener: on('tab') };
const nav = { navigate: jest.fn(), setParams: jest.fn(), isFocused: () => true, addListener: on('page'), getParent: () => parent } as never;
const overview = async () => ({ overview: { roster_count: 1 }, home: null, source: 'legacy' }) as never;
function Home() {
  const { areas } = useCoachHomeV11(coachHomeSources, overview).data;
  return <Text testID="home">{JSON.stringify([areas.total, areas.attention, areas.routineCount])}</Text>;
}
const page = (view: ViewName) => <><ClientLookupScreen navigation={nav} route={{ params: view === 'needs' ? { view } : {} } as never} /><Home /></>;

let v: RenderResult;
let people: object[] = [];
let clock = 0;
let coach = 0;
const home = () => JSON.parse(v.getByTestId('home').props.children as string) as number[];
const title = () => v.getByTestId('needs-title').props.children as string;
const label = (id: string) => (v.queryByTestId(id)?.props.accessibilityLabel ?? null) as string | null;
const rows = () => v.queryAllByTestId(/^needs-row-/).map((r) => (r.props.testID as string).slice(10));
const press = async (id: string) => { clock += 5_000; await fireEvent.press(v.getByTestId(id)); };

// ---- the reads and sendings on their way ----
type Pending =
  | { kind: 'get'; by: 'list' | 'home'; began: number; snap?: Answer; send: (x: unknown) => void; fail: (e: unknown) => void }
  | { kind: 'post'; client: string; message: string; code?: number; send: (x: unknown) => void; fail: (e: unknown) => void };
let pending: Pending[] = [];
let lastGet: Extract<Pending, { kind: 'get' }> | null = null;
let tick = 0;
let auto: (() => Answer) | null = null; // set: every read is answered at once

beforeEach(() => {
  jest.clearAllMocks();
  useCoachStore.getState().reset();
  for (const key of Object.keys(heard)) delete heard[key];
  coach += 1;
  [mockMe, mockBlocked, mockHomeOpen] = [{ id: `ls-coach-${coach}`, role: 'coach' }, [], false];
  [pending, lastGet, auto] = [[], null, null];
  const now = Date.now;
  jest.spyOn(Date, 'now').mockImplementation(() => now() + clock);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, run: (s: string) => void) => {
    const off = on('app')('background', () => run('background'));
    return { remove: off };
  }) as never);
  mockGet.mockImplementation((url: string) => {
    if (url === '/coach/messages/unread-count') {
      if (auto) return Promise.resolve({ data: { total: 0, ...auto() } });
      return new Promise((send, fail) => { lastGet = { kind: 'get', by: 'home', began: ++tick, send, fail }; pending.push(lastGet); });
    }
    // The list asks for the archived ones in the same breath, right after its unread read; the Home does not.
    if (url.startsWith('/coach/clients') && url.includes('archived')) { if (lastGet) lastGet.by = 'list'; lastGet = null; return Promise.resolve({ data: [] }); }
    return Promise.resolve({ data: url.startsWith('/coach/clients') ? people : [] });
  });
  mockPost.mockImplementation((url: string, body: { up_to_message_id: string }) => new Promise((send, fail) => {
    pending.push({ kind: 'post', client: url.split('/')[3], message: body.up_to_message_id, send, fail });
  }));
});
afterEach(() => jest.restoreAllMocks());
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await new Promise((done) => setTimeout(done, 0)); });

// ---- a server that knows who waits, as src/messaging/unanswered.ts has it ----
class Server {
  threads: Record<string, { id: string; at: number; read: boolean }[]> = {};
  upTo: Record<string, number> = {}; // the later of the last answer and the last Done
  done: Record<string, number> = {};
  n = 0;
  now = REAL() - 86_400_000;
  constructor(ids: string[]) { for (const id of ids) [this.threads[id], this.upTo[id], this.done[id]] = [[], 0, 0]; }
  write(c: string) { this.now += 1000; this.n += 1; this.threads[c].push({ id: `m${this.n}`, at: this.now, read: false }); }
  read(c: string) { this.threads[c].forEach((m) => { m.read = true; }); }
  /** The client takes the newest one back. */
  unsend(c: string) { this.threads[c].pop(); }
  answer(c: string) { this.now += 1000; this.upTo[c] = this.now; this.read(c); }
  mark(c: string, id: string): number {
    const m = this.threads[c].find((x) => x.id === id);
    if (!m) return 404;
    this.done[c] = Math.max(this.done[c], m.at);
    this.upTo[c] = Math.max(this.upTo[c], m.at);
    return 201;
  }
  say(): Answer {
    const out: Required<Answer> = { by_client: {}, unanswered_by_client: {} };
    for (const [c, all] of Object.entries(this.threads)) {
      const unread = all.filter((m) => !m.read).length;
      if (unread) out.by_client[c] = unread;
      const open = all.filter((m) => m.at > this.upTo[c]);
      if (open.length) out.unanswered_by_client[c] = { count: open.length, since: new Date(open[0].at).toISOString(), last_at: new Date(open[open.length - 1].at).toISOString(), last_message_id: open[open.length - 1].id };
    }
    return out;
  }
}
const dice = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

interface Mark { id: string; at: number; sent: boolean; ok?: number }

async function walk(seed: number): Promise<string[]> {
  const r = dice(seed);
  const pick = <T,>(all: T[]): T => all[Math.floor(r() * all.length)];
  const ids = ['ana', 'jordan', 'cy', 'sam'];
  people = ids.map((id) => ({ id, name: `${id} Fox`, email: `${id}@example.com`, role: 'student', created_at: iso(90), activity: { shared: true, last_active_on: day(0), check_ins_to_review: id === 'cy' ? 1 : 0 } }));
  const server = new Server(ids);
  for (const id of ids) { server.write(id); if (r() < 0.7) server.read(id); }
  const story: string[] = [];
  const wrong: string[] = [];
  const marks: Record<string, Mark> = {};
  const intended: Record<string, number> = Object.fromEntries(ids.map((c) => [c, 0])); // the newest message a coach said Done to, and did not take back
  let listShown: { began: number; snap: Answer } | null = null;
  let homeShown: { began: number; snap: Answer } | null = null;
  let homeAsked = 0;
  let listErrs = false;
  let away = false;
  let posts = 0;
  const say = (what: string) => { if (wrong.length < 3) wrong.push(`seed ${seed}: ${what}\n      ${story.slice(-14).join(' > ')}`); };

  const holds = (c: string, w: Wire, began: number) => {
    const m = marks[c];
    return !!m && Date.parse(w.last_at) <= m.at && (m.ok === undefined || began < m.ok);
  };
  const count = (shown: { began: number; snap: Answer } | null) => ids.filter((c) => {
    if (c === 'cy') return true;
    const w = shown?.snap.unanswered_by_client?.[c];
    return (shown?.snap.by_client[c] ?? 0) > 0 || (!!w && !holds(c, w, shown?.began ?? 0));
  }).length;

  const look = () => {
    const sentNow = mockPost.mock.calls.length;
    if (sentNow !== posts) say(`${sentNow - posts} sendings nobody asked for`);
    posts = sentNow;
    if (homeShown && home()[0] !== count(homeShown)) say(`Home says ${home()[0]}, ${count(homeShown)} wait`);
    if (!away && !listErrs && v.queryByTestId('needs-error')) say('the list says it did not load, and it did');
    if (away || listErrs || !listShown || v.queryByTestId('needs-loading') || v.queryByTestId('needs-error')) return;
    if (title() !== `Needs you, ${count(listShown)}`) say(`the list says ${title()}, ${count(listShown)} wait`);
    for (const c of ids) {
      const w = listShown.snap.unanswered_by_client?.[c];
      const news = listShown.snap.by_client[c] ?? 0;
      const row = label(`needs-row-${c}`);
      const button = label(`needs-done-${c}`);
      const held = !!w && holds(c, w, listShown.began);
      if (news) { if (!row?.includes('new message') || button) say(`${c} has new messages, the row says ${row} ${button}`); continue; }
      if (w && !held && (!row?.includes('Read, not answered') || !button?.startsWith('Done'))) say(`${c} waits and is lost: ${row} ${button}`);
      if (w && held && marks[c].sent && (row?.includes('answer') || button)) say(`${c} was sent and still stands: ${row} ${button}`);
      if (w && held && !marks[c].sent && (!row?.includes('No answer needed.') || !button?.startsWith('Undo'))) say(`${c} was marked, the row says ${row} ${button}`);
    }
  };
  const serve = (p: Pending) => {
    if (p.kind === 'get') p.snap ??= server.say();
    else p.code ??= server.mark(p.client, p.message);
  };
  const land = async (p: Pending, how: 'ok' | 'fails') => {
    pending = pending.filter((x) => x !== p);
    if (p.kind === 'get') {
      if (how === 'fails') {
        if (p.by === 'list' && p.began >= (listShown?.began ?? 0)) listErrs = true;
        await act(async () => p.fail(new Error('Network Error')));
        return;
      }
      serve(p);
      const shown = { began: p.began, snap: p.snap as Answer };
      if (p.by === 'list' && p.began > (listShown?.began ?? 0)) { listShown = shown; listErrs = false; }
      if (p.by === 'home' && p.began === homeAsked) homeShown = shown;
      await act(async () => p.send({ data: { total: 0, ...shown.snap } }));
      return;
    }
    if (how === 'ok') serve(p);
    const m = marks[p.client];
    const mine = m && m.sent && m.id === p.message ? m : null;
    if (how === 'ok' && p.code === 201) { if (mine && mine.ok === undefined) mine.ok = ++tick; await act(async () => p.send({ data: { unanswered: null } })); } else { if (mine && mine.ok === undefined) delete marks[p.client]; await act(async () => p.fail(new Error('Network Error'))); }
  };
  const leaves = async (how: () => Promise<unknown>) => {
    const due = Object.entries(marks).filter(([, m]) => !m.sent).map(([c, m]) => `${c} ${m.id}`).sort();
    for (const c of Object.keys(marks)) marks[c].sent = true;
    await how();
    const went = mockPost.mock.calls.slice(posts).map(([url, body]) => `${(url as string).split('/')[3]} ${(body as { up_to_message_id: string }).up_to_message_id}`).sort();
    if (JSON.stringify(went) !== JSON.stringify(due)) say(`sent ${JSON.stringify(went)}, due ${JSON.stringify(due)}`);
    posts = mockPost.mock.calls.length;
  };
  const askHome = async (open: boolean) => { mockHomeOpen = open; await v.rerender(page('needs')); for (const p of pending) if (p.kind === 'get' && p.by === 'home') homeAsked = Math.max(homeAsked, p.began); };
  const leave = async () => { await leaves(() => tell('page blur')); away = true; await askHome(true); };
  const back = async () => { away = false; await askHome(false); await tell('page focus'); };

  v = await render(page('needs'));
  await tell('page focus'); // the mount's own
  await settle();
  for (const p of pending) if (p.kind === 'get' && p.by === 'home') homeAsked = p.began;

  for (let step = 0; step < STEPS && !wrong.length; step += 1) {
    const x = r();
    const c = pick(ids);
    if (x < 0.1) { story.push(`${c} writes`); server.write(c); } else if (x < 0.2) { story.push(`${c} is read`); server.read(c); } else if (x < 0.23) { story.push(`${c} is answered`); server.answer(c); } else if (x < 0.25) { story.push(`${c} takes one back`); server.unsend(c); } else if (x < 0.44 && !away) {
      const buttons = v.queryAllByTestId(/^needs-done-/).map((b) => (b.props.testID as string).slice(11));
      if (!buttons.length) continue;
      const who = pick(buttons);
      const undo = label(`needs-done-${who}`)?.startsWith('Undo');
      const w = listShown?.snap.unanswered_by_client?.[who];
      story.push(`${undo ? 'Undo' : 'Done'} ${who} ${w?.last_message_id}`);
      await press(`needs-done-${who}`);
      if (undo) delete marks[who]; else if (w) marks[who] = { id: w.last_message_id, at: Date.parse(w.last_at), sent: false };
    } else if (x < 0.52 && !away) { story.push('leaves'); await leave(); } else if (x < 0.62 && away) { story.push('comes back'); await back(); } else if (x < 0.66 && !away) {
      story.push('pulls');
      const pull = v.queryByTestId('needs-list')?.props.refreshControl.props.onRefresh as (() => void) | undefined;
      if (pull) await leaves(() => act(async () => { pull(); }));
    } else if (x < 0.69) { story.push('background'); await leaves(() => tell('app background')); } else if (x < 0.8 && pending.length) { const p = pick(pending); story.push(`server takes ${p.kind} ${p.kind === 'get' ? `${p.by} ${p.began}` : `${p.client} ${p.message}`}`); serve(p); } else if (pending.length) {
      const p = pick(pending);
      const how = r() < 0.15 ? 'fails' : 'ok';
      story.push(`${p.kind} ${p.kind === 'get' ? `${p.by} ${p.began}` : `${p.client} ${p.message}`} ${how}`);
      await land(p, how);
    }
    for (const [who, m] of Object.entries(marks)) if (m.sent) intended[who] = Math.max(intended[who], m.at);
    look();
  }
  // The end: everything is answered, the coach leaves and comes back twice. The list and the Home say what the server knows.
  const drain = async () => { for (let i = 0; i < 3; i += 1) { await settle(); while (pending.length) await land(pending[0], 'ok'); } };
  if (!wrong.length) {
    story.push('END');
    if (away) await back();
    await drain(); await leave(); await drain(); await back(); await drain();
    const truth = server.say();
    const due = ids.filter((id) => id === 'cy' || truth.by_client[id] || truth.unanswered_by_client?.[id]).sort();
    if (JSON.stringify(rows().sort()) !== JSON.stringify(due)) say(`at the end the list has ${rows()}, the server ${due}`);
    if (v.queryAllByText('Undo').length) say('at the end an Undo stands');
    await leave(); await drain();
    if (home()[0] !== due.length) say(`at the end the Home says ${home()[0]}, the server ${due.length}`);
    for (const c of ids) if (server.done[c] > Math.max(intended[c], marks[c]?.at ?? 0)) say(`${c}: the server was told more than the coach said`);
  }
  const before = mockPost.mock.calls.length;
  await v.unmount();
  if (mockPost.mock.calls.length !== before) say('sent when the page was thrown away');
  return wrong;
}

it('LS 5: reads and sendings in any order: no client is lost, none comes back, each mark goes out once with its own message, and the Home says the same', async () => {
  const wrong: string[] = [];
  let sent = 0;
  for (let seed = 1; seed <= SEEDS && wrong.length < 3; seed += 1) {
    coach += 1;
    mockMe = { id: `ls-coach-${coach}`, role: 'coach' };
    useCoachStore.getState().reset();
    for (const key of Object.keys(heard)) delete heard[key];
    [pending, lastGet, mockHomeOpen] = [[], null, false];
    mockPost.mockClear();
    wrong.push(...await walk(seed));
    sent += mockPost.mock.calls.length;
  }
  expect(wrong.join('\n')).toBe('');
  expect(sent).toBeGreaterThan(SEEDS / 2); // the walk did send marks
});

// ---- who stands where: every pair of reasons ----
interface Kind { id: string; name: string; news: boolean; waits: boolean; review: boolean; blocked: boolean; life: 'steady' | 'quiet' | 'new' }
const KINDS: Kind[] = [];
for (const news of [false, true]) for (const waits of [false, true]) for (const review of [false, true]) for (const blocked of [false, true]) for (const life of ['steady', 'quiet', 'new'] as const) {
  const id = [news ? 'news' : '', waits ? 'waits' : '', review ? 'review' : '', blocked ? 'blocked' : '', life].filter(Boolean).join('-');
  KINDS.push({ id, name: `${id} Fox`, news, waits, review, blocked, life });
}
const roster = (kinds: Kind[]) => kinds.map((k) => ({
  id: k.id, name: k.name, email: `${k.id}@example.com`, role: 'student', created_at: iso(k.life === 'new' ? 2 : 90),
  activity: { shared: true, last_active_on: k.life === 'new' ? null : day(k.life === 'quiet' ? 8 : 0), check_ins_to_review: k.review ? 1 : 0 },
}));
const answerFor = (kinds: Kind[], map = true): Answer => ({
  by_client: Object.fromEntries(kinds.filter((k) => k.news).map((k) => [k.id, 1])),
  ...(map && { unanswered_by_client: Object.fromEntries(kinds.filter((k) => k.waits).map((k) => [k.id, { count: 1, since: iso(3), last_at: iso(2), last_message_id: `m-${k.id}` }])) }),
});
/** From the order's words alone: [half, the words, the tag, the first button, Done]. */
const place = (k: Kind, waits = k.waits): [half: 'attention' | 'routine', words: string, tag: boolean, button: string, done: boolean] | null => {
  const lead = k.blocked ? null : k.news ? '1 new message' : waits ? 'Read, not answered' : null;
  if (k.review) return lead ? ['routine', lead, true, 'Reply', lead.startsWith('Read')] : ['routine', '1 check-in to review', false, 'Review', false];
  if (lead) return ['routine', lead, false, 'Reply', lead.startsWith('Read')];
  if (k.blocked || k.life === 'steady') return null;
  return k.life === 'quiet' ? ['attention', 'Last logged 8 days ago', false, 'Nudge', false] : ['attention', 'New', false, 'Say hello', false];
};
const openAll = async (kinds: Kind[], view: ViewName, map = true) => {
  people = roster(kinds);
  mockBlocked = kinds.filter((k) => k.blocked).map((k) => k.id);
  auto = () => answerFor(kinds, map);
  v = await render(page(view));
  await tell('page focus');
  await settle();
};
const numbers = (kinds: Kind[], waits: (k: Kind) => boolean) => {
  const at = kinds.map((k) => place(k, waits(k))).filter((x) => x !== null);
  const attention = at.filter((x) => x[0] === 'attention').length;
  return { total: at.length, attention, routine: at.length - attention };
};
const checkNumbers = (kinds: Kind[], waits: (k: Kind) => boolean) => {
  const n = numbers(kinds, waits);
  expect([title(), label('needs-switch-attention'), label('needs-switch-routine'), home()]).toEqual([
    `Needs you, ${n.total}`, `Attention, ${n.attention} ${n.attention === 1 ? 'item' : 'items'}`, `Routine, ${n.routine} ${n.routine === 1 ? 'item' : 'items'}`, [n.total, n.attention, n.routine],
  ]);
};

it.each([['with the map', true], ['an older server', false]])('LS 2: every pair of reasons stands where the order says, on the list and in the numbers of title, switch and Home (%s)', async (_name, map) => {
  await openAll(KINDS, 'needs', map);
  const waits = (k: Kind) => k.waits && map;
  checkNumbers(KINDS, waits);
  for (const half of ['attention', 'routine'] as const) {
    await press(`needs-switch-${half}`);
    const due = KINDS.filter((k) => place(k, waits(k))?.[0] === half);
    expect(rows().sort()).toEqual(due.map((k) => k.id).sort());
    for (const k of due) {
      const [, words, tag, button, done] = place(k, waits(k))!;
      const said = label(`needs-row-${k.id}`) as string;
      expect([k.id, said.includes(words), said.includes('Also 1 check-in to review'), label(`needs-act-${k.id}`), label(`needs-done-${k.id}`)])
        .toEqual([k.id, true, tag, `${button}, ${k.name}`, done ? `Done, ${k.name}. No answer needed.` : null]);
    }
  }
  expect(mockPost).not.toHaveBeenCalled();
});

it('LS 2: Done on each who waits, one after the other: list and Home say the same number at every tap, and Undo puts each back', async () => {
  await openAll(KINDS, 'needs');
  await press('needs-switch-routine');
  const marked = new Set<string>();
  const due = KINDS.filter((k) => place(k)?.[4]);
  expect(due.length).toBe(6); // steady, quiet and new, each with and without a check-in
  const stood = rows();
  for (const k of due) { await press(`needs-done-${k.id}`); marked.add(k.id); checkNumbers(KINDS, (x) => x.waits && !marked.has(x.id)); expect([k.id, rows(), label(`needs-act-${k.id}`), label(`needs-done-${k.id}`)]).toEqual([k.id, stood, null, `Undo, ${k.name}`]); }
  for (const k of due.slice(0, 3)) { await press(`needs-done-${k.id}`); marked.delete(k.id); checkNumbers(KINDS, (x) => x.waits && !marked.has(x.id)); }
  expect(mockPost).not.toHaveBeenCalled();
  await tell('page blur');
  expect(mockPost.mock.calls).toEqual(due.slice(3).map((k) => [`/coach/clients/${k.id}/messages/done`, { up_to_message_id: `m-${k.id}` }]));
});

it('LS 2: the short list names the same clients as Needs you, a check-in first, and never offers Done', async () => {
  for (let from = 0; from < KINDS.length; from += 12) {
    const some = KINDS.slice(from, from + 12);
    mockMe = { id: `ls-short-${from}`, role: 'coach' };
    useCoachStore.getState().reset();
    await openAll(some, 'all');
    const n = numbers(some, (k) => k.waits).total;
    expect([v.getByTestId('lookup-sentence').props.children, home()[0]]).toEqual([needsYouSentence(n, some.length - n), n]);
    for (const k of some) {
      const p = place(k);
      const words = k.review ? '1 check-in to review' : p?.[1] ?? '';
      const button = k.review ? 'Review' : p?.[3];
      expect([k.id, label(`lookup-row-${k.id}`)?.includes(words), label(`lookup-act-${k.id}`)]).toEqual([k.id, true, button ? `${button}, ${k.name}` : null]);
    }
    expect(v.queryByText('Done')).toBeNull();
    await v.unmount();
  }
});

it('LS 5: the answer to an older mark, when it comes good, does not take a newer mark for sent', async () => {
  const one: Kind = { id: 'jordan', name: 'Jordan Lee', news: false, waits: true, review: false, blocked: false, life: 'steady' };
  await openAll([one], 'needs');
  await press('needs-done-jordan');
  await tell('page blur');
  auto = () => ({ by_client: {}, unanswered_by_client: { jordan: { count: 2, since: iso(3), last_at: iso(1), last_message_id: 'm-newer' } } });
  await tell('page focus');
  await settle();
  await press('needs-done-jordan'); // the newer message needs no answer either
  const first = pending.find((p) => p.kind === 'post') as Pending;
  await act(async () => first.send({ data: { unanswered: { count: 1, since: iso(1), last_at: iso(1), last_message_id: 'm-newer' } } }));
  expect(label('needs-done-jordan')).toBe('Undo, Jordan Lee');
  await tell('page blur');
  expect(mockPost.mock.calls.map((c) => c[1])).toEqual([{ up_to_message_id: 'm-jordan' }, { up_to_message_id: 'm-newer' }]);
});

it('LS 5: a newer message in the same millisecond is a newer message', async () => {
  const one: Kind = { id: 'jordan', name: 'Jordan Lee', news: false, waits: true, review: false, blocked: false, life: 'steady' };
  const when = iso(2);
  await openAll([one], 'needs');
  const names = (id: string) => { auto = () => ({ by_client: {}, unanswered_by_client: { jordan: { count: 1, since: when, last_at: when, last_message_id: id } } }); };
  const again = async () => { await tell('page focus'); await settle(); };
  names('m-a'); await again();
  await press('needs-done-jordan');
  await tell('page blur');
  names('m-b'); await again();
  expect([title(), label('needs-done-jordan')]).toEqual(['Needs you, 1', 'Done, Jordan Lee. No answer needed.']);
});

it('LS 6: signed out with a mark open and one on its way, another coach signs in, then the first again', async () => {
  const two: Kind[] = ['ana', 'jordan'].map((id) => ({ id, name: `${id} Lee`, news: false, waits: true, review: false, blocked: false, life: 'steady' }));
  const first = mockMe;
  await openAll(two, 'needs');
  await press('needs-done-ana');
  await tell('page blur'); // on its way
  await tell('page focus');
  await settle();
  await press('needs-done-jordan'); // open
  await v.unmount();
  mockPost.mockClear();
  mockMe = { id: `${first?.id}-next`, role: 'coach' };
  useCoachStore.getState().reset();
  await openAll(two, 'needs');
  expect([title(), home()[0], label('needs-done-ana'), label('needs-done-jordan')]).toEqual(['Needs you, 2', 2, 'Done, ana Lee. No answer needed.', 'Done, jordan Lee. No answer needed.']);
  for (const way of ['page blur', 'app background']) await tell(way);
  expect(mockPost).not.toHaveBeenCalled();
  await v.unmount();
  mockMe = first;
  useCoachStore.getState().reset();
  await openAll(two, 'needs');
  expect([title(), label('needs-done-jordan')]).toEqual(['Needs you, 1', 'Done, jordan Lee. No answer needed.']); // ana's is still on its way, jordan's was never sent
  await tell('page blur');
  expect(mockPost).not.toHaveBeenCalled();
});
