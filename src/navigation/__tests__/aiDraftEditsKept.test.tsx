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
jest.mock('../../config/importAvailability', () => ({ IMPORT_FROM_OTHER_APPS_READY: true })); // the import page is registered only then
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
  await fireEvent.press(f.getByRole('button', { name: "Roman's drafts" }));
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

describe('1: a new draft comes while the coach types in another one', () => {
  it.each(WHOSE)('1: the changes in the draft of %s stay: the new one opens over it, and Back leads to them', async (_, of) => {
    await inOlderDraftOf(of);
    await type();
    await newOne();
    expect(pages()).toEqual([LIST, file(of), 'older', 'new']);
    expect([typed(), page().queryAllByText('For Avery Stone').length]).toEqual([['3', ''], 1]);
    await back();
    expect([pages(), typed(), boxes()]).toEqual([[LIST, file(of), 'older'], TYPED, []]);
    expect(page().getByText(`For ${NAME[of]}`)).toBeTruthy();
    expect(sent()).toEqual([]);
  });
});

describe('2: another draft is opened by the coach while one with changes is open', () => {
  it.each<[string, () => Promise<void>]>([
    ['a push message', () => pushOpens(A)],
    ["Roman's list of drafts", async () => {
      // as Home and Messages open it (CommandCenterScreen openDrafts), and its cards the client's file
      await act(async () => { nav.navigate('ClientsStack', { screen: 'PendingAiDrafts', initial: false }); });
      await act(async () => { nav.navigate('ClientDetail', { clientId: A, clientName: NAME[A] }); });
      await settle();
    }],
  ])('2: over %s and the Pending AI drafts of the file it leads to: the changes stay', async (_, way) => {
    write('older', B);
    write('second', A);
    await toFile(B);
    await openPending(B, 'older');
    await type();
    await way();
    const between = pages();
    expect(between.slice(0, 3)).toEqual([LIST, 'file of B', 'older']);
    await openPending(A, 'second');
    expect([pages(), typed()]).toEqual([[...between, 'second'], ['3', '']]);
    while (pages().length > 3) await act(async () => { nav.goBack(); });
    await settle();
    expect([pages(), typed(), boxes()]).toEqual([[LIST, 'file of B', 'older'], TYPED, []]);
  });
});

describe('3: the draft that is asked for is open already', () => {
  it('3: opened again from the file a push message brought: the page that is there comes, with its changes', async () => {
    write('older', B);
    await toFile(B);
    await openPending(B, 'older');
    await type();
    await pushOpens(B);
    await openPending(B, 'older');
    expect([pages(), typed(), boxes()]).toEqual([[LIST, 'file of B', 'file of B', 'older'], TYPED, []]);
    await back();
    await choose('Discard edits?', 'Keep editing');
    expect([pages().pop(), typed()]).toEqual(['older', TYPED]);
  });

  it.each([['in front', false], ['under the file of another client', true]])('3: the coach found it first, in the pending ones, and typed; then the answer comes with the page %s', async (_, covered) => {
    await toFile(A);
    await ask(A);
    write('new', A);
    await openPending(A, 'new');
    await type();
    if (covered) await pushOpens(B);
    await arrives('new');
    expect([pages(), typed(), boxes()]).toEqual([[LIST, 'file of A', ...(covered ? ['file of B'] : []), 'new'], TYPED, []]);
  });
});

describe('4: the box "Save edits first?" is up when the new draft comes', () => {
  describe.each(WHOSE)('over the draft of %s', (_, of) => {
    it.each<[string, unknown[]]>([
      ['Save and approve', [['edit', 'older', { days: daysOf('older', 5, { rir: null, rpe: null }), week_notes: [{ week: 1, notes: 'easy' }] }], ['approve', 'older']]],
      ['Discard and approve', [['approve', 'older']]],
    ])('4: "%s" answers for the older draft, with its own days, and the new one is untouched', async (choice, expected) => {
      await inOlderDraftOf(of);
      await type();
      await fireEvent.press(page().getByLabelText('Approve draft'));
      expect(boxes()).toEqual(['Save edits first?']);
      await newOne();
      await choose('Save edits first?', choice);
      expect(sent()).toEqual(expected);
      expect(alert.mock.calls[alert.mock.calls.length - 1][1]).toContain(`${NAME[of]} does not see it`);
      await choose('Saved to library', 'OK');
      expect([pages(), typed()]).toEqual([[LIST, file(of), 'new'], ['3', '']]);
      expect(page().getByDisplayValue('Squat of new')).toBeTruthy();
      expect(sent()).toEqual(expected);
    });
  });
});

describe('5: OK after the answer takes that draft away and nothing else', () => {
  const OVER: [string, () => Promise<void>, string[]][] = [
    ['nothing over it', async () => undefined, []],
    ['the file of a client over it, which a push message opened', () => pushOpens(A), ['file of A']],
    ['the new draft over it', newOne, ['new']],
  ];
  it.each(OVER)('5: Approve, with %s', async (_, over, left) => {
    await inOlderDraftOf(B);
    await fireEvent.press(page().getByLabelText('Approve draft'));
    await settle();
    await over();
    await choose('Saved to library', 'OK');
    expect([pages(), sent()]).toEqual([[LIST, 'file of B', ...left], [['approve', 'older']]]);
  });

  const reject = async () => {
    await fireEvent.changeText(screen.getByLabelText('Rejection reason'), 'Too heavy');
    const form = screen.getByText('Add a reason for rejecting this draft.').parent as Parameters<typeof within>[0];
    await fireEvent.press(within(form).getByText('Reject'));
    await settle();
  };
  it.each(OVER)('5: Reject, with %s', async (_, over, left) => {
    await inOlderDraftOf(B);
    await fireEvent.press(page().getByLabelText('Reject draft'));
    await reject();
    await over();
    await choose('Rejected', 'OK');
    expect([pages(), sent()]).toEqual([[LIST, 'file of B', ...left], [['reject', 'older', 'Too heavy']]]);
  });

  it('5: the new draft comes while the reason for a Reject is being typed: the older one is rejected, and it goes', async () => {
    await inOlderDraftOf(B);
    await fireEvent.press(page().getByLabelText('Reject draft'));
    await newOne();
    await reject();
    expect(sent()).toEqual([['reject', 'older', 'Too heavy']]);
    await choose('Rejected', 'OK');
    expect(pages()).toEqual([LIST, 'file of B', 'new']);
  });
});

it.each([['has been read', false], ['is still being read', true]])('6: a new insight comes while an older one of another client is open and %s: each page shows its own', async (_, reading) => {
  write('older', B, INSIGHT);
  const read = later<void>();
  if (reading) slow.older = read.p;
  await toFile(A);
  await ask(A, INSIGHT);
  await act(async () => { nav.goBack(); });
  await toFile(B);
  await openPending(B, 'older');
  write('new', A, INSIGHT);
  await arrives('new');
  read.yes();
  await settle();
  const shows = () => ['Insight older', 'Insight new', 'For Avery Stone', 'For Blake Moss'].filter((words) => page('client-insight').queryByText(words));
  expect([pages(), shows()]).toEqual([[LIST, 'file of B', 'older', 'new'], ['Insight new', 'For Avery Stone']]);
  await fireEvent.press(page('client-insight').getByLabelText('Back'));
  await settle();
  expect([pages(), shows()]).toEqual([[LIST, 'file of B', 'older'], ['Insight older', 'For Blake Moss']]);
});

describe('8: "Discard edits?" is asked once for each page with changes', () => {
  const twoWithChanges = async () => {
    await inOlderDraftOf(B);
    await type();
    await newOne();
    await type('4', 'hard');
  };
  it('8: Back from the new one, then from the older one', async () => {
    await twoWithChanges();
    await back();
    expect([pages().pop(), boxes()]).toEqual(['new', ['Discard edits?']]);
    await choose('Discard edits?', 'Discard');
    expect([pages(), typed(), boxes()]).toEqual([[LIST, 'file of B', 'older'], TYPED, ['Discard edits?']]);
    await back();
    await choose('Discard edits?', 'Discard');
    expect([pages(), boxes()]).toEqual([[LIST, 'file of B'], ['Discard edits?', 'Discard edits?']]);
  });

  it.each<[string, string, () => Promise<void>, string[]]>([
    ['the new draft of another client', B, newOne, ['new']],
    ['the new draft of the same client', A, newOne, ['new']],
    ['the file of a client, which a push message opened,', B, () => pushOpens(A), ['file of A']],
  ])('8: the question is up when %s comes over the page: "Discard" takes away the draft it asks about, and nothing else', async (_, of, over, left) => {
    await inOlderDraftOf(of);
    await type();
    await back();
    await over();
    expect([pages(), boxes()]).toEqual([[LIST, file(of), 'older', ...left], ['Discard edits?']]);
    await choose('Discard edits?', 'Discard');
    expect([pages(), boxes(), sent()]).toEqual([[LIST, file(of), ...left], ['Discard edits?'], []]);
  });

  it('8: both are left at once, back to the list of clients: one question after the other, and "Keep editing" loses nothing', async () => {
    await twoWithChanges();
    const toList = () => act(async () => { nav.dispatch(StackActions.popToTop()); });
    await toList();
    await choose('Discard edits?', 'Discard');
    expect([pages().length, boxes().length]).toEqual([4, 2]);
    await choose('Discard edits?', 'Keep editing');
    expect([pages(), typed()]).toEqual([[LIST, 'file of B', 'older', 'new'], ['4', 'hard']]);
    await toList();
    await choose('Discard edits?', 'Discard');
    await choose('Discard edits?', 'Discard');
    expect([pages(), boxes().length]).toEqual([[LIST], 4]);
  });
});

describe('J: from another tab to the list of clients, with a draft open in Clients', () => {
  const tapIn = async (tab: string, params: object | undefined, label: string) => {
    await act(async () => { nav.navigate(tab, params); });
    await settle();
    await fireEvent.press(screen.getByText(label));
    await settle();
  };
  const WAYS: [string, () => Promise<void>, object | undefined][] = [
    ['Home, "Clients"', () => tapIn('CommandCenter', undefined, 'Home: Clients'), undefined],
    ['Home, "Needs you"', () => tapIn('CommandCenter', undefined, 'Home: Needs you'), { view: 'needs' }],
    ['"Review clients" after an import', () => tapIn('SettingsStack', { screen: 'ImportData', initial: false }, 'Review clients'), undefined],
  ];
  const front = () => [nav.getRootState().routes[nav.getRootState().index].name, nav.getCurrentRoute()?.name];

  it.each(WAYS)('J1: %s asks over the draft with changes; "Keep editing" keeps them, "Discard" opens the list', async (_, way, params) => {
    write('older', B);
    await toFile(B);
    await openPending(B, 'older');
    await type();
    await way();
    expect([boxes(), front(), pages(), typed()]).toEqual([['Discard edits?'], ['ClientsStack', 'AIWorkoutDraft'], [LIST, 'file of B', 'older'], TYPED]);
    await choose('Discard edits?', 'Keep editing');
    expect([front(), pages(), typed()]).toEqual([['ClientsStack', 'AIWorkoutDraft'], [LIST, 'file of B', 'older'], TYPED]);
    await way();
    await choose('Discard edits?', 'Discard');
    expect([boxes().length, front(), pages(), nav.getCurrentRoute()?.params]).toEqual([2, ['ClientsStack', 'ClientsList'], [LIST], params]);
    expect(sent()).toEqual([]);
  });

  it.each(WAYS)('J2: %s with two drafts with changes asks for each of them, and one "Keep editing" keeps both', async (_, way) => {
    await inOlderDraftOf(B);
    await type();
    await newOne();
    await type('4', 'hard');
    await way();
    await choose('Discard edits?', 'Discard');
    expect(boxes().length).toBe(2);
    await choose('Discard edits?', 'Keep editing');
    expect([pages(), typed()]).toEqual([[LIST, 'file of B', 'older', 'new'], ['4', 'hard']]);
    await back();
    await choose('Discard edits?', 'Discard');
    expect([pages(), typed()]).toEqual([[LIST, 'file of B', 'older'], TYPED]);
  });

  it.each(WAYS)('J3: %s asks also when the draft with changes lies under the file a push message opened', async (_, way) => {
    write('older', B);
    await toFile(B);
    await openPending(B, 'older');
    await type();
    await pushOpens(A);
    await way();
    expect([boxes(), pages()]).toEqual([['Discard edits?'], [LIST, 'file of B', 'older', 'file of A']]);
    await choose('Discard edits?', 'Discard');
    expect([boxes().length, front(), pages()]).toEqual([1, ['ClientsStack', 'ClientsList'], [LIST]]);
  });

  it.each(WAYS)('J4: %s asks nothing when nothing was typed, and nothing with only the list open: there it is one list', async (_, way, params) => {
    await way();
    const atList = [[], ['ClientsStack', 'ClientsList'], [LIST], params];
    expect([boxes(), front(), pages(), nav.getCurrentRoute()?.params]).toEqual(atList);
    write('older', B);
    await toFile(B);
    await openPending(B, 'older');
    await way();
    expect([boxes(), front(), pages(), nav.getCurrentRoute()?.params]).toEqual(atList);
  });
});

describe('S: typed on while a save is on its way', () => {
  /** The next save of the draft waits; its answer holds the draft as it is stored then, or nothing. */
  const holdSave = () => {
    const save = later<{ data: object }>();
    mockPost.mockReturnValueOnce(save.p);
    return async (full: boolean) => {
      const patch = mockPost.mock.calls[mockPost.mock.calls.length - 1][1].patch;
      await act(async () => { save.yes({ data: full ? { draftId: 'older', type: PROGRAM, generatedPayload: { summary: 'Program older', ...patch } } : {} }); });
      await settle();
    };
  };
  const days = (sets: number) => daysOf('older', sets, { rir: null, rpe: null });
  const edit = (sets: number, notes: string) => ['edit', 'older', { days: days(sets), week_notes: [{ week: 1, notes }] }];
  const LATER = ['6', 'easy, then more'];
  const openOlder = async () => {
    write('older', B);
    await toFile(B);
    await openPending(B, 'older');
    await type();
  };

  it.each([['the draft as it is stored', true], ['nothing of the draft', false]])('S1: "Save edits", its answer holds %s: the later words stay, are not called saved, and the next save sends them', async (_, full) => {
    await openOlder();
    const answers = holdSave();
    await fireEvent.press(page().getByLabelText('Save edits'));
    await type(...(LATER as [string, string]));
    await answers(full);
    expect([typed(), boxes()]).toEqual([LATER, ['Saved']]);
    await back();
    await choose('Discard edits?', 'Keep editing');
    await fireEvent.press(page().getByLabelText('Save edits'));
    await settle();
    expect([sent(), typed()]).toEqual([[edit(5, 'easy'), edit(6, 'easy, then more')], LATER]);
    await back();
    expect([pages(), boxes()]).toEqual([[LIST, 'file of B'], ['Saved', 'Discard edits?', 'Saved']]);
  });

  it('S2: "Save and approve": nothing is approved without the later words, and Approve asks again', async () => {
    await openOlder();
    const answers = holdSave();
    await fireEvent.press(page().getByLabelText('Approve draft'));
    await act(async () => { alert.mock.calls[0][2]?.find((b) => b.text === 'Save and approve')?.onPress?.(); });
    await type(...(LATER as [string, string]));
    await answers(true);
    expect([typed(), boxes(), sent()]).toEqual([LATER, ['Save edits first?', 'Saved'], [edit(5, 'easy')]]);
    await fireEvent.press(page().getByLabelText('Approve draft'));
    await choose('Save edits first?', 'Save and approve');
    expect(sent()).toEqual([edit(5, 'easy'), edit(6, 'easy, then more'), ['approve', 'older']]);
  });

  it('S3: nothing typed meanwhile: the boxes show what is stored, and Back asks nothing', async () => {
    await openOlder();
    await type('500', 'easy'); // more than a plan can hold: the stored number stays
    const answers = holdSave();
    await fireEvent.press(page().getByLabelText('Save edits'));
    await answers(true);
    expect(typed()).toEqual(['3', 'easy']);
    await back();
    expect([pages(), boxes()]).toEqual([[LIST, 'file of B'], ['Saved']]);
  });

  it.each([['the draft as it is stored', true], ['nothing of the draft', false]])('S4: Approve waits while a save is on its way; once its answer, with %s, is there, one tap approves', async (_, full) => {
    await openOlder();
    const answers = holdSave();
    await fireEvent.press(page().getByLabelText('Save edits'));
    await fireEvent.press(page().getByLabelText('Approve draft'));
    expect([boxes(), sent()]).toEqual([[], [edit(5, 'easy')]]);
    await answers(full);
    await fireEvent.press(page().getByLabelText('Approve draft'));
    await settle();
    expect([boxes().includes('Save edits first?'), sent()]).toEqual([false, [edit(5, 'easy'), ['approve', 'older']]]);
  });

  it('S5: both buttons in one moment, and the save is answered while "Save edits first?" stands: "Save and approve" approves, once', async () => {
    await openOlder();
    const answers = holdSave();
    await act(async () => {
      const both = ['Save edits', 'Approve draft'].map((label) => page().getByLabelText(label).props);
      for (const { onClick } of both) onClick({ stopPropagation: () => undefined });
    });
    expect(boxes()).toEqual(['Save edits first?']);
    await answers(true);
    await choose('Save edits first?', 'Save and approve');
    expect([sent(), typed()]).toEqual([[edit(5, 'easy'), edit(5, 'easy'), ['approve', 'older']], TYPED]);
  });
});
