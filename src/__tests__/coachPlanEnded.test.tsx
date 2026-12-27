/**
 * "Plan ended last 7 days, {N}" on the coach Home (CHURN-M; ruling v3 6328335815 items 5-7; RENEWAL3 P1, P1-0, K1-K3):
 * b#1130's list, only when the server returns it; grouped by days since the end; a row opens to "Ask Roman to write"
 * (the Home's ask-first sheet, b#1130's draft route, nothing sent without Send) and "Message" (the chat in Messages).
 */
import React from 'react';
import { BackHandler, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import {
  groupPlanEnded, homeLabel, homeLine, homeParts, joinLine, messagedLine, parsePlanEndedPage, readPlanEnded, rowLine, rowParts, withoutBlocked,
  type PlanEndedRow,
} from '../screens/coach/home-v11/planEndedData';
import { KeepTail, keepTailPieces } from '../screens/coach/home-v11/KeepTail';
import { HomeSheet, reachOutAsk } from '../screens/coach/home-v11/DraftSheets';
import { forestPop } from '../theme/tokens';
import { romanFaceAsset } from '../components/roman/romanAvatarAssets';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import { prefsStorage } from '../storage/mmkv';

const [mockNavigate, mockGet, mockPost, mockApprove, mockReject] = Array.from({ length: 5 }, () => jest.fn());
const mockFocus = { home: true }; // whether the Home is the screen in front (false: another tab or a pushed screen)
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }) }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, isFocused: () => mockFocus.home }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => {
  const insets = { top: 47, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: jest.requireActual('react').createContext(insets) };
});
jest.mock('react-native-svg', () => {
  const R = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const El = ({ children, testID }: { children?: React.ReactNode; testID?: string }) => R.createElement(View, { testID }, children);
  return { __esModule: true, default: El, Circle: El };
});
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), mediumImpact: jest.fn(), selection: jest.fn() } }));
jest.mock('../services/commandCenterApi', () => ({ ...jest.requireActual('../services/commandCenterApi'), __USING_MOCK_DATA: false, commandCenterApi: { getOverview: jest.fn() } }));
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
  coachApi: { getUnreadCounts: () => Promise.resolve({ data: { total: 0, by_client: {} } }) },
}));
jest.mock('../api/coachAiExecutionApi', () => ({
  coachAiExecutionApi: { approveDraft: (id: string) => mockApprove(id), rejectDraft: (id: string) => mockReject(id) },
}));
const mockStore = { clients: [] as unknown[], filterStatus: 'active', loadError: null as string | null, loadClients: jest.fn(() => Promise.resolve()) };
jest.mock('../store/coachStore', () => {
  const useCoachStore = (sel: (s: typeof mockStore) => unknown) => sel(mockStore);
  useCoachStore.getState = () => mockStore;
  return { useCoachStore };
});
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../services/notificationsApi', () => ({ fetchUnreadCount: () => Promise.resolve(0) }));
jest.mock('../hooks/usePendingAiDrafts', () => ({ usePendingAiDrafts: () => ({ data: { drafts: [] }, refetch: jest.fn() }) }));
jest.mock('../config/featureFlags', () => ({ featureFlags: { coachHomeV11: true, romanChat: true, coachBrief: false, coachTabsV2: true } }));
jest.mock('../screens/coach/command-center/CoachHomeCards', () => ({ __esModule: true, default: () => null }));
jest.mock('../screens/coach/command-center/coachHomeSources', () => ({
  coachHomeSources: { monthSoFar: () => Promise.reject(new Error('x')), nextPayout: () => Promise.reject(new Error('x')), ltv: () => Promise.reject(new Error('x')), atRisk: () => Promise.resolve([]) },
}));
// eslint-disable-next-line @typescript-eslint/no-var-requires
const CommandCenterScreen = require('../screens/coach/command-center/CommandCenterScreen').default as React.ComponentType;

const row = (id: string, name: string, days: number, pkg = '12-week block', messaged: string | null = null) => ({
  client_id: id, first_name: name.split(' ')[0], name, avatar_url: null, ended_at: '2026-10-21T09:00:00Z', ended_on: '2026-10-21',
  days_since: days, group: days === 0 ? 'today' : 'this_week', package_name: pkg, last_coach_message_at: messaged,
});
const ROWS = [row('c1', 'Maya Ortiz', 0), row('c2', 'Dev Patel', 0, 'Monthly coaching'), row('c3', 'Sam Okafor', 1, 'Monthly coaching', '2026-10-20T15:00:00Z'), row('c4', 'Lena Fischer', 3), row('c5', 'Omar Haddad', 6)];
const page = (items: unknown[], extra: Record<string, unknown> = {}) => ({ time_zone: 'America/Los_Angeles', today: '2026-10-21', total: items.length, today_count: 0, items, next_cursor: null, ...extra });
let churned: () => Promise<unknown>;
let rosterSize = 30;
/** GET /users/blocks: the server's block list. On main its answer replaces this phone's copy (FX-872), so every
 *  fixture that blocks a client names the block here too, as the server does once Block is tapped. */
let serverBlocks: { blockedId: string; displayName: string; blockedAt: string }[] = [];
const http404 = () => Promise.reject(Object.assign(new Error('404'), { response: { status: 404, data: { code: 'PLAN_RENEWAL_OFF' } } }));

beforeEach(() => {
  jest.clearAllMocks();
  mockFocus.home = true;
  rosterSize = 30;
  serverBlocks = [];
  churned = () => Promise.resolve({ data: page(ROWS) });
  mockGet.mockImplementation((url: string) => (url === '/v1/coach/churned-clients' ? churned()
    : url === '/users/blocks' ? Promise.resolve({ data: { blocked: serverBlocks } })
    : Promise.resolve({ data: { roster_size: rosterSize, active_today: 21, check_in_rate_7day: 0.82, open_alerts: 0, at_risk_count: 0, win_streak_count: 0, unread_messages: 0, pending_actions: 0 } })));
  mockPost.mockResolvedValue({ data: { enabled: true, provider: 'anthropic', reply: 'Hi Maya, how did the block feel?', approval: { required: true, status: 'pending', draft_id: 'dr-9' }, reason: { kind: 'plan_ended' } } });
  mockApprove.mockResolvedValue({ ok: true });
  mockReject.mockResolvedValue({ ok: true });
});

/** ROMAN-FACE-M (#ALM-E119): what a mark draws: its pictures, and any letters in it. */
const drawnIn = (mark: Parameters<typeof within>[0]) => [mark.queryAll((n) => n.type === 'Image').map((n) => n.props.source), within(mark).queryAllByText(/./, { includeHiddenElements: true }).length];
const ROMANS_FACE = [[romanFaceAsset('neutral')], 0];
async function renderHome() {
  const view = await render(<CommandCenterScreen />);
  await waitFor(() => expect(view.queryAllByTestId(/^home-(hero-zero|hero-wins|hero-today|tiles)$/).length).toBeGreaterThan(0)); // the overview is in
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return view;
}
type View = Awaited<ReturnType<typeof renderHome>>;
const press = (v: View, ...ids: string[]) => ids.reduce((p, id) => p.then(() => fireEvent.press(v.getByTestId(id))), Promise.resolve());
const churnReads = () => mockGet.mock.calls.filter(([url]) => url === '/v1/coach/churned-clients').length;
/** KeepTail's pieces, in order: each word of the lead, the last one carrying the dot, then the tail whole (FX5-859). */
const drawn = (el: ReturnType<View['getByTestId']>) => within(el).getAllByText(/./, { includeHiddenElements: true }).map((t) => t.props.children as string);
const keepTail = (v: View, id: string) => drawn(v.getByTestId(id));

describe('plan ended: the read and its words', () => {
  it('reads every page, newest first, and is off on a 404 or an answer that is not the list', async () => {
    mockGet.mockResolvedValueOnce({ data: page(ROWS.slice(0, 2), { total: 3, next_cursor: 'k' }) }).mockResolvedValueOnce({ data: page(ROWS.slice(2, 3), { total: 3 }) });
    const all = await readPlanEnded();
    expect(mockGet.mock.calls).toEqual([['/v1/coach/churned-clients', { params: { take: 50 } }], ['/v1/coach/churned-clients', { params: { take: 50, cursor: 'k' } }]]);
    expect([all?.total, all?.items.map((r) => r.client_id)]).toEqual([3, ['c1', 'c2', 'c3']]);
    mockGet.mockImplementationOnce(http404);
    await expect(readPlanEnded()).resolves.toBeNull();
    mockGet.mockResolvedValueOnce({ data: { roster_size: 3 } });
    await expect(readPlanEnded()).resolves.toBeNull();
    mockGet.mockRejectedValueOnce(new Error('Network Error'));
    await expect(readPlanEnded()).rejects.toThrow('Network Error');
  });
  it('groups by days since the end (0, 1, 2 and more) and words each row', () => {
    const p = parsePlanEndedPage(page([...ROWS, { client_id: '', days_since: 0 }, row('c6', '', 2, '')]))!;
    expect(p.items.map((r) => r.client_id)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
    expect(groupPlanEnded(p.items).map((g) => [g.label, g.rows.length])).toEqual([['Today', 2], ['Yesterday', 1], ['Earlier this week', 3]]);
    const [maya, , sam, lena, , c6] = p.items as PlanEndedRow[];
    expect([rowLine(maya), rowLine(sam), rowLine(lena), rowLine(c6), homeLine(lena)]).toEqual([
      'Plan ended today · 12-week block', 'Plan ended 1 day ago · Monthly coaching', 'Plan ended 3 days ago · 12-week block', 'Plan ended 2 days ago', 'Lena Fischer · ended 3 days ago',
    ]);
    expect(c6.name).toBe('Unnamed client');
    // The tail the screen keeps whole: the same words, cut only at " · " (RENEWAL3's nowrap span).
    expect([rowParts(maya), rowParts(c6), homeParts(lena)]).toEqual([
      { lead: 'Plan ended today', tail: '12-week block' }, { lead: 'Plan ended 2 days ago', tail: '' }, { lead: 'Lena Fischer', tail: 'ended 3 days ago' },
    ]);
    expect([rowLine(maya), homeLine(lena)].join('').match(/[\u00a0\u2011\u2060]/)).toBeNull(); // the approved characters, no stand-ins
    expect(messagedLine('2026-10-20T15:00:00Z', 'America/Los_Angeles')).toBe('Messaged Oct 20');
    expect(homeLabel(p)).toBe('Plan ended last 7 days, 7. Maya Ortiz, plan ended today, and 6 more'); // the server's total stands
    expect(homeLabel({ ...p, total: 1, items: [maya] })).toBe('Plan ended last 7 days, 1. Maya Ortiz, plan ended today');
  });
});

describe('plan ended on the coach Home', () => {
  it('shows P1 under the rings with the newest client and opens the grouped list', async () => {
    const v = await renderHome();
    expect(v.getByTestId('home-plan-ended').props.accessibilityLabel).toBe('Plan ended last 7 days, 5. Maya Ortiz, plan ended today, and 4 more');
    expect(keepTail(v, 'home-plan-ended-line')).toEqual(['Maya', 'Ortiz ·', 'ended today']); // "ended today" stays whole; the dot ends its word
    await press(v, 'home-plan-ended');
    expect(keepTail(v, 'plan-ended-line-c1')).toEqual(['Plan', 'ended', 'today ·', '12-week block']); // the package stays whole; the dot ends its word
    expect(v.getByTestId('plan-ended-row-c1').props.accessibilityLabel).toBe('Maya Ortiz. Plan ended today · 12-week block');
    expect(v.getByTestId('plan-ended-list')).toBeTruthy();
    expect(v.getByText('NEWEST FIRST')).toBeTruthy();
    expect(['today', 'yesterday', 'week'].map((k) => v.getByTestId(`plan-ended-${k}`) && v.getByText(k === 'week' ? 'EARLIER THIS WEEK' : k.toUpperCase()).props.accessibilityLabel)).toEqual(['Today, 2', 'Yesterday, 1', 'Earlier this week, 2']);
    expect(v.getByText('Messaged Oct 20')).toBeTruthy();
    expect(churnReads()).toBe(2); // the Home's read, and a fresh one on open
    await press(v, 'plan-ended-back');
    await waitFor(() => expect(v.queryByTestId('plan-ended-list')).toBeNull());
  });
  it('shows P1-0, not a button, when nobody ended', async () => {
    churned = () => Promise.resolve({ data: page([]) });
    const v = await renderHome();
    expect(v.queryByTestId('home-plan-ended')).toBeNull();
    expect(v.getByTestId('home-plan-ended-none').props.accessibilityLabel).toBe('Plan ended last 7 days, 0. Clients whose plan ended show here, newest first.');
    expect(v.getByTestId('home-plan-ended-none').props.accessibilityRole).toBeUndefined();
  });
  it('draws no P1-0 on a Home with no clients yet', async () => {
    churned = () => Promise.resolve({ data: page([]) });
    rosterSize = 0;
    const v = await renderHome();
    expect(v.getByTestId('home-hero-zero')).toBeTruthy();
    expect([v.queryByTestId('home-plan-ended'), v.queryByTestId('home-plan-ended-none')]).toEqual([null, null]);
  });
  it.each([['off on this server (404)', http404], ['not loaded', () => Promise.reject(new Error('Network Error'))]])('shows nothing when the list is %s', async (_, answer) => {
    churned = answer;
    const v = await renderHome();
    expect([v.queryByTestId('home-plan-ended'), v.queryByTestId('home-plan-ended-none')]).toEqual([null, null]);
  });
  it('keeps the rows and says so quietly when a re-read fails', async () => {
    const v = await renderHome();
    churned = () => Promise.reject(new Error('Network Error'));
    await press(v, 'home-plan-ended');
    await waitFor(() => expect(v.getByText('This list could not load. Check your connection, then try again.')).toBeTruthy());
    expect(v.getByText('Maya Ortiz')).toBeTruthy();
  });
  it('opens a row to Message, which goes to the chat in Messages; nothing is sent', async () => {
    const v = await renderHome();
    await press(v, 'home-plan-ended', 'plan-ended-row-c2');
    expect(v.getByTestId('plan-ended-row-c2').props.accessibilityState).toEqual({ expanded: true });
    await press(v, 'plan-ended-message');
    expect(mockNavigate).toHaveBeenCalledWith('Messages', { screen: 'ClientMessages', params: { clientId: 'c2', clientName: 'Dev Patel', initialDraft: undefined }, initial: false });
    expect([mockPost.mock.calls, mockApprove.mock.calls]).toEqual([[], []]);
  });
  it("asks first, asks b#1130's draft route, and sends only on Send", async () => {
    const v = await renderHome();
    await press(v, 'home-plan-ended', 'plan-ended-row-c1');
    // K2's ask carries Roman's mark (Roman's face, #ALM-E119), hidden from screen readers: the button names Roman.
    const mark = within(v.getByTestId('plan-ended-ask')).getByTestId('roman-mark', { includeHiddenElements: true });
    expect([mark.props.importantForAccessibility, drawnIn(mark)]).toEqual(['no-hide-descendants', ROMANS_FACE]);
    await press(v, 'plan-ended-ask');
    expect(v.getByText('Ask Roman to write to Maya?')).toBeTruthy();
    // the K3 context chip: RN3-34 in KeepTail's pieces, as on P1/K2, so "12-week block" moves down whole at large text and
    // the dot ends line 1; the chip reads as one line
    expect(keepTail(v, 'home-draft-about-line')).toEqual(['Plan', 'ended', 'today ·', '12-week block']);
    expect(['accessible', 'accessibilityLabel'].map((k) => v.getByTestId('home-draft-about').props[k])).toEqual([true, 'Plan ended today · 12-week block']);
    const head = within(v.getByTestId('home-draft-head')); // K3a: Roman's deep head with the mark and "Roman" (RN3-33)
    expect([head.getByTestId('roman-mark', { includeHiddenElements: true }), head.getByText('ROMAN', { includeHiddenElements: true }), head.getByText('Ask Roman to write to Maya?')].every(Boolean)).toBe(true);
    // RENEWAL3 K3a/K3b: white body under the deep head (r2b.py `.ask`), and Roman's draft box white too (`.draft`; Sol m#866 B1)
    expect(StyleSheet.flatten(v.getByTestId('home-draft-sheet').props.style).backgroundColor).toBe('#FFFFFF');
    expect(mockPost).not.toHaveBeenCalled();
    await act(async () => { fireEvent.press(v.getByTestId('home-draft-ask')); });
    expect(mockPost).toHaveBeenCalledWith('/v1/coach/churned-clients/c1/draft', {});
    await waitFor(() => expect(v.getByTestId('home-draft-text').props.children).toBe('Hi Maya, how did the block feel?'));
    expect(StyleSheet.flatten(v.getByTestId('home-draft-box').props.style).backgroundColor).toBe('#FFFFFF');
    expect(mockApprove).not.toHaveBeenCalled();
    const before = churnReads();
    await act(async () => { fireEvent.press(v.getByTestId('home-draft-send')); });
    expect(mockApprove).toHaveBeenCalledWith('dr-9');
    await waitFor(() => expect(churnReads()).toBe(before + 1)); // "Messaged" comes from the re-read
  });
  it("ROMAN-FACE-M: Roman's card on Home, Ask Roman to write and the draft sheet's head each draw Roman's face, no letter", async () => {
    const v = await renderHome();
    const hidden = { includeHiddenElements: true };
    expect(drawnIn(v.getByTestId('home-roman-mark', hidden))).toEqual(ROMANS_FACE);
    await press(v, 'home-plan-ended', 'plan-ended-row-c1');
    expect(drawnIn(within(v.getByTestId('plan-ended-ask')).getByTestId('roman-mark', hidden))).toEqual(ROMANS_FACE);
    await press(v, 'plan-ended-ask');
    expect(drawnIn(within(v.getByTestId('home-draft-head')).getByTestId('roman-mark', hidden))).toEqual(ROMANS_FACE);
  });
  it("says Roman can't write while draft.coach_message is off, and Not now leaves nothing pending", async () => {
    mockPost.mockResolvedValue({ data: { enabled: false, reply: '', approval: { required: false, draft_id: null } } });
    const v = await renderHome();
    await press(v, 'home-plan-ended', 'plan-ended-row-c1', 'plan-ended-ask');
    await act(async () => { fireEvent.press(v.getByTestId('home-draft-ask')); });
    await waitFor(() => expect(v.getByText("Roman can't write this right now. Nothing was sent.")).toBeTruthy());
    await press(v, 'home-draft-close');
    expect([mockApprove.mock.calls, mockReject.mock.calls, v.queryByTestId('home-draft-sheet')]).toEqual([[], [], null]);
    expect(v.getByTestId('plan-ended-list')).toBeTruthy(); // back on the list
  });
});

describe('plan ended: the open row (WHITE-REPAIRS-M)', () => {
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const flat = (el: unknown) => StyleSheet.flatten((el as { props: { style?: unknown } }).props.style as never) as Record<string, unknown>;
  const hidden = { includeHiddenElements: true };
  it('has a quiet sage ground that shows on the white card, and its words read on it; a closed row has none', async () => {
    const v = await renderHome();
    await press(v, 'home-plan-ended', 'plan-ended-row-c3'); // the one a coach wrote to: it has every line a row can have
    const row = v.getByTestId('plan-ended-row-c3');
    const ground = flat(row.parent);
    const card = flat(v.getByTestId('plan-ended-yesterday-card'));
    expect([ground.backgroundColor, ground.borderRadius]).toEqual([forestPop.sage, card.borderRadius]);
    expect(ratio(ground.backgroundColor as string, card.backgroundColor as string)).toBeGreaterThanOrEqual(1.15);
    // Its initials stand on their own dark disc; an icon is no word.
    const words = within(row).getAllByText(/./, hidden).filter((t) => typeof t.props.children === 'string' && t.props.children !== 'SO');
    expect(words.map((t) => t.props.children)).toEqual(['Sam Okafor', 'Plan', 'ended', '1', 'day', 'ago ·', 'Monthly coaching', 'Messaged Oct 20']);
    for (const t of words) expect(ratio(flat(t).color as string, ground.backgroundColor as string)).toBeGreaterThanOrEqual(4.5);
    // What must not be lost: the two buttons, both inside the ground, and what a screen reader hears.
    expect([within(row.parent!).getByTestId('plan-ended-ask'), within(row.parent!).getByTestId('plan-ended-message')].every(Boolean)).toBe(true);
    expect(row.props.accessibilityState).toEqual({ expanded: true });
    expect(flat(v.getByTestId('plan-ended-row-c1').parent).backgroundColor).toBeUndefined();
    await press(v, 'plan-ended-row-c3');
    expect(flat(v.getByTestId('plan-ended-row-c3').parent).backgroundColor).toBeUndefined();
  });
});

describe('plan ended: blocked clients never show (b#1141; owner: hide all messaging)', () => {
  afterEach(() => act(() => { useBlockedUsersStore.setState({ blocked: [] }); }));
  const block = (id: string, displayName: string) => act(() => {
    serverBlocks = [{ blockedId: id, displayName, blockedAt: '2026-10-23T10:00:00Z' }]; // the server knows it too
    useBlockedUsersStore.setState({ blocked: [{ id, displayName, role: 'client', blockedAt: '2026-10-23T10:00:00Z' }] });
  });
  it('drops a client this coach blocked from P1, the list and the counts; the others stay (control)', async () => {
    const v = await renderHome();
    await block('c1', 'Maya Ortiz');
    expect(v.getByTestId('home-plan-ended').props.accessibilityLabel).toBe('Plan ended last 7 days, 4. Dev Patel, plan ended today, and 3 more');
    await press(v, 'home-plan-ended');
    expect([v.queryByTestId('plan-ended-row-c1'), v.queryByText('Maya Ortiz')]).toEqual([null, null]);
    expect(v.getByText('TODAY').props.accessibilityLabel).toBe('Today, 1');
    expect(v.getByTestId('plan-ended-row-c2')).toBeTruthy(); // not blocked: Message and Ask Roman as before
    await press(v, 'plan-ended-row-c2');
    expect([v.getByTestId('plan-ended-message'), v.getByTestId('plan-ended-ask')].every(Boolean)).toBe(true);
  });
  it('keeps the page as the server sent it when nobody listed is blocked', () => {
    const p = parsePlanEndedPage(page(ROWS))!;
    expect(withoutBlocked(p, [])).toBe(p);
    expect(withoutBlocked(p, ['someone-else'])).toBe(p);
    expect(withoutBlocked(p, ['c3', 'c4'])).toEqual({ ...p, total: 3, items: p.items.filter((r) => r.client_id !== 'c3' && r.client_id !== 'c4') });
    expect(withoutBlocked(null, ['c1'])).toBeNull();
  });
  it("re-reads the list when the draft route says the client is gone (404), and sends nothing", async () => {
    const v = await renderHome();
    await press(v, 'home-plan-ended', 'plan-ended-row-c1', 'plan-ended-ask');
    mockPost.mockRejectedValueOnce(Object.assign(new Error('404'), { response: { status: 404, data: { code: 'CHURNED_CLIENT_NOT_FOUND' } } }));
    churned = () => Promise.resolve({ data: page(ROWS.slice(1)) }); // the server now leaves Maya out
    const before = churnReads();
    await act(async () => { fireEvent.press(v.getByTestId('home-draft-ask')); });
    await waitFor(() => expect(v.getByText("Roman can't write this right now. Nothing was sent.")).toBeTruthy());
    expect(v.queryByTestId('home-draft-ask')).toBeNull(); // no Try again: a second ask gets the same 404 (LO C2)
    await waitFor(() => expect(churnReads()).toBe(before + 1));
    expect(mockApprove).not.toHaveBeenCalled();
    await press(v, 'home-draft-close');
    await waitFor(() => expect(v.queryByTestId('plan-ended-row-c1')).toBeNull());
  });
});

describe('plan ended: Android back (LO B1)', () => {
  // jest-expo runs as iOS, where BackHandler does nothing: run Android's dispatch here. Listeners run newest first and the
  // first that returns true stops the press; React Navigation's own back (added when the app starts) is the oldest.
  let listeners: (() => boolean | null | undefined)[] = [];
  const navigatorBack = jest.fn(() => true);
  const pressBack = () => act(() => { for (const h of [...listeners].reverse()) if (h()) return; });
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
    listeners = [navigatorBack];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, h) => {
      listeners.push(h);
      return { remove: () => void (listeners = listeners.filter((x) => x !== h)) };
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('closes the open list while the Home is in front', async () => {
    const v = await renderHome();
    await press(v, 'home-plan-ended');
    await pressBack();
    await waitFor(() => expect(v.queryByTestId('plan-ended-list')).toBeNull());
    expect(navigatorBack).not.toHaveBeenCalled();
  });
  it('after Message, back in the chat is the chat\'s back: the list is closed and holds no listener', async () => {
    const v = await renderHome();
    await press(v, 'home-plan-ended', 'plan-ended-row-c2', 'plan-ended-message');
    expect(mockNavigate).toHaveBeenCalledWith('Messages', expect.objectContaining({ screen: 'ClientMessages' }));
    expect(v.queryByTestId('plan-ended-list')).toBeNull();
    mockFocus.home = false; // Messages is in front
    await pressBack();
    expect(navigatorBack).toHaveBeenCalledTimes(1);
  });
  it('on another tab or a pushed screen, back passes through and the list stays for the return', async () => {
    const v = await renderHome();
    await press(v, 'home-plan-ended');
    mockFocus.home = false;
    await pressBack();
    expect(navigatorBack).toHaveBeenCalledTimes(1);
    expect(v.getByTestId('plan-ended-list')).toBeTruthy();
  });
});

describe('plan ended: screen readers stay in the open list (LO C1)', () => {
  it('marks the list modal and hides the Home under it from TalkBack', async () => {
    const v = await renderHome();
    const home = () => v.getByTestId('coach-home-v11', { includeHiddenElements: true }).props.importantForAccessibility;
    expect(home()).toBe('auto');
    await press(v, 'home-plan-ended');
    expect([v.getByTestId('plan-ended-list').props.accessibilityViewIsModal, home()]).toEqual([true, 'no-hide-descendants']);
    await press(v, 'plan-ended-row-c1', 'plan-ended-ask'); // K3's sheet takes the screen reader while it is up
    expect(v.getByTestId('plan-ended-list', { includeHiddenElements: true }).props.accessibilityViewIsModal).toBe(false);
    expect(v.getByText('Ask Roman to write to Maya?')).toBeTruthy();
  });
});

describe('plan ended: a cold start reads the block list before any row shows (LO m#866 B1, m#859 C1)', () => {
  const MAYA = { id: 'c1', displayName: 'Maya Ortiz', role: 'client', blockedAt: '2026-10-20T10:00:00Z' };
  const MAYA_ON_SERVER = { blockedId: 'c1', displayName: 'Maya Ortiz', blockedAt: MAYA.blockedAt };
  const KEY = 'blocked_user_ids_v1:coach-1';
  const appStart = () => act(() => { useBlockedUsersStore.setState({ blocked: [], hydrated: false, userId: null }); }); // nothing read yet
  beforeEach(appStart);
  afterEach(async () => { await prefsStorage.delete(KEY); await appStart(); });
  const blocksAnswer = (answer: () => Promise<unknown>) => {
    const base = mockGet.getMockImplementation()!;
    mockGet.mockImplementation((url: string, ...rest: unknown[]) => (url === '/users/blocks' ? answer() : base(url, ...rest)));
  };
  const expectNoMaya = async (v: View) => {
    expect(v.getByTestId('home-plan-ended').props.accessibilityLabel).toBe('Plan ended last 7 days, 4. Dev Patel, plan ended today, and 3 more');
    await press(v, 'home-plan-ended');
    expect([v.queryByTestId('plan-ended-row-c1'), v.queryByText('Maya Ortiz')]).toEqual([null, null]);
    expect(v.getByText('TODAY').props.accessibilityLabel).toBe('Today, 1');
  };
  it("leaves out a client blocked earlier on this phone, read from the phone's saved list (server down)", async () => {
    await prefsStorage.set(KEY, JSON.stringify([MAYA]));
    blocksAnswer(() => Promise.reject(new Error('Network Error')));
    const v = await renderHome();
    await expectNoMaya(v);
  });
  it("leaves out a client GET /users/blocks names (blocked on another phone; this phone's list is empty)", async () => {
    blocksAnswer(() => Promise.resolve({ data: { blocked: [MAYA_ON_SERVER] } }));
    const v = await renderHome();
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/users/blocks'));
    await expectNoMaya(v);
  });
  it('shows no row until the list is read: P1 waits while the phone reads it', async () => {
    serverBlocks = [MAYA_ON_SERVER]; // blocked earlier on this phone: the server's list names her too (its answer replaces the copy)
    let done: (v: string | undefined) => void = () => undefined;
    const read = prefsStorage.getStringAsync.bind(prefsStorage);
    const spy = jest.spyOn(prefsStorage, 'getStringAsync').mockImplementation((k: string) => (k === KEY ? new Promise((r) => { done = r; }) : read(k)));
    try {
      const v = await renderHome();
      expect([v.queryByTestId('home-plan-ended'), v.queryByTestId('home-plan-ended-none')]).toEqual([null, null]);
      await act(async () => { done(JSON.stringify([MAYA])); });
      await waitFor(() => expect(v.getByTestId('home-plan-ended')).toBeTruthy());
      await expectNoMaya(v);
    } finally { spy.mockRestore(); }
  });
});

describe('plan ended: RENEWAL3 metrics, not the Home shared rows (LS B1)', () => {
  const st = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
  it('draws P1, K1/K2 and K3 at the GOAL sizes', async () => {
    const v = await renderHome();
    expect(['fontSize', 'lineHeight'].map((k) => st(v.getByText('Plan ended last 7 days, 5'))[k])).toEqual([15, 20]); // P1 title
    expect(['minHeight', 'marginTop', 'borderRadius'].map((k) => st(v.getByTestId('home-plan-ended'))[k])).toEqual([60, 12, 12]);
    await press(v, 'home-plan-ended');
    expect(['fontSize', 'lineHeight'].map((k) => st(v.getByText('Sam Okafor'))[k])).toEqual([15.5, 20]); // K1 name
    expect(['fontFamily', 'fontSize', 'lineHeight'].map((k) => st(v.getByText('Messaged Oct 20'))[k])).toEqual(['Inter_500Medium', 13, 18]);
    expect(['fontSize', 'lineHeight'].map((k) => st(within(v.getByTestId('plan-ended-today')).getByText('2', { includeHiddenElements: true }))[k])).toEqual([12, 16]); // Today's count badge
    expect(['minHeight', 'paddingHorizontal'].map((k) => st(v.getByTestId('plan-ended-row-c1'))[k])).toEqual([72, 14]);
    // The card is flush, its rows meeting its edges (r2a.py `.pgcard`), though the shared card pads with
    // paddingVertical/paddingHorizontal since main's Style A cards (FX4-859).
    expect(['paddingVertical', 'paddingHorizontal'].map((k) => st(v.getByTestId('plan-ended-today-card'))[k])).toEqual([0, 0]);
    await press(v, 'plan-ended-row-c1');
    expect(st(v.getByTestId('plan-ended-ask')).minHeight).toBe(48);
    expect(st(v.getByTestId('roman-mark', { includeHiddenElements: true })).width).toBe(25); // K2's .rmk: a 22 disc and its 1.5 ring
    await press(v, 'plan-ended-ask');
    expect(['fontSize', 'lineHeight'].map((k) => st(v.getByText('Ask Roman to write to Maya?'))[k])).toEqual([20, 26]); // K3 title
    expect(['fontSize', 'lineHeight'].map((k) => st(v.getByText('You read it before it goes. Nothing is sent until you tap Send.'))[k])).toEqual([14.5, 21]);
    const marks = v.getAllByTestId('roman-mark', { includeHiddenElements: true });
    expect(st(marks[marks.length - 1]).width).toBe(39); // K3's head: a 32 disc, a 2 deep gap, the 1.5 ring
  });
});

describe('plan ended: the line breaks where RENEWAL3 breaks it, the dot ending line 1 (FX5-859, LO B1)', () => {
  const st = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
  it('draws each lead word, the last one with the dot, then the tail whole, in one wrapping row', async () => {
    const parts = { lead: 'Plan ended 3 days ago', tail: '12-week block' };
    const v = await render(<KeepTail parts={parts} style={{ fontSize: 13, lineHeight: 18 }} testID="kt" />);
    // r2b.py:148 `%s · <span class="nw">%s</span>`: the lead breaks at its spaces, the tail never, and "ago ·" moves as one,
    // so the dot ends line 1 wherever "ago ·" fits there and never starts a line or sits alone
    expect(keepTail(v, 'kt')).toEqual(['Plan', 'ended', '3', 'days', 'ago ·', '12-week block']);
    const row = v.getByTestId('kt');
    expect([st(row).flexDirection, st(row).flexWrap, (st(row).columnGap as number) > 0]).toEqual(['row', 'wrap', true]); // one space between pieces
    expect(row.children.map((c) => (typeof c === 'string' ? c : c.type))).toEqual(Array(6).fill('Text')); // every piece is the row's own child
    expect([v.queryByTestId('kt-tail'), v.queryByText('·', { includeHiddenElements: true })]).toEqual([null, null]); // no lone dot
    // the characters are the approved line exactly, and no no-break characters are added
    expect(keepTail(v, 'kt').join(' ')).toBe(joinLine(parts));
    expect(keepTail(v, 'kt').join('')).not.toMatch(/[\u00a0\u2007\u202f\u2060\ufeff]/);
  });
  it('glues the dot to a one-word lead too, and to the last word of a name', () => {
    expect([keepTailPieces({ lead: 'Cher', tail: 'ended today' }), keepTailPieces({ lead: 'Maya  Ortiz', tail: 'ended 2 days ago' })])
      .toEqual([['Cher ·', 'ended today'], ['Maya', 'Ortiz ·', 'ended 2 days ago']]);
  });
  it('draws no dot when there is no tail', async () => {
    const v = await render(<KeepTail parts={{ lead: 'Plan ended 2 days ago', tail: '' }} style={{ fontSize: 13 }} testID="kt" />);
    expect([v.getByTestId('kt').props.children, v.queryByText('·', { includeHiddenElements: true })]).toEqual(['Plan ended 2 days ago', null]);
  });
});

describe('plan ended: the masthead scrolls away and each date heading sticks (FX5-859, LS B1)', () => {
  const st = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
  type Node = { type: string; props: Record<string, unknown>; children: (Node | string)[] };
  it('keeps the RENEWAL3 masthead vertical spacing contract (LS-859R5B B1)', async () => {
    const v = await renderHome();
    await press(v, 'home-plan-ended');
    const head = v.getByTestId('plan-ended-head');
    const row = v.getByTestId('plan-ended-back').parent!;
    const title = within(head).getByText('Plan ended last 7 days, 5');
    // RENEWAL3 r2a.py .hdr: 48; r2b.py .lh: 0 top / 16 bottom; .h1: no top margin.
    // These are content metrics below the separate native safe-area/status band.
    expect({
      paddingTop: st(head).paddingTop ?? 0,
      rowMinHeight: st(row).minHeight,
      titleMarginTop: st(title).marginTop ?? 0,
      paddingBottom: st(head).paddingBottom,
    }).toEqual({ paddingTop: 0, rowMinHeight: 48, titleMarginTop: 0, paddingBottom: 16 });
  });
  it('scrolls the masthead with the rows, keeps only the status band still, and pins each heading on the page ground', async () => {
    const v = await renderHome();
    await press(v, 'home-plan-ended');
    const scroll = v.getByTestId('plan-ended-scroll') as unknown as Node;
    // r3.py `pe_page`: the masthead (Back, NEWEST FIRST, the title) is in the scroll, so it leaves as the rows come up
    expect(['plan-ended-head', 'plan-ended-back'].map((id) => within(v.getByTestId('plan-ended-scroll')).queryByTestId(id) !== null)).toEqual([true, true]);
    expect(within(v.getByTestId('plan-ended-head')).getByText('Plan ended last 7 days, 5')).toBeTruthy();
    // only the status band stays put, above the scroll, on the masthead's deep ground
    expect(within(v.getByTestId('plan-ended-scroll')).queryByTestId('plan-ended-band')).toBeNull();
    expect(st(v.getByTestId('plan-ended-band')).backgroundColor).toBe(forestPop.deep);
    // the scroll's own children, in order: the masthead, then each date heading and its card; the headings stick
    const content = scroll.children[scroll.children.length - 1] as Node;
    const kids = content.children.map((c) => (typeof c === 'string' ? c : c.props.testID));
    expect(kids).toEqual(['plan-ended-head', 'plan-ended-today', 'plan-ended-today-card', 'plan-ended-yesterday', 'plan-ended-yesterday-card', 'plan-ended-week', 'plan-ended-week-card']);
    expect((scroll.props.stickyHeaderIndices as number[]).map((i) => kids[i])).toEqual(['plan-ended-today', 'plan-ended-yesterday', 'plan-ended-week']);
    // r2b.py:59 `.lsec`: a pinned heading is opaque on the page's own ground, so the rows pass beneath it
    expect(['today', 'yesterday', 'week'].map((k) => st(v.getByTestId(`plan-ended-${k}`)).backgroundColor)).toEqual(Array(3).fill(st(v.getByTestId('plan-ended-list')).backgroundColor));
    expect(['paddingTop', 'paddingBottom', 'paddingHorizontal'].map((k) => st(v.getByTestId('plan-ended-today'))[k])).toEqual([14, 8, 4]);
    // a scroll changes nothing else: Back still closes the list, and the rows and headings stay
    await fireEvent.scroll(v.getByTestId('plan-ended-scroll'), { nativeEvent: { contentOffset: { x: 0, y: 420 }, contentSize: { width: 390, height: 1200 }, layoutMeasurement: { width: 390, height: 700 } } });
    expect([v.getByTestId('plan-ended-week'), v.getByTestId('plan-ended-row-c5')].every(Boolean)).toBe(true);
    await press(v, 'plan-ended-back');
    await waitFor(() => expect(v.queryByTestId('plan-ended-list')).toBeNull());
  });
  it('keeps each sticky index on its heading when a failed re-read puts its error in the scroll', async () => {
    const w = await renderHome();
    churned = () => Promise.reject(new Error('offline'));
    await press(w, 'home-plan-ended');
    await waitFor(() => expect(w.getByTestId('plan-ended-error')).toBeTruthy());
    const scroll = w.getByTestId('plan-ended-scroll') as unknown as Node;
    const content = scroll.children[scroll.children.length - 1] as Node;
    const kids = content.children.map((c) => (typeof c === 'string' ? c : c.props.testID ?? 'error'));
    expect((scroll.props.stickyHeaderIndices as number[]).map((i) => kids[i])).toEqual(['plan-ended-today', 'plan-ended-yesterday', 'plan-ended-week']);
    expect(kids.slice(0, 2)).toEqual(['plan-ended-head', 'error']);
  });
});

describe('plan ended: RENEWAL3 Style A values, one class (FX5-859, LO B2/B3, LS B2)', () => {
  const st = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
  const pick = (el: { props: { style?: unknown } }, keys: string[]) => keys.map((k) => st(el)[k]);
  it('draws P1, P1-0, K1/K2 and K3 in Style A tones and sizes, and leaves the wins and reach-outs sheet as main has it', async () => {
    // P1 (r2b.py `.wbrow`, `.stk`; r3.py:69-71): the tile ground, 10 top and bottom, on-deep title, 30 discs with a 2 ring outside
    const v = await renderHome();
    expect(pick(v.getByTestId('home-plan-ended'), ['backgroundColor', 'paddingVertical'])).toEqual(['#26402F', 10]);
    expect(st(v.getByText('Plan ended last 7 days, 5')).color).toBe('#F4F7F2');
    const discs = ['MO', 'DP', 'SO'].map((t) => v.getByText(t, { includeHiddenElements: true }).parent as unknown as { props: { style?: unknown } });
    expect(pick(discs[0], ['width', 'borderWidth', 'borderColor', 'margin', 'backgroundColor'])).toEqual([34, 2, '#26402F', -2, forestPop.leaf]); // 34 - 2 x 2 = a 30 disc
    expect(discs.slice(1).map((d) => st(d).marginLeft)).toEqual([-8, -8]); // each 6 over the one before
    // K1/K2 (r2a.py `.pgcard`, `.nm`, `.la`, `.btn`, `.btn.out`; r2b.py:58 `.h1`): flat cards, ink names, graphite lines (owner #168-13)
    await press(v, 'home-plan-ended');
    expect(st(within(v.getByTestId('plan-ended-head')).getByText('Plan ended last 7 days, 5')).color).toBe('#FFFFFF');
    expect(pick(v.getByTestId('plan-ended-today-card'), ['shadowOpacity', 'elevation', 'backgroundColor'])).toEqual([0, 0, '#FFFFFF']);
    expect(st(v.getByText('Maya Ortiz')).color).toBe('#142019');
    expect(Array.from(new Set(within(v.getByTestId('plan-ended-line-c1')).getAllByText(/./).map((t) => st(t).color)))).toEqual(['#2C2C2C']);
    await press(v, 'plan-ended-row-c1');
    expect(pick(v.getByTestId('plan-ended-message'), ['backgroundColor', 'borderColor', 'borderWidth'])).toEqual(['#FFFFFF', '#2C4A36', 1.5]);
    expect([st(within(v.getByTestId('plan-ended-message')).getByText('Message')).color, st(within(v.getByTestId('plan-ended-ask')).getByText('Ask Roman to write')).color]).toEqual(['#2C4A36', '#FFFFFF']);
    // K3a (r2a.py:79-81 `.btn`, `.sec2`; r2b.py:66-69 `.dhead`, :170): 48 and 44 tall, 600 15/20, 6 apart, 16 under the head
    await press(v, 'plan-ended-ask');
    const semi = ['fontFamily', 'fontSize', 'lineHeight'];
    expect([st(v.getByTestId('home-draft-ask')).minHeight, pick(v.getByText('Ask Roman'), [...semi, 'color'])]).toEqual([48, ['Inter_600SemiBold', 15, 20, '#FFFFFF']]);
    expect([st(v.getByTestId('home-draft-close')).minHeight, pick(v.getByText('Not now'), semi)]).toEqual([44, ['Inter_600SemiBold', 15, 20]]);
    expect([pick(v.getByTestId('home-draft-actions'), ['gap', 'marginTop']), st(v.getByTestId('home-draft-head')).marginBottom]).toEqual([[6, 0], 16]);
    expect([st(v.getByTestId('home-draft-grab')).backgroundColor, st(v.getByTestId('home-draft-about')).backgroundColor, st(v.getByText('Ask Roman to write to Maya?')).color]).toEqual(['#4A6553', '#26402F', '#FFFFFF']);
    expect(Array.from(new Set(within(v.getByTestId('home-draft-about-line')).getAllByText(/./).map((t) => st(t).color)))).toEqual(['#F4F7F2']);
    // K3b (r2a.py:108 `.draft`, `.dtx`; r2b.py:176): the box's 1 #DCE3DB edge, 12/14/6, right under the head; the buttons 16 below it
    await act(async () => { fireEvent.press(v.getByTestId('home-draft-ask')); });
    await waitFor(() => expect(v.getByTestId('home-draft-text')).toBeTruthy());
    expect(pick(v.getByTestId('home-draft-box'), ['borderWidth', 'borderColor', 'paddingTop', 'paddingHorizontal', 'paddingBottom', 'marginTop'])).toEqual([1, '#DCE3DB', 12, 14, 6, 0]);
    expect([st(v.getByTestId('home-draft-text')).color, st(v.getByTestId('home-draft-send')).minHeight, pick(v.getByTestId('home-draft-actions'), ['gap', 'marginTop'])]).toEqual(['#142019', 48, [6, 16]]);
    // a reach-out's sheet (not Roman's look) keeps main's sheet: 52 and 48 tall, 17 and 16 type, 4 apart, 16 down
    const r = await render(<HomeSheet list={null} ask={reachOutAsk({ user_id: 'u9', display_name: 'Ana Ruiz', top_factor: 'No check-in for 9 days' } as never)} onCloseList={() => {}} onCloseAsk={() => {}} onSent={() => {}} />);
    expect([st(r.getByTestId('home-draft-ask')).minHeight, st(r.getByText('Ask Roman')).fontSize, st(r.getByTestId('home-draft-close')).minHeight, pick(r.getByTestId('home-draft-actions'), ['gap', 'marginTop'])]).toEqual([52, 17, 48, [4, 16]]);
    // P1-0 (r3.py:69 `.wbrow.q`): the tile ground, the deep line's edge, a quiet title
    churned = () => Promise.resolve({ data: page([]) });
    const z = await renderHome();
    expect([pick(z.getByTestId('home-plan-ended-none'), ['backgroundColor', 'borderLeftColor', 'paddingVertical']), st(z.getByText('Plan ended last 7 days, 0')).color]).toEqual([['#26402F', '#4A6553', 10], forestPop.onDeepMuted]);
  });
});
