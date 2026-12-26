import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, Text, View } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { act, configure, fireEvent, render, screen, within } from '@testing-library/react-native';

configure({ defaultIncludeHiddenElements: true }); // a page under another one is still asked what it holds

const mockFlags: Record<string, boolean> = {
  clientCalendar: true, communityTab: true, communityEvents: true, coachCommunity: true, coachTabsV2: true,
  coachBrief: true, coachBriefGate: false, mwbPrograms: true, teamMode: true, clientTutorial: false,
  clientTimelineV2: false, romanChat: false,
};
const mockUser = { id: 'coach-1', role: 'coach', profile: {} };
const mockGet = jest.fn();
const mockPost = jest.fn();

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => '#000000' }) }),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
  coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }), getClients: async () => ({ data: [] }) },
}));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('../../components/coach/ai-builder/useAiBuilder', () => ({ fireAiHaptic: jest.fn() }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 0 }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (s: unknown) => s }));

/** A client's file: the real Coach AI section of the client the route names. */
function mockFile({ route }: { route: { params: { clientId: string; clientName: string } } }) {
  const Section = require('../../components/coach/CoachAiSection').default;
  const { clientId, clientName } = route.params;
  // as ClientDetailScreen: a file for each client (key), and the name of the profile when the route brings none
  const names: Record<string, string> = { '11111111-1111-4111-8111-111111111111': 'Avery Stone', '22222222-2222-4222-8222-222222222222': 'Blake Moss' };
  return <View key={clientId} testID={`file-${clientId}`}><Section clientId={clientId} clientName={clientName || names[clientId]} /></View>;
}
const REAL = ['../screens/coach/AIWorkoutDraftScreen', '../screens/coach/ClientInsightScreen'];
{
  const source = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
  for (const [, modulePath] of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    if (REAL.includes(modulePath)) continue;
    const Leaf = modulePath.endsWith('/FirstPaymentWowHost') ? ({ children }: { children?: React.ReactNode }) => <>{children}</>
      : modulePath.endsWith('/ClientDetailScreen') ? mockFile
        : () => <Text>{modulePath}</Text>;
    jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: Leaf }));
  }
}
for (const stack of ['ProgramsStackNavigator', 'CoachCommunityNavigator']) {
  jest.doMock(`../${stack}`, () => ({ __esModule: true, default: () => <Text>{stack}</Text> }));
}
const CoachNavigator = require('../CoachNavigator').default;
const push = require('../../services/pushTapRouter');
const { authEvents } = require('../../utils/authEvents');


const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const NAME: Record<string, string> = { [A]: 'Avery Stone', [B]: 'Blake Moss' };
type Kind = 'WORKOUT_PROGRAM' | 'INSIGHT';
interface Row { id: string; type: Kind; clientId: string; createdAt: string }
let held: Row[]; let written: Record<string, Row>; let stored: Record<string, Record<string, unknown>>; let minute = 0;
const write = (id: string, clientId: string, type: Kind = 'WORKOUT_PROGRAM') => {
  const row = { id, type, clientId, createdAt: new Date(Date.UTC(2026, 11, 26, 9, (minute += 1))).toISOString() };
  held = [row, ...held]; written[id] = row;
  stored[id] = type === 'INSIGHT' ? { summary: `Insight ${id}` } : { summary: `Program ${id}`, days: [{ week: 1, day: 1, name: `Day of ${id}`, type: 'strength', exercises: [{ exercise_external_id: `squat-of-${id}`, name: `Squat of ${id}`, order: 1, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: null, rest_seconds: 90, superset_group_id: null, notes: null }] }] };
};
/** Each ask waits here, by its client. */
let waiting: { of: string; yes: (id: string) => void }[];
const sent = () => mockPost.mock.calls.filter(([url]) => url.startsWith('/coach/ai/drafts/')).map(([url, body]) => {
  const [id, what] = url.slice('/coach/ai/drafts/'.length).split('/');
  if (what !== 'edit') return [what, id];
  const day = body.patch.days[0];
  return [what, id, day.exercises[0].exercise_external_id, String(day.exercises[0].sets), body.patch.week_notes[0]?.notes ?? ''];
});

let nav: ReturnType<typeof createNavigationContainerRef<ParamListBase>>;
let alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>;
const settle = () => act(async () => { await new Promise((r) => { setTimeout(r, 5); }); });
const boxes = () => alert.mock.calls.map(([title]) => title);
async function choose(title: string, label: string) {
  const button = alert.mock.calls.filter(([t]) => t === title).pop()?.[2]?.find((b) => b.text === label);
  if (!button) throw new Error(`no "${label}" in a box "${title}"; there were: ${boxes().join(', ')}`);
  await act(async () => { await button.onPress?.(); });
  await settle();
}
const LIST = 'ClientsList';
const file = (of: string) => (of === A ? 'file of A' : 'file of B');
const pages = () => {
  const tab = nav.getRootState().routes.find((r) => r.name === 'ClientsStack');
  return (tab?.state?.routes ?? []).map(({ name, params }) => {
    const { draftId, clientId } = (params ?? {}) as { draftId?: string; clientId?: string };
    return draftId ?? (clientId ? file(clientId) : name);
  });
};
const tab = () => { const s = nav.getRootState(); return s.routes[s.index as number].name; };
const page = () => within(screen.getAllByTestId('ai-workout-draft').slice(-1)[0]);
const typed = () => [page().getByTestId('workout-sets-0-0-0').props.value, page().getByLabelText('Week 1 notes').props.value];
const names = () => [A, B].filter((c) => page().queryByText(`For ${NAME[c]}`));
const type = async (sets: string, note: string) => {
  await fireEvent.changeText(page().getByTestId('workout-sets-0-0-0'), sets);
  await fireEvent.changeText(page().getByLabelText('Week 1 notes'), note);
};
const back = async () => { await fireEvent.press(page().getByLabelText('Back')); await settle(); };
const goBack = async () => { await act(async () => { nav.goBack(); }); await settle(); };
async function toFile(of: string) {
  await act(async () => { nav.navigate('ClientsStack', { screen: 'ClientDetail', initial: false, params: { clientId: of, clientName: NAME[of] } }); });
  await settle();
}
const inFile = (of: string) => within(screen.getAllByTestId(`file-${of}`).slice(-1)[0]);
async function ask(of: string) {
  const f = inFile(of);
  await fireEvent.press(f.getByTestId('coach-ai-cta-workout'));
  await act(async () => { void fireEvent.press(f.getByText('Generate')); });
  await settle();
  await fireEvent.press(f.getByLabelText('Close'));
}
const arrives = async (id: string, of: string) => {
  write(id, of);
  const mine = waiting.find((w) => w.of === of);
  if (!mine) throw new Error('nobody asked');
  waiting = waiting.filter((w) => w !== mine);
  await act(async () => { mine.yes(id); });
  await settle();
};
async function openInbox(of: string) {
  await fireEvent.press(inFile(of).getByLabelText(/^(Check|View) pending drafts$/));
  await settle();
}
async function pick(of: string, id: string) {
  const row = held.filter((d) => d.clientId === of).findIndex((d) => d.id === id);
  await fireEvent.press(inFile(of).getAllByLabelText(/^Open .* draft$/)[row]);
  await settle();
}
const openPending = async (of: string, id: string) => { await openInbox(of); await pick(of, id); };
let taps = 0;
const pushOpens = async (of: string) => {
  await act(async () => { push.routePushTap('NotificationCenter', undefined, `lo-${(taps += 1)}`, `tgp://coach/clients/${of}`); });
  await settle();
};
const confirmReject = async () => {
  await fireEvent.changeText(screen.getByLabelText('Rejection reason'), 'Too heavy');
  const form = screen.getByText('Add a reason for rejecting this draft.').parent as Parameters<typeof within>[0];
  await fireEvent.press(within(form).getByText('Reject'));
  await settle();
};

beforeEach(async () => {
  held = []; written = {}; stored = {}; waiting = [];
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockGet.mockReset().mockImplementation(async (url: string) => {
    if (url === '/coach/ai/status') return { data: { ready: true } };
    if (url.startsWith('/coach/ai/drafts/')) {
      const id = url.split('/').pop() as string;
      return { data: { draftId: id, type: written[id].type, clientId: written[id].clientId, generatedPayload: stored[id] } };
    }
    const of = new URLSearchParams(url.split('?')[1]).get('clientId');
    return { data: held.filter((d) => d.clientId === of) };
  });
  mockPost.mockReset().mockImplementation((url: string, body: { clientId: string; patch?: object }) => {
    if (!url.startsWith('/coach/ai/drafts/')) return new Promise((yes) => { waiting.push({ of: body.clientId, yes: (id) => yes({ data: { draftId: id } }) }); });
    const [id, what] = url.slice('/coach/ai/drafts/'.length).split('/');
    if (what === 'edit') stored[id] = { ...stored[id], ...body.patch };
    else held = held.filter((d) => d.id !== id);
    return Promise.resolve({ data: {} });
  });
  nav = createNavigationContainerRef<ParamListBase>();
  await render(<NavigationContainer ref={nav}><CoachNavigator /></NavigationContainer>);
  push.__resetPushTapRouterForTests();
  push.attachPushNavigator(nav);
  push.setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
});
afterEach(async () => {
  await act(async () => { authEvents.emit('logout'); });
  jest.restoreAllMocks();
});

it('WALK: six drafts wait, a seventh is asked for; after every step the page in front, its client and its words', async () => {
  for (const [id, of] of [['a1', A], ['b1', B], ['a2', A], ['b2', B], ['a3', A], ['b3', B]]) write(id, of);
  const now = () => [pages(), names(), typed()];
  await toFile(A);
  await ask(A);
  await openPending(A, 'a1');
  await type('5', 'easy');
  expect(now()).toEqual([[LIST, 'file of A', 'a1'], [A], ['5', 'easy']]);
  // called away, back by a push message about Blake; there an old draft, typed too
  await pushOpens(B);
  await openPending(B, 'b2');
  await type('7', 'slow');
  expect(now()).toEqual([[LIST, 'file of A', 'a1', 'file of B', 'b2'], [B], ['7', 'slow']]);
  // the seventh comes
  await arrives('a4', A);
  expect(now()).toEqual([[LIST, 'file of A', 'a1', 'file of B', 'b2', 'a4'], [A], ['3', '']]);
  await fireEvent.press(page().getByLabelText('Approve draft'));
  await settle();
  await choose('Saved to library', 'OK');
  expect(sent()).toEqual([['approve', 'a4']]);
  expect(pages()).toEqual([LIST, 'file of A', 'a1', 'file of B', 'b2', 'file of A']);
  await goBack();
  expect(now()).toEqual([[LIST, 'file of A', 'a1', 'file of B', 'b2'], [B], ['7', 'slow']]);
  // Blake's is rejected; under it Blake's file, and under that Avery's draft with its words
  await fireEvent.press(page().getByLabelText('Reject draft'));
  await confirmReject();
  await choose('Rejected', 'OK');
  expect(pages()).toEqual([LIST, 'file of A', 'a1', 'file of B']);
  await goBack();
  expect(now()).toEqual([[LIST, 'file of A', 'a1'], [A], ['5', 'easy']]);
  await fireEvent.press(page().getByLabelText('Approve draft'));
  await choose('Save edits first?', 'Save and approve');
  expect(sent()).toEqual([['approve', 'a4'], ['reject', 'b2'], ['edit', 'a1', 'squat-of-a1', '5', 'easy'], ['approve', 'a1']]);
  await choose('Saved to library', 'OK');
  expect(pages()).toEqual([LIST, 'file of A']);
  await goBack();
  expect([pages(), boxes().filter((t) => t === 'Discard edits?')]).toEqual([[LIST], []]);
});

it('the answer comes while the list of pending drafts is open, and the coach picks an older one from it: both have a page, Back leads through the new one', async () => {
  write('a1', A);
  await toFile(A);
  await ask(A);
  await openInbox(A);
  await arrives('a2', A);
  const row = inFile(A).getAllByLabelText(/^Open .* draft$/);
  await fireEvent.press(row[row.length - 1]);
  await settle();
  expect([pages(), typed(), names()]).toEqual([[LIST, 'file of A', 'a2', 'a1'], ['3', ''], [A]]);
  await type('9', 'x');
  await back();
  await choose('Discard edits?', 'Discard');
  expect([pages(), !!page().getByDisplayValue('Squat of a2')]).toEqual([[LIST, 'file of A', 'a2'], true]);
});

it('two clients are asked for at once and both answers come while a third draft is typed in: three pages, each its own', async () => {
  write('b0', B);
  await toFile(A);
  await ask(A);
  await pushOpens(B);
  await ask(B);
  await openPending(B, 'b0');
  await type('6', 'six');
  await arrives('b9', B);
  await type('8', 'eight');
  await arrives('a9', A);
  await type('10', 'ten');
  expect(pages()).toEqual([LIST, 'file of B', 'b0', 'b9', 'a9']);
  const seen: unknown[] = [];
  for (let i = 0; i < 3; i += 1) {
    seen.push([names(), typed()]);
    await fireEvent.press(page().getByLabelText('Save edits'));
    await settle();
    await back();
  }
  expect(seen).toEqual([[[A], ['10', 'ten']], [[B], ['8', 'eight']], [[B], ['6', 'six']]]);
  expect(sent()).toEqual([['edit', 'a9', 'squat-of-a9', '10', 'ten'], ['edit', 'b9', 'squat-of-b9', '8', 'eight'], ['edit', 'b0', 'squat-of-b0', '6', 'six']]);
  expect(pages()).toEqual([LIST, 'file of B']);
});

describe('FINDING the box "Discard edits?" is up when another page comes over the draft', () => {
  it.each<[string, () => Promise<void>, string[]]>([
    ['the new draft', () => arrives('a9', A), ['a9']],
    ['the file a push message opens', () => pushOpens(A), ['file of A']],
  ])('"Discard" takes the draft with the changes away, and %s stays in front', async (_, over, left) => {
    write('b0', B);
    await toFile(A);
    await ask(A);
    await pushOpens(B);
    await openPending(B, 'b0');
    await type('6', 'six');
    await back();
    expect(boxes()).toEqual(['Discard edits?']);
    await over();
    expect(pages()).toEqual([LIST, 'file of B', 'b0', ...left]);
    await choose('Discard edits?', 'Discard');
    expect(pages()).toEqual([LIST, 'file of B', ...left]);
  });
});

describe('BESIDE, on main too', () => {
  it('Home, "Clients" (CommandCenterScreen openClients) with two drafts with changes open: the coach is asked', async () => {
    write('b0', B);
    await toFile(A);
    await ask(A);
    await pushOpens(B);
    await openPending(B, 'b0');
    await type('6', 'six');
    await arrives('a9', A);
    await type('8', 'eight');
    await act(async () => { nav.navigate('CommandCenter'); });
    await act(async () => { nav.navigate('ClientsStack', { screen: 'ClientsList', pop: true }); });
    await settle();
    expect([pages(), boxes()]).toEqual([[LIST, 'file of B', 'b0', 'a9'], ['Discard edits?']]);
  });
  it('the answer comes while the coach is in another tab: the coach stays there', async () => {
    write('a1', A);
    await toFile(A);
    await ask(A);
    await act(async () => { nav.navigate('Messages'); });
    await arrives('a9', A);
    expect([tab(), pages()]).toEqual(['Messages', [LIST, 'file of A', 'a9']]);
  });
});

/** A coach who does anything at any time, and a list of pages of our own beside the app's. */
const roll = (seed: number) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
interface Pg { name: string; of?: string; id?: string; words?: string[]; dirty?: boolean }
it.each(Array.from({ length: 30 }, (_, i) => i + 1))('ANYTHING: coach %i, 28 steps, and Back to the list at the end', async (seed) => {
  const next = roll(seed * 7919);
  const one = <T,>(from: T[]) => from[Math.floor(next() * from.length)];
  const log: string[] = [];
  let n = 0;
  const stack: Pg[] = [{ name: LIST }];
  const base: Record<string, string[]> = {};
  const expectSent: unknown[] = [];
  let asked = 0;
  const top = () => stack[stack.length - 1];
  for (const of of [A, B, A, B, A, B]) { n += 1; write(`d${n}`, of); }
  const check = () => {
    const at = log.join(' > ');
    expect([at, pages()]).toEqual([at, stack.map((p) => p.name)]);
    if (top().id) expect([at, names(), typed(), !!page().queryByDisplayValue(`Squat of ${top().id}`)]).toEqual([at, [top().of], top().words, true]);
    expect([at, sent()]).toEqual([at, expectSent]);
    expect([at, boxes().filter((t) => t === 'Discard edits?').length]).toEqual([at, asked]);
  };
  const doPush = async (of: string) => { log.push(`push ${file(of)}`); await pushOpens(of); const f = { name: file(of), of }; if (top().name.startsWith('file')) stack[stack.length - 1] = f; else stack.push(f); };
  const doArrive = async () => { if (!waiting.length) return; const { of } = one(waiting); n += 1; const id = `d${n}`; log.push(`answer ${id} of ${file(of)}`); await arrives(id, of); stack.push({ name: id, id, of, words: ['3', ''] }); };
  const meanwhile = async () => { const r = next(); if (r < 0.45) await doArrive(); else if (r < 0.65) await doPush(one([A, B])); };
  const gone = (id: string, approved: boolean) => {
    const i = stack.findIndex((p) => p.id === id);
    const { of } = stack[i];
    if (approved && stack[i - 1].name !== file(of as string)) stack[i] = { name: file(of as string), of };
    else stack.splice(i, 1);
  };
  await toFile(A); stack.push({ name: file(A), of: A });
  for (let step = 0; step < 28; step += 1) {
    const t = top();
    const r = next();
    if (r < 0.12) await doArrive();
    else if (r < 0.22) await doPush(one([A, B]));
    else if (r < 0.27) {
      log.push('Roman, drafts');
      await act(async () => { nav.navigate('ClientsStack', { screen: 'PendingAiDrafts', initial: false }); }); await settle();
      if (t.name !== 'PendingAiDrafts') stack.push({ name: 'PendingAiDrafts' });
    } else if (t.name === LIST) { const of = one([A, B]); log.push(`list ${file(of)}`); await toFile(of); stack.push({ name: file(of), of }); }
    else if (t.name === 'PendingAiDrafts') {
      if (next() < 0.5) { log.push('back'); await goBack(); stack.pop(); }
      else { const of = one([A, B]); log.push(`card ${file(of)}`); await act(async () => { nav.navigate('ClientDetail', { clientId: of, clientName: NAME[of] }); }); await settle(); stack.push({ name: file(of), of }); }
    } else if (!t.id) {
      const of = t.of as string;
      const mine = held.filter((d) => d.clientId === of);
      if (!waiting.some((w) => w.of === of) && next() < 0.45) { log.push(`ask ${file(of)}`); await ask(of); }
      else if (mine.length && next() < 0.85) {
        const { id } = one(mine);
        log.push(`open ${id}`);
        await openPending(of, id);
        const i = stack.findIndex((p) => p.id === id);
        stack.push(i >= 0 ? stack.splice(i, 1)[0] : { name: id, id, of, words: base[id] ?? ['3', ''] });
      } else { log.push('back'); await goBack(); stack.pop(); }
    } else {
      const id = t.id;
      const q = next();
      if (q < 0.42) { t.words = [String(1 + Math.floor(next() * 20)), `n${Math.floor(next() * 1000)}`]; t.dirty = true; log.push(`type ${t.words.join(' ')} in ${id}`); await type(t.words[0], t.words[1]); }
      else if (q < 0.5 && t.dirty) { log.push(`save ${id}`); await fireEvent.press(page().getByLabelText('Save edits')); await settle(); expectSent.push(['edit', id, `squat-of-${id}`, ...(t.words as string[])]); base[id] = t.words as string[]; t.dirty = false; }
      else if (q < 0.65) {
        log.push(`back from ${id}`);
        await back();
        if (t.dirty) { asked += 1; const c = one(['Keep editing', 'Discard']); log.push(c); await choose('Discard edits?', c); if (c === 'Discard') stack.pop(); } else stack.pop();
      } else if (q < 0.85) {
        log.push(`approve ${id}`);
        await fireEvent.press(page().getByLabelText('Approve draft')); await settle();
        let c = 'plain';
        if (t.dirty) {
          await meanwhile();
          c = one(['Cancel', 'Save and approve', 'Discard and approve', 'Save and approve']);
          log.push(c);
          await choose('Save edits first?', c);
          if (c === 'Save and approve') expectSent.push(['edit', id, `squat-of-${id}`, ...(t.words as string[])]);
        }
        if (c !== 'Cancel') { expectSent.push(['approve', id]); t.dirty = false; await meanwhile(); log.push('OK'); await choose('Saved to library', 'OK'); gone(id, true); }
      } else {
        log.push(`reject ${id}`);
        await fireEvent.press(page().getByLabelText('Reject draft'));
        await meanwhile();
        await confirmReject(); expectSent.push(['reject', id]); t.dirty = false;
        await meanwhile();
        log.push('OK');
        await choose('Rejected', 'OK'); gone(id, false);
      }
    }
    check();
  }
  while (stack.length > 1) {
    const t = top();
    log.push(`end, back from ${t.name}`);
    if (t.id) { await back(); if (t.dirty) { asked += 1; await choose('Discard edits?', 'Discard'); } } else await goBack();
    stack.pop();
    check();
  }
}, 60000);
