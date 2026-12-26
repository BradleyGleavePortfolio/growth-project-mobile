/** Review LS, round 1, of #1297: the attack on the page of a draft. Never on the branch of the change. */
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
  return <View testID={`file-${clientId}`}><Section clientId={clientId} clientName={clientName} /></View>;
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


const later = <T,>() => { let yes!: (v: T) => void; const p = new Promise<T>((done) => { yes = done; }); return { p, yes }; };
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const NAME: Record<string, string> = { [A]: 'Avery Stone', [B]: 'Blake Moss' };
type Kind = 'WORKOUT_PROGRAM' | 'INSIGHT';
const PROGRAM: Kind = 'WORKOUT_PROGRAM';
const INSIGHT: Kind = 'INSIGHT';
interface Row { id: string; type: Kind; clientId: string; createdAt: string; status: string; payload: Record<string, unknown> }
let rows: Row[];
const daysOf = (id: string, sets = 3, added: object = {}) => [{
  week: 1, day: 1, name: `Day of ${id}`, type: 'strength',
  exercises: [{
    exercise_external_id: `squat-of-${id}`, name: `Squat of ${id}`, order: 1, sets, reps_or_duration_seconds: 8, unit: 'reps',
    weight_lbs: null, rest_seconds: 90, superset_group_id: null, notes: null, ...added,
  }],
}];
const write = (id: string, clientId: string, type: Kind = PROGRAM) => {
  const payload = type === INSIGHT ? { summary: `Insight ${id}`, wins: [`Win of ${id}`] } : { summary: `Program ${id}`, days: daysOf(id) };
  rows = [{ id, type, clientId, createdAt: new Date(Date.UTC(2026, 11, 26, 9, rows.length)).toISOString(), status: 'DRAFT', payload }, ...rows];
};
let answer: ReturnType<typeof later<{ data: { draftId: string } }>>;
/** An answer that waits until it is let go, by "what:id". */
let hold: Record<string, ReturnType<typeof later<void>>>;
/** 'lost': carried out, and no answer reaches the phone. An object: refused, nothing is carried out. */
let ends: Record<string, unknown>;
/** What each client got: the days the server held at the approval. */
let got: [string, unknown, unknown][];
const LOST = { isAxiosError: true, code: 'ERR_NETWORK', message: 'Cannot reach server. Please check your connection and try again.', request: {} };
const refused = (status: number, message: string) => ({ isAxiosError: true, message, response: { status, data: { message } } });
const sent = () => mockPost.mock.calls.filter(([url]) => url.startsWith('/coach/ai/drafts/')).map(([url, body]) => {
  const [id, what] = url.slice('/coach/ai/drafts/'.length).split('/');
  return what === 'edit' ? [what, id, body.patch] : what === 'reject' ? [what, id, body.reason] : [what, id];
});
const EDITED = (id: string, sets: number, note: string) => ({ days: daysOf(id, sets, { rir: null, rpe: null }), week_notes: [{ week: 1, notes: note }] });

let nav: ReturnType<typeof createNavigationContainerRef<ParamListBase>>;
let alert: jest.SpyInstance<void, Parameters<typeof Alert.alert>>;
const settle = () => act(async () => { await new Promise((r) => { setTimeout(r, 8); }); });
const boxes = () => alert.mock.calls.map(([title]) => title);
/** A button of the box with that title (the last one, or by its place). It does not wait for what the button starts. */
async function choose(title: string, label: string, place = -1) {
  const button = alert.mock.calls.filter(([t]) => t === title).slice(place)[0]?.[2]?.find((b) => b.text === label);
  if (!button) throw new Error(`no "${label}" in a box "${title}"; there were: ${boxes().join(', ')}`);
  await act(async () => { void button.onPress?.(); });
  await settle();
}
const pages = () => {
  const tab = nav.getRootState().routes.find((r) => r.name === 'ClientsStack');
  return (tab?.state?.routes ?? []).map(({ name, params }) => {
    const { draftId, clientId } = (params ?? {}) as { draftId?: string; clientId?: string };
    return draftId ?? (clientId === A ? 'file of A' : clientId === B ? 'file of B' : name);
  });
};
const LIST = 'ClientsList';
const file = (of: string) => (of === A ? 'file of A' : 'file of B');
const page = (testID = 'ai-workout-draft') => within(screen.getAllByTestId(testID).slice(-1)[0]);
const typed = () => [page().getByTestId('workout-sets-0-0-0').props.value, page().getByLabelText('Week 1 notes').props.value];
const type = async (sets = '5', note = 'easy') => {
  await fireEvent.changeText(page().getByTestId('workout-sets-0-0-0'), sets);
  await fireEvent.changeText(page().getByLabelText('Week 1 notes'), note);
};
const back = async () => { await fireEvent.press(page().getByLabelText('Back')); await settle(); };
const approve = async () => { await fireEvent.press(page().getByLabelText('Approve draft')); await settle(); };
async function toFile(of: string) {
  await act(async () => { nav.navigate('ClientsStack', { screen: 'ClientDetail', initial: false, params: { clientId: of, clientName: NAME[of] } }); });
  await settle();
}
async function ask(of: string, kind: Kind = PROGRAM, presses = 1) {
  const f = within(screen.getByTestId(`file-${of}`));
  await fireEvent.press(f.getByTestId(kind === PROGRAM ? 'coach-ai-cta-workout' : 'coach-ai-cta-insight'));
  await act(async () => { for (let i = 0; i < presses; i += 1) void fireEvent.press(f.getByText('Generate')); });
  await settle();
  if (f.queryByLabelText('Close')) await fireEvent.press(f.getByLabelText('Close'));
}
const arrives = async (id: string) => { await act(async () => { answer.yes({ data: { draftId: id } }); }); await settle(); };
async function openPending(of: string, id: string, presses = 1) {
  const f = within(screen.getAllByTestId(`file-${of}`).slice(-1)[0]);
  await fireEvent.press(f.getByLabelText('Check pending drafts'));
  await settle();
  const row = rows.filter((d) => d.clientId === of && d.status === 'DRAFT').findIndex((d) => d.id === id);
  const line = f.getAllByLabelText(/^Open .* draft$/)[row];
  await act(async () => { for (let i = 0; i < presses; i += 1) void fireEvent.press(line); });
  await settle();
}
let taps = 0;
const pushOpens = async (of: string) => {
  await act(async () => { push.routePushTap('NotificationCenter', undefined, `ls-${(taps += 1)}`, `tgp://coach/clients/${of}`); });
  await settle();
};
async function inOlderDraftOf(of: string, kind: Kind = PROGRAM) {
  write('older', of, kind);
  await toFile(A);
  await ask(A, kind);
  if (of !== A) { await act(async () => { nav.goBack(); }); await toFile(of); }
  await openPending(of, 'older');
  expect(pages()).toEqual([LIST, file(of), 'older']);
}
const newOne = async (kind: Kind = PROGRAM) => { write('new', A, kind); await arrives('new'); };
const letGo = async (what: string) => { await act(async () => { hold[what].yes(); }); await settle(); };
const WHOSE: [string, string][] = [['another client', B], ['the same client', A]];

beforeEach(async () => {
  rows = []; hold = {}; ends = {}; got = [];
  answer = later();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockGet.mockReset().mockImplementation(async (url: string) => {
    if (url === '/coach/ai/status') return { data: { ready: true } };
    if (url.startsWith('/coach/ai/drafts/')) {
      const id = url.split('/').pop() as string;
      await hold[`read:${id}`]?.p;
      const row = rows.find((d) => d.id === id) as Row;
      return { data: { draftId: id, type: row.type, clientId: row.clientId, generatedPayload: row.payload } };
    }
    const of = new URLSearchParams(url.split('?')[1]).get('clientId');
    return { data: rows.filter((d) => d.clientId === of && d.status === 'DRAFT') };
  });
  mockPost.mockReset().mockImplementation(async (url: string, body: { patch?: object }) => {
    if (!url.startsWith('/coach/ai/drafts/')) return answer.p;
    const [id, what] = url.slice('/coach/ai/drafts/'.length).split('/');
    const end = ends[`${what}:${id}`];
    delete ends[`${what}:${id}`];
    const row = rows.find((d) => d.id === id) as Row;
    if (end && end !== 'lost') { await hold[`${what}:${id}`]?.p; throw end; }
    if (what === 'edit') row.payload = { ...row.payload, ...body.patch };
    if (what === 'approve' && row.status === 'DRAFT') { row.status = 'APPROVED'; got.push([NAME[row.clientId], row.payload.days, row.payload.week_notes ?? null]); }
    if (what === 'reject') row.status = 'REJECTED';
    const data = what === 'approve' ? { status: 'APPROVED', assigned_count: 1 } : { generatedPayload: row.payload };
    await hold[`${what}:${id}`]?.p;
    if (end === 'lost') throw LOST;
    return { data };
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

describe.each(WHOSE)('LS over the draft of %s', (_, of) => {
  it('a1: the new draft comes between the save and the approval, and the coach types in it before the answer: each client gets its own days', async () => {
    hold['edit:older'] = later(); hold['approve:older'] = later();
    await inOlderDraftOf(of);
    await type();
    await approve();
    await choose('Save edits first?', 'Save and approve');
    await newOne();
    expect(pages()).toEqual([LIST, file(of), 'older', 'new']);
    await type('7', 'heavy');
    await letGo('edit:older');
    await type('8', 'heavy');
    expect([sent(), typed()]).toEqual([[['edit', 'older', EDITED('older', 5, 'easy')], ['approve', 'older']], ['8', 'heavy']]);
    await letGo('approve:older');
    expect(alert.mock.calls.slice(-1)[0].slice(0, 2)).toEqual(['Assigned', `1 workout assigned to ${NAME[of]}.`]);
    await choose('Assigned', 'OK');
    expect([pages(), typed(), boxes()]).toEqual([[LIST, file(of), 'new'], ['8', 'heavy'], ['Save edits first?', 'Saved', 'Assigned']]);
    expect(got).toEqual([[NAME[of], EDITED('older', 5, 'easy').days, [{ week: 1, notes: 'easy' }]]]);
    await approve();
    await choose('Save edits first?', 'Save and approve');
    await choose('Assigned', 'OK');
    expect(sent().slice(2)).toEqual([['edit', 'new', EDITED('new', 8, 'heavy')], ['approve', 'new']]);
    expect(got.slice(1)).toEqual([[NAME[A], EDITED('new', 8, 'heavy').days, [{ week: 1, notes: 'heavy' }]]]);
    expect(pages()).toEqual(of === A ? [LIST, 'file of A'] : [LIST, 'file of B', 'file of A']);
  });

  it.each([[[0, 1]], [[1, 0]]])('a2: both approvals are on their way, the newer one is answered first, OK in the order %j: nothing is mixed and no draft page is left', async (order) => {
    hold['approve:older'] = later(); hold['approve:new'] = later();
    await inOlderDraftOf(of);
    await approve();
    await newOne();
    await type('9', 'n');
    await approve();
    await choose('Save edits first?', 'Save and approve');
    await letGo('approve:new');
    await letGo('approve:older');
    expect(alert.mock.calls.filter(([t]) => t === 'Assigned').map(([, words]) => words)).toEqual([A, of].map((c) => `1 workout assigned to ${NAME[c]}.`));
    const twoBoxes = alert.mock.calls.filter(([t]) => t === 'Assigned');
    for (const i of order) { await act(async () => { twoBoxes[i][2]?.[0].onPress?.(); }); await settle(); }
    expect(sent()).toEqual([['approve', 'older'], ['edit', 'new', EDITED('new', 9, 'n')], ['approve', 'new']]);
    expect(got).toEqual([[NAME[of], daysOf('older'), null], [NAME[A], EDITED('new', 9, 'n').days, [{ week: 1, notes: 'n' }]]]);
    expect(pages().filter((p) => p === 'older' || p === 'new')).toEqual([]);
    expect([pages().length, pages().slice(-1)]).toEqual([of === A && order[0] === 1 ? 2 : 3, ['file of A']]);
  });

  it('a3: the draft was approved on another phone meanwhile: "Save and approve" says so, sends no approval, keeps the typed text, and the new one is untouched', async () => {
    await inOlderDraftOf(of);
    await type();
    await approve();
    await newOne();
    ends['edit:older'] = refused(400, 'Cannot edit a draft in status=APPROVED');
    await choose('Save edits first?', 'Save and approve');
    expect([sent(), got, boxes().slice(-1), pages()]).toEqual([[['edit', 'older', EDITED('older', 5, 'easy')]], [], ['Save failed'], [LIST, file(of), 'older', 'new']]);
    await back();
    expect([pages(), typed()]).toEqual([[LIST, file(of), 'older'], ['5', 'easy']]);
  });

  it('a4: the line goes in the middle, after the save and again in the approval: nothing is lost, and the second try sends the same draft with the same days', async () => {
    await inOlderDraftOf(of);
    await type();
    await approve();
    await newOne();
    ends['edit:older'] = 'lost';
    await choose('Save edits first?', 'Save and approve');
    await back();
    expect([boxes().slice(-1), typed(), got]).toEqual([['Save failed'], ['5', 'easy'], []]);
    await approve();
    ends['approve:older'] = refused(503, 'down');
    await choose('Save edits first?', 'Save and approve');
    expect([boxes().slice(-1), typed(), pages()]).toEqual([['Approve failed'], ['5', 'easy'], [LIST, file(of), 'older']]);
    await approve();
    await choose('Assigned', 'OK');
    const edit = ['edit', 'older', EDITED('older', 5, 'easy')];
    expect(sent()).toEqual([edit, edit, ['approve', 'older'], ['approve', 'older']]);
    expect([got, pages()]).toEqual([[[NAME[of], EDITED('older', 5, 'easy').days, [{ week: 1, notes: 'easy' }]]], [LIST, file(of)]]);
  });

  it('a5: "Discard edits?" is up over the older draft when the new one comes: "Discard" takes the older one away, not the new one', async () => {
    await inOlderDraftOf(of);
    await type();
    await back();
    await newOne();
    expect([pages(), boxes()]).toEqual([[LIST, file(of), 'older', 'new'], ['Discard edits?']]);
    await choose('Discard edits?', 'Discard');
    expect([pages(), sent()]).toEqual([[LIST, file(of), 'new'], []]);
  });

  it('a6: the new one is approved while the older one with typed text lies under it: the text is still there, one Back away', async () => {
    await inOlderDraftOf(of);
    await type();
    await newOne();
    await approve();
    await choose('Assigned', 'OK');
    expect([pages(), sent(), got.map(([n]) => n)]).toEqual([[LIST, file(of), 'older', 'file of A'], [['approve', 'new']], [NAME[A]]]);
    await act(async () => { nav.goBack(); });
    await settle();
    expect([pages(), typed(), boxes()]).toEqual([[LIST, file(of), 'older'], ['5', 'easy'], ['Assigned']]);
  });
});

it('a7: the same draft from three places, the row tapped twice each time: one page of it, with the typed text, and one approval with its days', async () => {
  write('older', B);
  await toFile(B);
  await openPending(B, 'older', 2);
  await type();
  await pushOpens(B);
  await openPending(B, 'older', 2);
  await act(async () => { nav.navigate('ClientsStack', { screen: 'PendingAiDrafts', initial: false }); });
  await act(async () => { nav.navigate('ClientDetail', { clientId: B, clientName: NAME[B] }); });
  await settle();
  await openPending(B, 'older', 2);
  expect([pages(), typed(), boxes()]).toEqual([[LIST, 'file of B', 'file of B', 'PendingAiDrafts', 'file of B', 'older'], ['5', 'easy'], []]);
  await approve();
  await choose('Save edits first?', 'Save and approve');
  await choose('Assigned', 'OK');
  expect([sent(), got.length]).toEqual([[['edit', 'older', EDITED('older', 5, 'easy')], ['approve', 'older']], 1]);
  expect(pages()).toEqual([LIST, 'file of B', 'file of B', 'PendingAiDrafts', 'file of B']);
});

it('a8: Generate tapped twice at once: one ask goes out, and one page opens', async () => {
  await toFile(A);
  await ask(A, PROGRAM, 2);
  await newOne();
  expect([mockPost.mock.calls.length, pages()]).toEqual([1, [LIST, 'file of A', 'new']]);
});

it('a9: the coach leaves the page while its Reject is on its way: OK in "Rejected" takes no other page away', async () => {
  hold['reject:older'] = later();
  await inOlderDraftOf(B);
  await fireEvent.press(page().getByLabelText('Reject draft'));
  await fireEvent.changeText(screen.getByLabelText('Rejection reason'), 'Too heavy');
  const form = screen.getByText('Add a reason for rejecting this draft.').parent as Parameters<typeof within>[0];
  await fireEvent.press(within(form).getByText('Reject'));
  await fireEvent.press(within(form).getByText('Cancel'));
  await back();
  expect(pages()).toEqual([LIST, 'file of B']);
  await newOne();
  await letGo('reject:older');
  await choose('Rejected', 'OK');
  expect([pages(), sent()]).toEqual([[LIST, 'file of B', 'new'], [['reject', 'older', 'Too heavy']]]);
});

it('a10: two insights, the older one still being read: "Send check-in" of each goes to its own client with its own words', async () => {
  hold['read:older'] = later();
  await inOlderDraftOf(B, INSIGHT);
  await newOne(INSIGHT);
  await letGo('read:older');
  const chat = () => {
    const tab = nav.getRootState().routes.find((r) => r.name === 'Messages') as { params?: { params?: object }; state?: { routes: { params?: object }[] } };
    const { clientId, initialDraft } = (tab.state?.routes.slice(-1)[0].params ?? tab.params?.params) as { clientId: string; initialDraft: string };
    return [NAME[clientId], /Win of \w+/.exec(initialDraft)?.[0], /^Hey (\w+)/.exec(initialDraft)?.[1]];
  };
  await fireEvent.press(page('client-insight').getByTestId('insight-send-checkin'));
  await settle();
  expect(chat()).toEqual(['Avery Stone', 'Win of new', 'Avery']);
  await act(async () => { nav.navigate('ClientsStack'); });
  await fireEvent.press(page('client-insight').getByLabelText('Back'));
  await settle();
  await fireEvent.press(page('client-insight').getByTestId('insight-send-checkin'));
  await settle();
  expect(chat()).toEqual(['Blake Moss', 'Win of older', 'Blake']);
});

describe('old on main, looked at beside it', () => {
  it('b1: typed on while "Save edits" is on its way: the later words stay', async () => {
    hold['edit:older'] = later();
    await inOlderDraftOf(B);
    await type('5', 'easy');
    await fireEvent.press(page().getByLabelText('Save edits'));
    await type('6', 'easy, then more');
    await letGo('edit:older');
    expect(typed()).toEqual(['6', 'easy, then more']);
  });
  it('b2: Approve tapped twice at once: one approval goes out', async () => {
    await inOlderDraftOf(B);
    const button = page().getByLabelText('Approve draft');
    await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
    await settle();
    expect([sent(), got.length]).toEqual([[['approve', 'older']], 1]);
  });
});
