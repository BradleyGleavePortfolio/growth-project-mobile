/**
 * AI-DRAFT-EDITS-KEPT-M: every AI draft has a page of its own. A draft that comes while the coach works in another one
 * opens over it and never takes its place, so typed changes stay, and one draft never goes out with another's days.
 * The number in front of each case is the point of the order.
 * DRAFT-JUMP-M (J, S): the ways from another tab to the list of clients ask as Back does, and words typed while a save is
 * on its way outlive its answer.
 *
 * Real: CoachNavigator with its tabs and stacks, the push router, the Coach AI section of a client's file, the draft page,
 * the insight page and their api file, Home's own calls, and the import page's "Review clients". Made up: the server behind
 * services/api, the phone's alert boxes, the look of Home, every other page.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, Text, View } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, StackActions, type ParamListBase } from '@react-navigation/native';
import { act, configure, fireEvent, render, screen, within } from '@testing-library/react-native';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
configure({ defaultIncludeHiddenElements: true }); // a page under another one is still asked what it holds

const mockFlags: Record<string, boolean> = {
  clientCalendar: true, communityTab: true, communityEvents: true, coachCommunity: true, coachTabsV2: true,
  coachBrief: true, coachBriefGate: false, mwbPrograms: true, teamMode: true, clientTutorial: false,
  clientTimelineV2: false, romanChat: false, coachHomeV11: true, coachAiCredits: false, extensionImport: true,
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
jest.mock('../../analytics/posthog.service', () => ({ track: jest.fn() }));
jest.mock('../../hooks/useExtensionPairing', () => ({
  ...jest.requireActual('../../hooks/useExtensionPairing'),
  useExtensionPairing: () => ({ status: 'paired', code: null, start: jest.fn(), retry: jest.fn(), cancel: jest.fn() }),
}));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (s: unknown) => s }));

/** A client's file: the real Coach AI section of the client the route names. */
function mockFile({ route }: { route: { params: { clientId: string; clientName: string } } }) {
  const Section = require('../../components/coach/CoachAiSection').default;
  const { clientId, clientName } = route.params;
  return <View key={clientId} testID={`file-${clientId}`}><Section clientId={clientId} clientName={clientName} /></View>;
}
/** The end of an import: the real panel with "Review clients". */
function mockImport() {
  const Panel = require('../../components/coach/ExtensionPairingPanel').default;
  return <Panel platformId="truecoach" />;
}
const REAL = ['../screens/coach/AIWorkoutDraftScreen', '../screens/coach/ClientInsightScreen', '../screens/coach/command-center/CommandCenterScreen', '../screens/coach/broadcasts/BroadcastComposerScreen'];
{
  const source = fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8');
  for (const [, modulePath] of source.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
    if (REAL.includes(modulePath)) continue;
    const Leaf = modulePath.endsWith('/FirstPaymentWowHost') ? ({ children }: { children?: React.ReactNode }) => <>{children}</>
      : modulePath.endsWith('/ClientDetailScreen') ? mockFile
        : modulePath.endsWith('/ImportDataScreen') ? mockImport
          : () => <Text>{modulePath}</Text>;
    jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: Leaf }));
  }
}
for (const stack of ['ProgramsStackNavigator', 'CoachCommunityNavigator']) {
  jest.doMock(`../${stack}`, () => ({ __esModule: true, default: () => <Text>{stack}</Text> }));
}
jest.doMock('../../screens/coach/command-center/OverviewScreen', () => ({ __esModule: true, default: ({ onOpenClients }: { onOpenClients: () => void }) => <Text onPress={onOpenClients}>Home: Clients</Text> }));
for (const part of ['AtRiskScreen', 'WinStreaksScreen', 'InboxScreen', 'ActionQueueScreen', 'CoachHomeCards']) {
  jest.doMock(`../../screens/coach/command-center/${part}`, () => ({ __esModule: true, default: () => null }));
}
jest.doMock('../../screens/coach/home-v11/CoachHomeV11', () => ({
  __esModule: true,
  default: ({ onOpenClients, onOpenNeedsYou }: { onOpenClients: () => void; onOpenNeedsYou: () => void }) => (
    <><Text onPress={onOpenClients}>Home: Clients</Text><Text onPress={onOpenNeedsYou}>Home: Needs you</Text></>
  ),
}));
const CoachNavigator = require('../CoachNavigator').default;
const push = require('../../services/pushTapRouter');
const { authEvents } = require('../../utils/authEvents');

// ─── The server ──────────────────────────────────────────────────────────────
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const NAME: Record<string, string> = { [A]: 'Avery Stone', [B]: 'Blake Moss' };
type Kind = 'WORKOUT_PROGRAM' | 'INSIGHT';
const [PROGRAM, INSIGHT] = ['WORKOUT_PROGRAM', 'INSIGHT'] as const;
interface Row { id: string; type: Kind; clientId: string; createdAt: string }
/** The pending drafts, newest first. */
let held: Row[];
const write = (id: string, clientId: string, type: Kind = PROGRAM) => {
  held = [{ id, type, clientId, createdAt: new Date(Date.UTC(2026, 11, 26, 9, held.length)).toISOString() }, ...held];
};
/** Each program has one day with one exercise, and both name their program. */
const daysOf = (id: string, sets = 3, added: object = {}) => [{
  week: 1, day: 1, name: `Day of ${id}`, type: 'strength',
  exercises: [{
    exercise_external_id: `squat-of-${id}`, name: `Squat of ${id}`, order: 1, sets, reps_or_duration_seconds: 8, unit: 'reps',
    weight_lbs: null, rest_seconds: 90, superset_group_id: null, notes: null, ...added,
  }],
}];
/** Reads of these drafts wait until they are let go. */
let slow: Record<string, Promise<void>>;
const later = <T,>() => { let yes!: (v: T) => void; const p = new Promise<T>((done) => { yes = done; }); return { p, yes }; };
/** The answer to Generate, given by `arrives`. */
let answer: ReturnType<typeof later<{ data: { draftId: string } }>>;

/** What went to the server about a draft: the route, and what was in it. */
const sent = () => mockPost.mock.calls.filter(([url]) => url.startsWith('/coach/ai/drafts/')).map(([url, body]) => {
  const [id, what] = url.slice('/coach/ai/drafts/'.length).split('/');
  return what === 'edit' ? [what, id, body.patch] : what === 'reject' ? [what, id, body.reason] : [what, id];
});

// ─── The phone ───────────────────────────────────────────────────────────────
let qc: QueryClient; let flags: Record<string, boolean> = {}; let stored: Record<string, object>; let hold = false; let waits: ((full: boolean) => void)[] = [];
let nav: ReturnType<typeof createNavigationContainerRef<ParamListBase>>;
let alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>;
const settle = () => act(async () => { await new Promise((r) => { setTimeout(r, 5); }); });
const boxes = () => alert.mock.calls.map(([title]) => title);
/** A button of the last box with that title. */
async function choose(title: string, label: string) {
  const button = alert.mock.calls.filter(([t]) => t === title).pop()?.[2]?.find((b) => b.text === label);
  if (!button) throw new Error(`no "${label}" in a box "${title}"; there were: ${boxes().join(', ')}`);
  await act(async () => { void button.onPress?.(); });
  await settle();
}
/** The pages of Clients from the bottom: a draft by its id, a file by its client, any other by its name. */
const pages = () => {
  const tab = nav.getRootState().routes.find((r) => r.name === 'ClientsStack');
  return (tab?.state?.routes ?? []).map(({ name, params }) => {
    const { draftId, clientId } = (params ?? {}) as { draftId?: string; clientId?: string };
    return draftId ?? (clientId === A ? 'file of A' : clientId === B ? 'file of B' : name);
  });
};
const LIST = 'ClientsList';
const file = (of: string) => (of === A ? 'file of A' : 'file of B');
/** The page in front, if it is a draft or an insight: the last of its kind that is drawn. */
const page = (testID = 'ai-workout-draft') => within(screen.getAllByTestId(testID).slice(-1)[0]);
const typed = () => [page().getByTestId('workout-sets-0-0-0').props.value, page().getByLabelText('Week 1 notes').props.value];
const type = async (sets = '5', note = 'easy') => {
  await fireEvent.changeText(page().getByTestId('workout-sets-0-0-0'), sets);
  await fireEvent.changeText(page().getByLabelText('Week 1 notes'), note);
};
const TYPED = ['5', 'easy'];
const back = async () => { await fireEvent.press(page().getByLabelText('Back')); await settle(); };

async function toFile(of: string) {
  await act(async () => { nav.navigate('ClientsStack', { screen: 'ClientDetail', initial: false, params: { clientId: of, clientName: NAME[of] } }); });
  await settle();
}
/** The coach asks Roman in that file and closes the form; the answer comes with `arrives`. */
async function ask(of: string, kind: Kind = PROGRAM) {
  const f = within(screen.getByTestId(`file-${of}`));
  await fireEvent.press(f.getByTestId(kind === PROGRAM ? 'coach-ai-cta-workout' : 'coach-ai-cta-insight'));
  await act(async () => { void fireEvent.press(f.getByText('Generate')); }); // the press ends with the answer
  await settle();
  await fireEvent.press(f.getByLabelText('Close'));
}
const arrives = async (id: string) => { await act(async () => { answer.yes({ data: { draftId: id } }); }); await settle(); };
/** "Pending AI drafts" in the file of that client, and there this draft. */
async function openPending(of: string, id: string) {
  const f = within(screen.getAllByTestId(`file-${of}`).slice(-1)[0]);
  await fireEvent.press(f.getByLabelText(/^(Check|View) pending drafts$/));
  await settle();
  const row = held.filter((d) => d.clientId === of).findIndex((d) => d.id === id);
  await fireEvent.press(f.getAllByLabelText(/^Open .* draft$/)[row]);
  await settle();
}
let taps = 0;
/** A push message about a client is tapped: it opens that client's file. */
const pushOpens = async (of: string) => {
  await act(async () => { push.routePushTap('NotificationCenter', undefined, `n-${(taps += 1)}`, `tgp://coach/clients/${of}`); });
  await settle();
};
/** A new program of A was asked for, and meanwhile the coach is in the older draft of that client. */
async function inOlderDraftOf(of: string) {
  write('older', of);
  await toFile(A);
  await ask(A);
  if (of !== A) { await act(async () => { nav.goBack(); }); await toFile(of); }
  await openPending(of, 'older');
  expect(pages()).toEqual([LIST, file(of), 'older']);
}
const newOne = async () => { write('new', A); await arrives('new'); };
const WHOSE: [string, string][] = [['another client', B], ['the same client', A]];

beforeEach(async () => {
  held = [];
  slow = {};
  answer = later();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockGet.mockReset().mockImplementation(async (url: string) => {
    if (url === '/coach/ai/status') return { data: { ready: true } };
    if (url.startsWith('/coach/ai/drafts/')) {
      const id = url.split('/').pop() as string;
      await slow[id];
      const row = held.find((d) => d.id === id) as Row;
      const words = { summary: `${row.type === INSIGHT ? 'Insight' : 'Program'} ${id}` };
      return { data: { draftId: id, type: row.type, clientId: row.clientId, generatedPayload: row.type === INSIGHT ? words : { ...words, days: daysOf(id), ...stored[id] } } };
    }
    if (url === '/coach/broadcasts/segment-options') return { data: { roster_size: 45, tags: [], packages: [], programs: [], risk_buckets: [] } };
    const of = new URLSearchParams(url.split('?')[1]).get('clientId');
    return { data: held.filter((d) => d.clientId === of) };
  });
  mockPost.mockReset().mockImplementation((url: string, body: { patch?: object }) => {
    if (url === '/coach/broadcasts/preview') return Promise.resolve({ data: { recipient_count: 45, excluded_blocked_count: 0, roster_size: 45, sample: [] } });
    if (!url.startsWith('/coach/ai/drafts/')) return answer.p;
    if (!url.endsWith('/edit')) return Promise.resolve({ data: {} });
    const id = url.split('/')[4];
    const now = { ...stored[id], ...body.patch };
    const answered = (full: boolean) => ({ data: full ? { draftId: id, type: PROGRAM, generatedPayload: { summary: `Program ${id}`, days: daysOf(id), ...now } } : {} });
    if (!hold) { stored[id] = now; return Promise.resolve(answered(false)); }
    return new Promise((yes) => { waits.push((full) => { stored[id] = now; yes(answered(full)); }); });
  });
  nav = createNavigationContainerRef<ParamListBase>();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  Object.assign(mockFlags, { coachTabsV2: true, coachHomeV11: true }, flags);
  stored = {}; hold = false; waits = [];
  await render(<QueryClientProvider client={qc}><NavigationContainer ref={nav}><CoachNavigator /></NavigationContainer></QueryClientProvider>);
  push.__resetPushTapRouterForTests();
  push.attachPushNavigator(nav);
  push.setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
});
afterEach(async () => {
  await act(async () => { authEvents.emit('logout'); }); // an ask outlives its page
  jest.restoreAllMocks();
  qc.clear();
});


// ─── LO, round 1 of #1302 ────────────────────────────────────────────────────
const LETTER = 'Gym closed Monday, do the home plan.';
const front = () => [nav.getRootState().routes[nav.getRootState().index as number].name, nav.getCurrentRoute()?.name];
const composer = () => screen.getByTestId('composer-body').props.value;
/** The words of every draft page there is, from the bottom. */
const allWords = () => screen.queryAllByTestId('ai-workout-draft').map((p) => [within(p).getByTestId('workout-sets-0-0-0').props.value, within(p).getByLabelText('Week 1 notes').props.value]);
const tapIn = async (tab: string, params: object | undefined, label: string) => {
  await act(async () => { nav.navigate(tab, params); });
  await settle();
  await fireEvent.press(screen.getByText(label));
  await settle();
};
const DOORS: Record<string, [() => Promise<void>, object | undefined]> = {
  Clients: [() => tapIn('CommandCenter', undefined, 'Home: Clients'), undefined],
  'Needs you': [() => tapIn('CommandCenter', undefined, 'Home: Needs you'), { view: 'needs' }],
  'Review clients': [() => tapIn('SettingsStack', { screen: 'ImportData', initial: false }, 'Review clients'), undefined],
};
const doorsNow = () => Object.keys(DOORS).filter((d) => d !== 'Needs you' || screen.queryAllByText('Home: Needs you').length > 0);
/** Broadcasts from the Clients list, and in it a message half written. */
const halfABroadcast = async (words: string) => {
  await act(async () => { nav.navigate('ClientsStack', { screen: 'CoachBroadcastComposer', initial: false }); });
  await settle();
  if (words) await fireEvent.changeText(screen.getByTestId('composer-body'), words);
};
const DAY = [LIST, 'CoachBroadcastComposer', 'file of B', 'b1', 'file of A', 'a1'];
/** The day of the lens: a broadcast, then a notice about Blake and a draft there, then one about Avery and a draft there. */
const day = async (typing: boolean) => {
  write('b1', B); write('a1', A);
  await halfABroadcast(typing ? LETTER : '');
  await pushOpens(B); await openPending(B, 'b1'); if (typing) await type('5', 'easy');
  await pushOpens(A); await openPending(A, 'a1'); if (typing) await type('7', 'slow');
  expect(pages()).toEqual(DAY);
};
const strip = () => {
  const s = nav.getRootState();
  const c = s.routes.find((r) => r.name === 'ClientsStack')?.state;
  return { tab: s.routes[s.index as number].name, past: (s as unknown as { history?: { key: string }[] }).history?.map((h) => h.key.split('-')[0]), at: c?.index, clients: c?.routes.map((r) => [r.name, r.params]) };
};

describe.each<[string, Record<string, boolean>]>([
  ['six tabs, new Home', { coachTabsV2: true, coachHomeV11: true }], ['six tabs, old Home', { coachTabsV2: true, coachHomeV11: false }],
  ['old tabs, new Home', { coachTabsV2: false, coachHomeV11: true }], ['old tabs, old Home', { coachTabsV2: false, coachHomeV11: false }],
])('%s', (_, set) => {
  beforeAll(() => { flags = set; });
  afterAll(() => { flags = {}; });

  it('LENS: two unsaved drafts and half a broadcast: three questions from the top, "Keep editing" at any of them keeps every word', async () => {
    await day(true);
    let n = 0;
    for (const d of doorsNow()) {
      for (const discards of [0, 1, 2]) {
        n = boxes().length;
        await DOORS[d][0]();
        const order = ['Discard edits?', 'Discard edits?', 'Discard this message?'];
        for (let i = 0; i < discards; i += 1) {
          expect([d, boxes().slice(n)]).toEqual([d, order.slice(0, i + 1)]);
          await choose(order[i], 'Discard');
        }
        await choose(order[discards], 'Keep editing');
        expect([d, discards, boxes().slice(n), front(), pages(), allWords(), composer()]).toEqual([d, discards, order.slice(0, discards + 1), ['ClientsStack', 'AIWorkoutDraft'], DAY, [['5', 'easy'], ['7', 'slow']], LETTER]);
      }
    }
    n = boxes().length;
    const last = doorsNow()[doorsNow().length - 2];
    await DOORS[last][0]();
    await choose('Discard edits?', 'Discard'); await choose('Discard edits?', 'Discard'); await choose('Discard this message?', 'Discard');
    expect([boxes().length - n, front(), pages(), nav.getCurrentRoute()?.params, sent()]).toEqual([3, ['ClientsStack', LIST], [LIST], DOORS[last][1], []]);
  });

  it('LENS: a client from a notice on Home asks nothing and throws nothing away', async () => {
    await day(true);
    await act(async () => { nav.navigate('CommandCenter'); });
    await pushOpens(B);
    expect([boxes(), front(), pages(), allWords(), composer()]).toEqual([[], ['ClientsStack', 'ClientDetail'], [...DAY, 'file of B'], [['5', 'easy'], ['7', 'slow']], LETTER]);
  });

  it('NOTHING TYPED: every door ends where the old way ended, in one step, and asks nothing', async () => {
    const seen: string[] = [];
    for (const d of doorsNow()) {
      const ends: unknown[] = [];
      for (const old of [false, true]) {
        await day(false);
        const off = nav.addListener('state', () => { seen.push(front().join(' ')); });
        if (old) {
          await act(async () => { if (d === 'Review clients') nav.navigate('SettingsStack', { screen: 'ImportData', initial: false }); else nav.navigate('CommandCenter'); });
          await settle();
          seen.length = 0;
          await act(async () => { nav.navigate('ClientsStack', { screen: LIST, params: DOORS[d][1], pop: true }); });
          await settle();
        } else await DOORS[d][0]();
        off();
        ends.push([strip(), seen.slice(-1)]);
        if (old) expect([d, [...new Set(seen)]]).toEqual([d, [`ClientsStack ${LIST}`]]);
        else expect([d, seen.filter((s) => s === 'ClientsStack AIWorkoutDraft')]).toEqual([d, []]);
        seen.length = 0;
        held = [];
      }
      expect([d, ends[0]]).toEqual([d, ends[1]]);
      expect([boxes(), pages()]).toEqual([[], [LIST]]);
    }
  });
});

it('FOR THE RECORD: the second question is word for word the first, and Avery\'s draft is in front while it asks about Blake\'s; the tab "Clients" itself does the same', async () => {
  await day(true);
  await DOORS.Clients[0]();
  await choose('Discard edits?', 'Discard');
  const said = alert.mock.calls.map(([t, m]) => [t, m]);
  expect([said.length, said[0]]).toEqual([2, said[1]]);
  expect(allWords()).toEqual([['5', 'easy'], ['7', 'slow']]);
  await choose('Discard edits?', 'Keep editing');
  await fireEvent.press(screen.getAllByRole('tab').find((t) => /Clients/.test(String(t.props['aria-label'] ?? t.props.accessibilityLabel))) as never);
  await act(async () => { await new Promise((r) => { setTimeout(r, 60); }); });
  expect([boxes(), pages()]).toEqual([['Discard edits?', 'Discard edits?', 'Discard edits?'], DAY]);
});

describe('a save that takes long', () => {
  const answers = async (full = true) => { const w = waits.shift(); if (!w) throw new Error('no save waits'); await act(async () => { w(full); }); await settle(); };
  const open = async () => { write('b1', B); await toFile(B); await openPending(B, 'b1'); };

  const approvals = () => sent().filter(([what]) => what === 'approve');
  const tap = async (label: string) => { await act(async () => { void fireEvent.press(page().getByLabelText(label)); }); await settle(); };

  it('FINDING "Save edits", then Approve and "Save and approve" before it answers, nothing typed in between: the draft is approved', async () => {
    await open(); await type(); hold = true;
    await tap('Save edits');
    await tap('Approve draft');
    if (boxes().length) await choose('Save edits first?', 'Save and approve');
    while (waits.length) await answers();
    if (!approvals().length && !boxes().includes('Save edits first?')) await tap('Approve draft'); // held while it saved
    await settle();
    expect([boxes(), approvals()]).toEqual([expect.arrayContaining(['Saved to library']), [['approve', 'b1']]]);
  });

  it('FINDING, the same with an answer that holds nothing of the draft', async () => {
    await open(); await type(); hold = true;
    await tap('Save edits');
    await tap('Approve draft');
    if (boxes().length) await choose('Save edits first?', 'Save and approve');
    while (waits.length) await answers(false);
    if (!approvals().length && !boxes().includes('Save edits first?')) await tap('Approve draft');
    await settle();
    expect(approvals()).toEqual([['approve', 'b1']]);
  });

  it('RECORD of the finding: what the coach reads, that every word is stored, that Back asks, and that Approve again gets there', async () => {
    await open(); await type(); hold = true;
    await tap('Save edits');
    await tap('Approve draft');
    await choose('Save edits first?', 'Save and approve');
    await answers(); await answers();
    expect([boxes(), approvals(), typed()]).toEqual([['Save edits first?', 'Saved', 'Saved'], [], TYPED]);
    hold = false;
    await back();
    expect(boxes().slice(3)).toEqual(['Discard edits?']);
    await choose('Discard edits?', 'Keep editing');
    await tap('Approve draft');
    expect(boxes().slice(4)).toEqual(['Save edits first?']);
    await choose('Save edits first?', 'Save and approve');
    expect([approvals(), boxes().slice(5)]).toEqual([[['approve', 'b1']], ['Saved', 'Saved to library']]);
  });

  it('the first answer comes while "Save edits first?" stands: "Save and approve" approves', async () => {
    await open(); await type(); hold = true;
    await tap('Save edits');
    await tap('Approve draft');
    await answers();
    await choose('Save edits first?', 'Save and approve');
    while (waits.length) await answers();
    expect([approvals(), typed()]).toEqual([[['approve', 'b1']], TYPED]);
  });

  it('RECORD: "Save and approve" tapped twice on a slow line: how often it is approved, and whether Back asks after it', async () => {
    await open(); await type(); hold = true;
    await tap('Approve draft'); await choose('Save edits first?', 'Save and approve');
    await tap('Approve draft'); await choose('Save edits first?', 'Save and approve');
    await answers(); await answers();
    const said = boxes();
    await choose('Saved to library', 'OK');
    console.info(`LO-RECORD twice: ${JSON.stringify([said, approvals(), boxes().slice(said.length), pages()])}`);
    expect(approvals().length).toBeGreaterThan(0);
  });

  it('a new name, RIR and later a note: the second save carries all three once, over the days the first one stored', async () => {
    await open(); hold = true;
    const inputs = () => page().getAllByDisplayValue(/.*/).map((i) => [i.props.accessibilityLabel, i.props.testID, i.props.value]);
    const by = (re: RegExp) => { const l = inputs().find(([a, t]) => re.test(`${a} ${t}`)); if (!l) throw new Error(JSON.stringify(inputs())); return l[1] ? page().getByTestId(l[1]) : page().getByLabelText(l[0]); };
    await fireEvent.changeText(by(/name/i), 'Front squat');
    await fireEvent.changeText(by(/rir/i), '2');
    await act(async () => { void fireEvent.press(page().getByLabelText('Save edits')); });
    await type('6', 'later');
    await answers();
    hold = false;
    await act(async () => { void fireEvent.press(page().getByLabelText('Save edits')); }); await settle();
    const rows = sent().map(([, , p]) => { const patch = p as { days: { exercises: object[] }[]; week_notes: object[] }; return [patch.days[0].exercises[0], patch.week_notes]; });
    expect(rows[1]).toEqual([expect.objectContaining({ exercise_external_id: 'front-squat', name: 'Front squat', sets: 6, rir: 2, notes: 'RIR 2' }), [{ week: 1, notes: 'later' }]]);
    await back();
    expect([boxes(), pages()]).toEqual([['Saved', 'Saved'], [LIST, 'file of B']]);
  });

  it('it fails with words typed since: every word stays and is asked about', async () => {
    await open(); await type();
    let no!: (e: Error) => void;
    mockPost.mockReturnValueOnce(new Promise((_, r) => { no = r; }));
    await act(async () => { void fireEvent.press(page().getByLabelText('Save edits')); });
    await type('9', 'more');
    await act(async () => { no(new Error('no signal')); }); await settle();
    await DOORS.Clients[0]();
    expect([boxes(), typed(), pages()]).toEqual([['Save failed', 'Discard edits?'], ['9', 'more'], [LIST, 'file of B', 'b1']]);
  });

  it('the page is left by a door while the save runs: what was sent is stored, nothing more is asked or drawn', async () => {
    await open(); await type(); hold = true;
    await act(async () => { void fireEvent.press(page().getByLabelText('Save edits')); });
    await DOORS['Needs you'][0]();
    await choose('Discard edits?', 'Discard');
    await answers();
    expect([boxes(), front(), pages()]).toEqual([['Discard edits?', 'Saved'], ['ClientsStack', LIST], [LIST]]);
  });

  it('FOR THE RECORD: words typed while the approval runs go with OK, without a question', async () => {
    await open();
    let yes!: (v: object) => void;
    await act(async () => { mockPost.mockReturnValueOnce(new Promise((r) => { yes = r; })); });
    await tap('Approve draft');
    await type('9', 'more');
    await act(async () => { yes({ data: {} }); }); await settle();
    await choose('Saved to library', 'OK');
    expect([boxes(), pages()]).toEqual([['Saved to library'], [LIST, 'file of B']]);
  });
});

/** Any coach: opens, types, saves slowly, goes away and comes in by any door, and a list of pages of our own beside the app's. */
const roll = (seed: number) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
interface Pg { name: string; of?: string; id?: string; words: string[]; dirty: boolean }
it.each(Array.from({ length: Number(process.env.LO_COACHES ?? 24) }, (_, i) => i + 1))('ANYTHING: coach %i, 26 steps', async (seed) => {
  const next = roll(seed * 104729);
  const one = <T,>(from: T[]) => from[Math.floor(next() * from.length)];
  const log: string[] = []; const asked: string[] = []; let saved = 0;
  const stack: Pg[] = [{ name: LIST, words: [], dirty: false }];
  const base: Record<string, string[]> = {};
  const saves: { id: string; words: string[]; page: Pg; later: boolean }[] = [];
  const top = () => stack[stack.length - 1];
  [A, B, A, B].forEach((of, i) => write(`d${i}`, of));
  hold = true;
  const check = () => {
    const at = log.join(' > ');
    expect([at, pages(), allWords()]).toEqual([at, stack.map((p) => p.name), stack.filter((p) => p.id).map((p) => p.words)]);
    const letter = stack.find((p) => p.name === 'CoachBroadcastComposer');
    if (letter) expect([at, composer()]).toEqual([at, letter.words[0]]);
    expect([at, boxes().filter((t) => t.startsWith('Discard')), boxes().filter((t) => t === 'Saved').length]).toEqual([at, asked, saved]);
  };
  /** The pages from the top down to `to` go: each with something unsaved asks, until one is kept. */
  const go = async (to: number) => {
    for (let i = stack.length - 1; i >= to; i -= 1) {
      if (!stack[i].dirty) continue;
      const title = stack[i].id ? 'Discard edits?' : 'Discard this message?';
      asked.push(title);
      const c = one(['Keep editing', 'Discard', 'Discard']);
      log.push(c);
      await choose(title, c);
      if (c === 'Keep editing') return;
    }
    stack.length = to;
  };
  for (let step = 0; step < 26; step += 1) {
    const t = top(); const r = next();
    if (r < 0.16) { const d = one(doorsNow()); log.push(`door ${d}`); await DOORS[d][0](); await go(1); expect([log.join(' > '), front()[0]]).toEqual([log.join(' > '), 'ClientsStack']); }
    else if (r < 0.28) { const of = one([A, B]); log.push(`notice ${file(of)}`); await pushOpens(of); const f = { name: file(of), of, words: [], dirty: false }; if (t.name.startsWith('file')) stack[stack.length - 1] = f; else stack.push(f); }
    else if (r < 0.42 && saves.length) { const s = saves.shift() as (typeof saves)[0]; log.push(`answer for ${s.id}`); const w = waits.shift(); await act(async () => { w?.(next() < 0.5); }); await settle(); saved += 1; base[s.id] = s.words; if (stack.includes(s.page) && !s.later) s.page.dirty = false; }
    else if (t.name === LIST) {
      if (next() < 0.4) { log.push('broadcast'); await halfABroadcast(''); stack.push({ name: 'CoachBroadcastComposer', words: [''], dirty: false }); }
      else { const of = one([A, B]); log.push(`list ${file(of)}`); await toFile(of); stack.push({ name: file(of), of, words: [], dirty: false }); }
    } else if (t.name === 'CoachBroadcastComposer') {
      if (next() < 0.7) { t.words = [one(['', `m${step}`, `m${step}`])]; t.dirty = t.words[0] !== ''; log.push(`write ${t.words[0]}`); await fireEvent.changeText(screen.getByTestId('composer-body'), t.words[0]); }
      else { log.push('back'); await act(async () => { nav.goBack(); }); await settle(); await go(stack.length - 1); }
    } else if (!t.id) {
      const { id } = one(held.filter((d) => d.clientId === t.of));
      log.push(`open ${id}`); await openPending(t.of as string, id);
      const i = stack.findIndex((p) => p.id === id);
      stack.push(i >= 0 ? stack.splice(i, 1)[0] : { name: id, id, of: t.of, words: base[id] ?? ['3', ''], dirty: false });
    } else if (r < 0.75) {
      t.words = [String(1 + Math.floor(next() * 20)), `n${step}`]; t.dirty = true;
      saves.filter((s) => s.page === t).forEach((s) => { s.later = true; });
      log.push(`type ${t.words.join(' ')} in ${t.id}`); await type(t.words[0], t.words[1]);
    } else if (r < 0.9 && t.dirty && !saves.some((s) => s.page === t || s.id === t.id)) { log.push(`save ${t.id}`); await act(async () => { void fireEvent.press(page().getByLabelText('Save edits')); }); saves.push({ id: t.id, words: t.words, page: t, later: false }); }
    else { log.push('back'); await back(); await go(stack.length - 1); }
    check();
  }
}, 60000);
