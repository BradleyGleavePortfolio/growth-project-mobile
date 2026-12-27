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
jest.mock('../../components/NotificationBadge', () => () => null);
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (s: unknown) => s }));

/** A client's file: the real Coach AI section of the client the route names. */
function mockFile({ route }: { route: { params: { clientId: string; clientName: string } } }) {
  const Section = require('../../components/coach/CoachAiSection').default;
  const { clientId, clientName } = route.params;
  return <View testID={`file-${clientId}`}><Section clientId={clientId} clientName={clientName} /></View>;
}
/** The end of an import: the real panel with "Review clients". */
function mockImport() {
  const Panel = require('../../components/coach/ExtensionPairingPanel').default;
  return <Panel platformId="truecoach" />;
}
const REAL = ['../screens/coach/AIWorkoutDraftScreen', '../screens/coach/ClientInsightScreen', '../screens/coach/command-center/CommandCenterScreen'];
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
for (const part of ['OverviewScreen', 'AtRiskScreen', 'WinStreaksScreen', 'InboxScreen', 'ActionQueueScreen', 'CoachHomeCards']) {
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
let nav: ReturnType<typeof createNavigationContainerRef<ParamListBase>>;
let alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>;
const settle = () => act(async () => { await new Promise((r) => { setTimeout(r, 5); }); });
const boxes = () => alert.mock.calls.map(([title]) => title);
/** A button of the last box with that title. */
async function choose(title: string, label: string) {
  const button = alert.mock.calls.filter(([t]) => t === title).pop()?.[2]?.find((b) => b.text === label);
  if (!button) throw new Error(`no "${label}" in a box "${title}"; there were: ${boxes().join(', ')}`);
  await act(async () => { await button.onPress?.(); });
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
  await fireEvent.press(f.getByLabelText('Check pending drafts'));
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
      return { data: { draftId: id, type: row.type, clientId: row.clientId, generatedPayload: row.type === INSIGHT ? words : { ...words, days: daysOf(id) } } };
    }
    const of = new URLSearchParams(url.split('?')[1]).get('clientId');
    return { data: held.filter((d) => d.clientId === of) };
  });
  mockPost.mockReset().mockImplementation((url: string) => (url.startsWith('/coach/ai/drafts/') ? Promise.resolve({ data: {} }) : answer.p));
  nav = createNavigationContainerRef<ParamListBase>();
  await render(<NavigationContainer ref={nav}><CoachNavigator /></NavigationContainer>);
  push.__resetPushTapRouterForTests();
  push.attachPushNavigator(nav);
  push.setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
});
afterEach(async () => {
  await act(async () => { authEvents.emit('logout'); }); // an ask outlives its page
  jest.restoreAllMocks();
});


// Review LS, round 1, of #1302. A server that keeps what it was sent; each save is answered when it is let go.
type Save = { yes: () => Promise<void>; no: (status: number, message: string) => Promise<void> };
let saves: Save[];
/** What each client got: the days and notes the server held at the approval. */
let got: unknown[];
const days = (sets: number) => daysOf('older', sets, { rir: null, rpe: null });
const kept = (sets: number, notes: string) => ({ days: days(sets), week_notes: [{ week: 1, notes }] });
const edit = (sets: number, notes: string) => ['edit', 'older', kept(sets, notes)];
const press = async (label: string) => { await act(async () => { void fireEvent.press(page().getByLabelText(label)); }); await settle(); };
/** A button of a box, without waiting for what it starts. */
const tap = async (title: string, label: string, place = -1) => {
  const button = alert.mock.calls.filter(([t]) => t === title).slice(place)[0]?.[2]?.find((b) => b.text === label);
  if (!button) throw new Error(`no "${label}" in "${title}"; there were: ${boxes().join(', ')}`);
  await act(async () => { void button.onPress?.(); });
  await settle();
};
const home = async (label: string, presses = 1) => {
  await act(async () => { nav.navigate('CommandCenter'); });
  await settle();
  const row = screen.getByText(label);
  await act(async () => { for (let i = 0; i < presses; i += 1) void fireEvent.press(row); });
  await settle();
};
const atFront = () => [nav.getRootState().routes[nav.getRootState().index].name, nav.getCurrentRoute()?.name];
const open = async () => { write('older', B); await toFile(B); await openPending(B, 'older'); await type(); };

beforeEach(() => {
  saves = []; got = [];
  const stored: Record<string, Record<string, unknown>> = {};
  mockPost.mockReset().mockImplementation((url: string, body: { patch?: object }) => {
    if (!url.startsWith('/coach/ai/drafts/')) return answer.p;
    const [id, what] = url.slice('/coach/ai/drafts/'.length).split('/');
    if (what === 'approve') { got.push({ days: stored[id]?.days, week_notes: stored[id]?.week_notes }); return Promise.resolve({ data: { assigned_count: 1 } }); }
    if (what !== 'edit') return Promise.resolve({ data: {} });
    return new Promise((yes, no) => {
      const before = stored[id];
      stored[id] = { summary: `Program ${id}`, ...before, ...body.patch };
      const answered = stored[id];
      saves.push({
        yes: async () => { await act(async () => { yes({ data: { draftId: id, type: PROGRAM, generatedPayload: answered } }); }); await settle(); },
        no: async (status, message) => { stored[id] = before; await act(async () => { no({ isAxiosError: true, message, response: { status, data: { message } } }); }); await settle(); },
      });
    });
  });
});

describe('LS: two saves at once', () => {
  it('t1: "Save edits", then Approve with "Save and approve" before the answer, and nothing typed since: it is approved', async () => {
    await open();
    await press('Save edits');
    await press('Approve draft');
    await tap('Save edits first?', 'Save and approve');
    expect(sent()).toEqual([edit(5, 'easy'), edit(5, 'easy')]);
    await saves[0].yes();
    await saves[1].yes();
    expect([sent().slice(2), boxes()]).toEqual([[['approve', 'older']], ['Save edits first?', 'Saved', 'Saved', 'Assigned']]);
    expect(got).toEqual([kept(5, 'easy')]);
  });
  it('t2: the same, and then Back: nothing was typed, so nothing is asked', async () => {
    await open();
    await press('Save edits');
    await press('Approve draft');
    await tap('Save edits first?', 'Save and approve');
    await saves[0].yes();
    await saves[1].yes();
    await back();
    expect([boxes().filter((b) => b === 'Discard edits?'), pages()]).toEqual([[], [LIST, 'file of B']]);
  });
  it('t3: typed between the two saves: the client gets the later words, once', async () => {
    await open();
    await press('Save edits');
    await type('6', 'later');
    await press('Approve draft');
    await tap('Save edits first?', 'Save and approve');
    await saves[0].yes();
    expect([typed(), sent().length]).toEqual([['6', 'later'], 2]);
    await saves[1].yes();
    expect([sent(), got]).toEqual([[edit(5, 'easy'), edit(6, 'later'), ['approve', 'older']], [kept(6, 'later')]]);
  });
  it('t4: "Save edits" and then "Discard and approve" before the answer: one approval, and no question after it', async () => {
    await open();
    await press('Save edits');
    await press('Approve draft');
    await tap('Save edits first?', 'Discard and approve');
    await saves[0].yes();
    await tap('Assigned', 'OK');
    expect([sent(), pages(), boxes().includes('Discard edits?')]).toEqual([[edit(5, 'easy'), ['approve', 'older']], [LIST, 'file of B'], false]);
  });
  it('t13: the later save is answered first and approved, then the first answer comes: the client has the later words, and OK leaves without a question', async () => {
    await open();
    await press('Save edits');
    await type('6', 'later');
    await press('Approve draft');
    await tap('Save edits first?', 'Save and approve');
    await saves[1].yes();
    await saves[0].yes();
    expect(got).toEqual([kept(6, 'later')]);
    expect(typed()).toEqual(['6', 'later']);
    await tap('Assigned', 'OK');
    expect([boxes().includes('Discard edits?'), pages()]).toEqual([false, [LIST, 'file of B']]);
  });
});

describe('LS: a save that fails, or is refused, while the coach types on', () => {
  it.each([[503, 'down'], [400, 'Cannot edit a draft in status=APPROVED']])('t5: %d from "Save and approve": every word stays, nothing is approved, and the way out asks', async (status, message) => {
    await open();
    await press('Approve draft');
    await tap('Save edits first?', 'Save and approve');
    await type('7', 'more words');
    await saves[0].no(status, message);
    expect([typed(), sent(), boxes()]).toEqual([['7', 'more words'], [edit(5, 'easy')], ['Save edits first?', 'Save failed']]);
    await home('Home: Clients');
    await choose('Discard edits?', 'Keep editing');
    expect([atFront(), typed(), pages()]).toEqual([['ClientsStack', 'AIWorkoutDraft'], ['7', 'more words'], [LIST, 'file of B', 'older']]);
  });
  it('t6: typed on in three steps over a slow save, then saved again: the second save holds the last words and the right exercise', async () => {
    await open();
    await press('Save edits');
    await fireEvent.changeText(page().getByLabelText('Exercise 1 name'), 'Front squat');
    await fireEvent.changeText(page().getByLabelText('Exercise 1 notes'), 'slow down');
    await fireEvent.changeText(page().getByLabelText('Day 1 focus'), 'Legs');
    await saves[0].yes();
    await press('Save edits');
    await saves[1].yes();
    const last = (sent()[1][2] as { days: Record<string, unknown>[] }).days[0] as { name: string; exercises: Record<string, unknown>[] };
    expect([last.name, last.exercises.map((e) => [e.name, e.sets, e.notes])]).toEqual(['Legs', [['Front squat', 5, 'slow down']]]);
    await back();
    expect([boxes(), pages()]).toEqual([['Saved', 'Saved'], [LIST, 'file of B']]);
  });
});

describe('LS: the question of the jump', () => {
  it('t7: two quick taps on "Clients": one question', async () => {
    await open();
    await home('Home: Clients', 2);
    expect(boxes()).toEqual(['Discard edits?']);
  });
  it('t8: two quick taps, "Keep editing" to all that came: every word stays', async () => {
    await open();
    await home('Home: Clients', 2);
    for (let i = 0; i < boxes().length; i += 1) await tap('Discard edits?', 'Keep editing', i);
    expect([atFront(), typed(), pages()]).toEqual([['ClientsStack', 'AIWorkoutDraft'], ['5', 'easy'], [LIST, 'file of B', 'older']]);
  });
  it.each([['Keep editing', [LIST, 'file of B', 'older', 'new']], ['Discard', [LIST]]])('t9: the question is up when a new draft comes, then "%s"', async (word, left) => {
    await inOlderDraftOf(B);
    await type();
    await home('Home: Clients');
    await newOne();
    await tap('Discard edits?', word);
    expect([pages(), boxes()]).toEqual([left, ['Discard edits?']]);
    if (word === 'Keep editing') { await back(); expect(typed()).toEqual(['5', 'easy']); }
  });
  it('t10: "Needs you", then "Clients", then "Needs you", with only the list open: one list, and it follows the tap', async () => {
    const seen: unknown[] = [];
    for (const row of ['Home: Needs you', 'Home: Clients', 'Home: Needs you']) { await home(row); seen.push([pages(), nav.getCurrentRoute()?.params]); }
    expect(seen).toEqual([[[LIST], { view: 'needs' }], [[LIST], undefined], [[LIST], { view: 'needs' }]]);
  });
  it('t11: Clients is tapped on the tab bar from another tab, and the list was opened from Home before: the draft with its words stands there, and nothing is asked', async () => {
    await home('Home: Clients');
    await open();
    await act(async () => { nav.navigate('CommandCenter'); });
    await fireEvent.press(screen.getAllByRole('tab', { name: /^Clients/ })[0]);
    await settle();
    expect([atFront(), typed(), pages(), boxes()]).toEqual([['ClientsStack', 'AIWorkoutDraft'], ['5', 'easy'], [LIST, 'file of B', 'older'], []]);
  });
  it('t12: a save is on its way when the coach jumps: once it has landed nothing is asked', async () => {
    await open();
    await press('Save edits');
    await act(async () => { nav.navigate('CommandCenter'); });
    await saves[0].yes();
    await home('Home: Clients');
    expect([boxes(), pages(), atFront()]).toEqual([['Saved'], [LIST], ['ClientsStack', 'ClientsList']]);
  });
});
