/**
 * COACH-COMMUNITY-NAME-M: "The top says Sam's Strength Club, and I typed it once." The coach's real Community Home, its
 * sheet behind the name and the sheet "Community name", over React Native's own Modal as an iPhone takes it
 * (testSupport/phoneWindows). Only the HTTP edge, the phone's store, the haptics and the page's neighbours are made up.
 * The answers are growth-project-backend's own (b#1460: PATCH /community/workspaces/:id, `named`, `suggested_name`).
 */
import React from 'react';
import { AccessibilityInfo, Alert, Platform, StyleSheet } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { as, freshPhone, later, phone, say } from '../../../../testSupport/phoneWindows';
import { crisisButtons, drawnText, reachOut } from '../../../../testSupport/crisisCall';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../../testSupport/phoneWindows').HOST);
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockGet = jest.fn();
const mockPatch = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), patch: (...a: unknown[]) => mockPatch(...a), post: jest.fn(), delete: jest.fn() },
}));
jest.mock('../../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] };
  return { ...jest.requireActual('../../../../storage/mmkv'), cacheStorage: store, prefsStorage: store };
});
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
const mockTicks = { selection: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), heavyImpact: jest.fn() };
jest.mock('../../../../ui/haptics/haptics.service', () => ({ get HapticService() { return mockTicks; } }));
const mockGo = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockGo, goBack: jest.fn(), setParams: jest.fn(), getState: () => ({ routeNames: ['CoachCommunityInbox', 'CoachCommunityModeration', 'CoachCommunityEditLayout'] }) }),
  useRoute: () => ({ params: {} }),
  useIsFocused: () => true,
  useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(run, [run]),
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-sam', name: 'Sam Rivera' }) }));
jest.mock('../../../../screens/community/CoachActivityTab', () => ({ __esModule: true, default: () => null, useActivityCount: () => ({ count: 0, refetch: jest.fn() }) }));

import CoachSpacesHomeScreen from '../../../../screens/community/CoachSpacesHomeScreen';
import { communityKeys } from '../../../../hooks/useCommunity';
import { communityApi } from '../../../../api/communityApi';
import { clearUserCache, setUserCache } from '../../../../lib/userCache';

const LINE = 'If you are in danger, call 911. If you are struggling emotionally, call or text 988.';
const REFUSED = 'This message was not posted because it appears to contain abusive or explicit language. Please rephrase it.';
const RULE = 'Use 2 to 60 characters.';
const WS = '11111111-1111-4111-8111-111111111111';
const URL = `/community/workspaces/${WS}`;
const KEY = [...communityKeys.all, 'workspace', WS];
const CLUB = "Sam's Strength Club";
/** What the server answers its coach (community-workspace.dto.ts). */
const community = (more: object = {}) => ({
  feature_flag_state: 'enabled', id: WS, name: 'Community', owner_coach_user_id: 'coach-sam', dm_enabled_default: true, created_at: '2026-10-01T00:00:00.000Z',
  access: 'owner', named: false, coach: { id: 'coach-sam', first_name: 'Sam', photo_url: null }, suggested_name: CLUB, ...more,
});
const named = (name: string, more: object = {}) => community({ name, named: true, ...more });
const refusal = (status: number, data: object) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: { statusCode: status, ...data }, headers: {} } });
const COHORT = { id: '22222222-2222-4222-8222-222222222222', workspace_id: WS, name: 'Everyone', member_count: 3, is_default: true, kind: 'chat', visibility: 'clients', unread_count: 0 };

type View = Awaited<ReturnType<typeof render>>;
let server: unknown;
let qc: QueryClient;
const NEVER = new Promise<never>(() => undefined);
const reads = () => mockGet.mock.calls.filter(([url]) => url === URL).length;
const seen = () => phone.up?.props.testID ?? 'the page';
const at = (view: View, id: string) => view.getByTestId(id, { includeHiddenElements: true });
const tap = (view: View, id: string) => say(() => fireEvent.press(at(view, id)));
const type = (view: View, words: string) => say(() => fireEvent.changeText(at(view, 'community-name-field'), words));
const done = (view: View) => say(() => fireEvent(at(view, 'community-name-field'), 'submitEditing'));
const typed = (view: View) => at(view, 'community-name-field').props.value;
const top = (view: View) => drawnText(at(view, 'coach-home-name-text'));
/** What the button on top draws before the name: the letter in its tile. */
const letter = (view: View) => drawnText(at(view, 'coach-home-name')).slice(0, -top(view).length);
const why = (view: View) => { const line = view.queryByTestId('community-name-why', { includeHiddenElements: true }); return line && drawnText(line); };
const off = (view: View) => at(view, 'community-name-save').props.accessibilityState;
const home = async (answer: unknown) => {
  server = answer;
  const view = await render(<QueryClientProvider client={qc}><CoachSpacesHomeScreen /></QueryClientProvider>);
  await later(100);
  return view;
};
/** The save waits until the test hands over the server's answer, and the server has it from then on. */
const slowly = () => {
  let arrive: (value: unknown) => void = () => undefined;
  mockPatch.mockImplementation(() => new Promise((resolve) => { arrive = resolve; }));
  return (data: unknown) => say(() => { server = data; arrive({ data }); });
};
const menu = async (view: View) => { await tap(view, 'coach-home-name'); await later(600); };
/** The sheet behind the name goes, then "Community name" comes. */
const sheet = async (answer: unknown) => {
  const view = await home(answer);
  await menu(view);
  await tap(view, 'coach-home-menu-name');
  await later(1000);
  expect(seen()).toBe('community-name-window');
  return view;
};

beforeEach(async () => {
  freshPhone();
  jest.clearAllMocks();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/community/me') return { data: { feature_flag_state: 'enabled', workspace_id: WS, membership: null, unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
      flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } } };
    if (url === URL) return { data: await server };
    if (url.startsWith('/community/cohorts')) return { data: { cohorts: [COHORT] } };
    if (url.startsWith('/community/moderation')) return { data: { items: [] } };
    if (url.startsWith('/community/me/coach-inbox')) return { data: { items: [], next_cursor: null } };
    throw refusal(404, {});
  });
  mockPatch.mockImplementation(async (_url: string, { name }: { name: string }) => { server = named(name); return { data: server }; });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  await setUserCache({ id: 'coach-sam', email: 'coach@example.test', name: 'Sam Rivera', role: 'coach' } as never);
});
afterEach(async () => {
  await clearUserCache();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('the row behind the name', () => {
  it('stands first, with the name on top at its right, and a reader hears both', async () => {
    const view = await home(named('Northside'));
    await menu(view);
    const rows = view.getAllByTestId(/^coach-home-menu-(name|inbox|reports|layout)$/, { includeHiddenElements: true });
    expect(rows.map((r) => r.props.testID)).toEqual(['coach-home-menu-name', 'coach-home-menu-inbox', 'coach-home-menu-reports', 'coach-home-menu-layout']);
    expect(rows[0].props.accessibilityLabel).toBe('Community name, Northside');
    const value = within(rows[0]).getByText('Northside', { includeHiddenElements: true });
    expect(value.props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(value.props.style)).toMatchObject({ textAlign: 'right', fontSize: 14, lineHeight: 19 });
  });

  it('nobody has chosen one: the row says what the top says, and the Home asks for nothing', async () => {
    const view = await home(community());
    expect(top(view)).toBe("Sam's community");
    expect(view.queryByText(/community name/i, { includeHiddenElements: true })).toBeNull();
    await menu(view);
    expect(at(view, 'coach-home-menu-name').props.accessibilityLabel).toBe("Community name, Sam's community");
  });

  it.each([
    ['an older server, which sends no `named`', { feature_flag_state: 'enabled', id: WS, name: 'Community', access: 'owner' }],
    ['a person who may not change it', named('Northside', { access: 'member' })],
    ['the owner of the app in a coach\'s community', named('Northside', { access: 'forbidden' })],
  ])('is not drawn for %s; the others stay', async (_who, answer) => {
    const view = await home(answer);
    await menu(view);
    expect(view.queryByTestId('coach-home-menu-name', { includeHiddenElements: true })).toBeNull();
    expect(at(view, 'coach-home-menu-inbox')).toBeTruthy();
  });

  it('the other rows still open their page', async () => {
    const view = await home(community());
    await menu(view);
    await tap(view, 'coach-home-menu-inbox');
    await later(600);
    expect([seen(), mockGo.mock.calls]).toEqual(['the page', [['CoachCommunityInbox', undefined]]]);
  });
});

describe('the sheet', () => {
  it('starts with the suggested name while nobody has chosen one, then with the chosen one, afresh at every opening', async () => {
    const view = await sheet(community());
    expect(typed(view)).toBe(CLUB);
    expect(at(view, 'community-name-field').props).toMatchObject({ accessibilityLabel: 'Community name', autoFocus: true, returnKeyType: 'done' });
    expect(view.getByText('Your clients see this at the top.', { includeHiddenElements: true })).toBeTruthy();
    await tap(view, 'community-name-save');
    await later(1000);
    await menu(view);
    await tap(view, 'coach-home-menu-name');
    await later(1000);
    await type(view, 'Something else');
    await tap(view, 'community-name-scrim');
    await later(1000);
    await menu(view);
    await tap(view, 'coach-home-menu-name');
    await later(1000);
    expect(typed(view)).toBe(CLUB);
    expect(mockPatch).toHaveBeenCalledTimes(1);
  });

  it('is empty when the server has no name to suggest', async () => {
    const view = await sheet(community({ suggested_name: null }));
    expect([typed(view), off(view)]).toEqual(['', { disabled: true, busy: false }]);
    expect(why(view)).toBeNull();
  });

  it('one letter cannot be saved: Save is off, Done says the rule, and the next letter takes the rule away', async () => {
    const view = await sheet(community());
    for (const short of ['', ' ', 'S', ' S  ']) {
      await type(view, short);
      expect(off(view)).toEqual({ disabled: true, busy: false });
      await tap(view, 'community-name-save');
      await done(view);
      expect([typed(view), why(view)]).toEqual([short, RULE]);
    }
    await type(view, 'Sa');
    expect([off(view), why(view)]).toEqual([{ disabled: false, busy: false }, null]);
    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockTicks.success).not.toHaveBeenCalled();
  });

  it('sixty characters as a person counts them; the sixty-first says the rule at once and cuts nothing', async () => {
    const view = await sheet(community());
    const arm = '\u{1F4AA}';
    for (const [text, fits] of [['a'.repeat(60), true], ['a'.repeat(61), false], [arm.repeat(60), true], [arm.repeat(61), false], [arm, false], [arm + arm, true]] as const) {
      await type(view, text);
      expect([typed(view), off(view).disabled]).toEqual([text, !fits]);
      expect(why(view)).toBe(text.startsWith('a'.repeat(61)) || text === arm.repeat(61) ? RULE : null);
    }
    expect(at(view, 'community-name-field').props.maxLength).toBeUndefined();
  });

  it('one Save sends one call with the tidied name, however often it is pressed, and gives one tick', async () => {
    const view = await sheet(community());
    await type(view, "  Sam's   Strength\u00a0 Club ");
    mockTicks.softImpact.mockClear(); // the taps that led here
    const answer = slowly();
    await tap(view, 'community-name-save');
    await tap(view, 'community-name-save');
    await done(view);
    await answer(named(CLUB));
    await later(1000);
    expect(mockPatch.mock.calls).toEqual([[URL, { name: CLUB }, { headers: { 'Idempotency-Key': expect.any(String) } }]]);
    expect(Object.entries(mockTicks).flatMap(([name, fn]) => fn.mock.calls.map(() => name))).toEqual(['success']);
    expect(seen()).toBe('the page');
  });

  it('Done on the keyboard saves too; a chosen name that did not change closes the sheet and sends nothing', async () => {
    const view = await sheet(named('Northside'));
    await done(view);
    await later(1000);
    expect([seen(), mockPatch.mock.calls.length, mockTicks.success.mock.calls.length]).toEqual(['the page', 0, 0]);
    await menu(view);
    await tap(view, 'coach-home-menu-name');
    await later(1000);
    await type(view, 'Southside');
    await done(view);
    await later(1000);
    expect([seen(), top(view)]).toEqual(['the page', 'Southside']);
  });

  it('while the name is on its way nothing closes the sheet, and the button says it is busy', async () => {
    const view = await sheet(community());
    const answer = slowly();
    await tap(view, 'community-name-save');
    await tap(view, 'community-name-scrim');
    await say(() => fireEvent(at(view, 'community-name-window'), 'requestClose'));
    await say(() => fireEvent(at(view, 'community-name-sheet'), 'accessibilityEscape'));
    await later(1000);
    expect([seen(), off(view)]).toEqual(['community-name-window', { disabled: true, busy: true }]);
    await answer(named(CLUB));
    await later(1000);
    expect([seen(), top(view)]).toEqual(['the page', CLUB]);
  });

  // LS C3: what was typed then was thrown away by the answer.
  it('while the name is on its way it cannot be changed; after a refusal it can', async () => {
    const view = await sheet(community());
    const editable = () => at(view, 'community-name-field').props.editable;
    expect(editable()).toBe(true);
    let refuse: (e: unknown) => void = () => undefined;
    mockPatch.mockImplementationOnce(() => new Promise((_resolve, reject) => { refuse = reject; }));
    await tap(view, 'community-name-save');
    await later(100);
    expect([editable(), typed(view)]).toEqual([false, CLUB]);
    await say(() => refuse(refusal(429, {})));
    await later(1000);
    expect([editable(), typed(view)]).toEqual([true, CLUB]);
  });
});

describe('the Home after a Save', () => {
  it('the name and its letter change at once, before anything is read again, for the coach and for the client', async () => {
    const view = await sheet(community({ suggested_name: 'Northside' }));
    // The client's page reads the same place (useCommunityWorkspace).
    const client = new QueryObserver<{ name: string }>(qc, { queryKey: KEY, queryFn: () => communityApi.getWorkspace(WS), staleTime: 300_000 });
    const names: string[] = [];
    const leave = client.subscribe((r) => { if (r.data) names.push(r.data.name); });
    const before = reads();
    mockPatch.mockImplementation(async (_url: string, { name }: { name: string }) => { server = NEVER; return { data: named(name) }; });
    expect([top(view), letter(view)]).toEqual(["Sam's community", 'S']);
    await tap(view, 'community-name-save');
    await later(1000);
    expect([top(view), letter(view)]).toEqual(['Northside', 'N']);
    expect(names.at(-1)).toBe('Northside');
    expect(reads()).toBe(before + 1);
    leave();
  });

  it('a read that was on its way before the Save cannot bring the old name back', async () => {
    const view = await sheet(community());
    let old: (value: unknown) => void = () => undefined;
    server = new Promise((resolve) => { old = resolve; });
    await say(() => { void qc.invalidateQueries({ queryKey: KEY }); });
    await tap(view, 'community-name-save');
    await say(() => old(community()));
    await later(1000);
    expect(top(view)).toBe(CLUB);
  });

  // LS C4, LO C2: the server has the name, the phone never heard of it.
  it('a Save whose answer was lost: the name is read again, so the old one does not stay on top', async () => {
    const view = await sheet(named('Northside'));
    const before = reads();
    mockPatch.mockImplementationOnce(async (_url: string, { name }: { name: string }) => { server = named(name); throw Object.assign(new Error('Network Error'), { isAxiosError: true }); });
    await type(view, CLUB);
    await tap(view, 'community-name-save');
    await later(1000);
    expect([seen(), typed(view), top(view), reads()]).toEqual(['community-name-window', CLUB, CLUB, before + 1]);
    // Back to the name the sheet began with: the server has another one by now, so this is sent.
    await type(view, 'Northside');
    await tap(view, 'community-name-save');
    await later(1000);
    expect([seen(), top(view), mockPatch.mock.calls.length]).toEqual(['the page', 'Northside', 2]);
  });

  it.each([
    ["\u{1F1FA}\u{1F1F8} Sam's Club", 'S'],
    ['\u{1F1FA}\u{1F1F8}\u{1F1E9}\u{1F1EA}', '\u{1F1FA}\u{1F1F8}'],
    ['\u{1F4AA}\u{1F3FD} lift', 'L'],
  ])('the tile of %s holds %s, never half a flag', async (name, sign) => {
    const view = await home(named(name));
    expect([top(view), letter(view)]).toEqual([name, sign]);
  });
});

describe('a refused name', () => {
  it.each([
    ['the rule', refusal(400, { message: [RULE] }), RULE],
    ['the words', refusal(422, { code: 'community.content.rejected', message: REFUSED }), REFUSED],
    ['no connection', Object.assign(new Error('Network Error'), { isAxiosError: true }), 'You appear to be offline. Check your connection, then try again.'],
    ['too often', refusal(429, {}), 'You are doing that a little too often. Wait a minute, then try again.'],
  ])('%s: what was typed stays, the reason stands under it and is spoken, the Home keeps its name, and the next Save works', async (_what, error, words) => {
    const view = await sheet(community());
    await type(view, ' North  side ');
    mockPatch.mockRejectedValueOnce(error);
    await tap(view, 'community-name-save');
    await later(1000);
    expect([seen(), typed(view), why(view), top(view)]).toEqual(['community-name-window', ' North  side ', words, "Sam's community"]);
    expect((AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls).toEqual([[words]]);
    expect([mockTicks.error.mock.calls.length, mockTicks.success.mock.calls.length]).toEqual([1, 0]);
    expect(off(view)).toEqual({ disabled: false, busy: false });
    await type(view, 'Northside');
    await tap(view, 'community-name-save');
    await later(1000);
    expect([seen(), top(view)]).toEqual(['the page', 'Northside']);
  });

  it('Android reads the reason by itself, so nothing is announced twice', async () => {
    as('android');
    const view = await sheet(community());
    mockPatch.mockRejectedValueOnce(refusal(429, {}));
    await tap(view, 'community-name-save');
    await later(1000);
    expect(at(view, 'community-name-why').props.accessibilityLiveRegion).toBe('assertive');
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });
});

describe('a name the crisis check knows (crisis_flag), as every other community text', () => {
  it.each(['ios', 'android'])('%s: a saved one shows the 911 and 988 line once, on an iPhone after the sheet has gone, and it is kept nowhere', async (os) => {
    as(os);
    const view = await sheet(community());
    mockPatch.mockImplementation(async (_url: string, { name }: { name: string }) => ({ data: named(name, { crisis_flag: true }) }));
    server = NEVER;
    await tap(view, 'community-name-save');
    await later(50);
    expect(Alert.alert).toHaveBeenCalledTimes(Platform.OS === 'ios' ? 0 : 1);
    await later(1000);
    expect((Alert.alert as jest.Mock).mock.calls).toEqual([['', LINE, crisisButtons(os as 'ios')]]);
    expect(top(view)).toBe(CLUB);
    expect(JSON.stringify([qc.getQueryCache().getAll().map((q) => q.state.data), qc.getMutationCache().getAll().map((m) => m.state.data)])).not.toContain('crisis_flag');
  });

  it('a refused one leads with the line, its numbers open, and nothing lies over them', async () => {
    const view = await sheet(community());
    mockPatch.mockRejectedValueOnce(refusal(422, { code: 'community.content.rejected', message: REFUSED, crisis_flag: true }));
    await tap(view, 'community-name-save');
    await later(1000);
    const line = at(view, 'community-name-why');
    expect(why(view)).toBe(`${LINE}\n\n${REFUSED}`);
    expect(within(line).getAllByRole('link', { includeHiddenElements: true }).map(drawnText)).toEqual(['call 911', 'call or text 988']);
    expect(line.props.accessibilityLabel).toBe(`${LINE}\n\n${REFUSED}`.replace('call 911', 'call 9 1 1'));
    expect((AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls).toEqual([[`${LINE}\n\n${REFUSED}`]]);
    const own = (StyleSheet.flatten(line.props.style) ?? {}) as Record<string, unknown>;
    expect(Object.keys(own).filter((k) => /^(padding|border)/.test(k))).toEqual([]);
    expect(reachOut(line as never)).toEqual([]);
    await type(view, 'Sam');
    expect(why(view)).toBe(`${LINE}\n\n${REFUSED}`); // stays while the coach writes another
  });
});
