/**
 * The rings Home's notice slot and refresh on open (agent 155/156 findings before the flag goes on):
 * today's Home notices, one at a time at the foot (the failed payment alone under the dials, the renewal banner above them); every read again on a refocus and on a return
 * to the foreground; Health on this phone on first open and on each return to the app.
 */
import React from 'react';
import { AppState, StyleSheet, Text, type AppStateStatus } from 'react-native';
import { act, render, screen, waitFor, within } from '@testing-library/react-native';

let mockFocused = true;
const mockVisits = new Set<() => void>();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  // Focus as React Navigation runs it: the effect runs while focused and cleans up on blur.
  useFocusEffect: (cb: () => void | (() => void)) => {
    const R = require('react');
    const [visit, setVisit] = R.useState(0);
    R.useEffect(() => {
      const bump = () => setVisit((n: number) => n + 1);
      mockVisits.add(bump);
      return () => { mockVisits.delete(bump); };
    }, []);
    R.useEffect(() => (mockFocused ? cb() : undefined), [cb, visit]);
  },
}));
const appState = new Set<(s: AppStateStatus) => void>();
jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
  appState.add(handler as (s: AppStateStatus) => void);
  return { remove: () => appState.delete(handler as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
});

const mockRefetch = {
  sleep: jest.fn(), fitness: jest.fn(), checkIn: jest.fn(), connections: jest.fn(), weight: jest.fn(), habits: jest.fn(), habitLogs: jest.fn(),
};
const mockRead = (refetch: jest.Mock) => ({ data: undefined, isSuccess: true, isError: false, refetch });
const mockConnectionsData = [{ id: 'conn1', provider: 'APPLE_HEALTHKIT', status: 'connected' }];
const mockInvalidate = jest.fn();
const mockRefreshOnDevice = jest.fn();
const mockUser = { id: 'u1', coach_id: 'c1', profile: { workout_days_per_week: 3 } };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useApi', () => ({
  useTodayCheckIn: () => mockRead(mockRefetch.checkIn),
  useHabits: () => mockRead(mockRefetch.habits),
  useHabitLogs: () => mockRead(mockRefetch.habitLogs),
}));
jest.mock('../progress/weightReads', () => ({ useOneWeightAtHome: () => ({ line: null, whole: true, askTyped: jest.fn(), again: mockRefetch.weight }) }));
jest.mock('../../../hooks/useWearableSamples', () => ({
  useWearableSamples: (args: { bucket: string }) => mockRead(args.bucket === 'HEALTH_FITNESS' ? mockRefetch.fitness : mockRefetch.sleep),
}));
jest.mock('../../../hooks/useWearableConnections', () => ({
  useWearableConnections: () => ({ ...mockRead(mockRefetch.connections), data: mockConnectionsData }),
  useInvalidateWearableConnections: () => mockInvalidate,
}));
jest.mock('../../../services/health/onDeviceSync', () => ({
  deviceSourceForPlatform: () => 'APPLE_HEALTHKIT',
  refreshOnDevice: (...args: unknown[]) => mockRefreshOnDevice(...args),
}));
let mockGeneration = 1;
jest.mock('../../../services/health/sessionFence', () => ({ currentAuthGeneration: () => mockGeneration }));
jest.mock('../../../utils/logger', () => ({ logger: { warn: jest.fn(), log: jest.fn(), error: jest.fn() } }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: () => ({ logWater: jest.fn() }) }));
let mockUnread: (n: number) => void = () => undefined;
jest.mock('../../../components/home/HomeHeaderActions', () => (p: { onUnreadMessages?: (n: number) => void }) => {
  if (p.onUnreadMessages) mockUnread = p.onUnreadMessages;
  return null;
});
jest.mock('../../../components/coachless/CoachlessHomeSlot', () => () => null);
jest.mock('../../../components/home/rings/HomeRomanLine', () => () => null);
jest.mock('../../../components/renewal/RenewalHome', () => (p: { style?: unknown }) => (mockDue.has('renewal')
  ? jest.requireActual('react').createElement(jest.requireActual('react-native').View, { testID: 'renewal-home', style: p.style }) : null)); // outside the slot

// Each of today's notices as a stand-in that asks the slot (due while its id is in mockDue) and prints its props.
const mockDue = new Set<NoticeId | 'dunning' | 'renewal'>();
function MockNotice({ id, ...props }: { id: NoticeId }) {
  const shown = useNoticeSlot(id, mockDue.has(id));
  return shown ? <Text>{`${id} ${JSON.stringify(props)}`}</Text> : null;
}
function mockNotice(id: NoticeId, props: object) {
  return <MockNotice id={id} {...props} />;
}
const mockDunning = (p: object) => (mockDue.has('dunning') ? <Text>{`dunning ${JSON.stringify(p)}`}</Text> : null); // outside the slot
jest.mock('../../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: (p: object) => mockDunning(p) }));
jest.mock('../../../components/PendingInviteBanner', () => (p: object) => mockNotice('invite', p));
jest.mock('../../../components/join/FinishJoining', () => (p: object) => mockNotice('finishJoining', p));
jest.mock('../../../components/home/ProfileNudge', () => (p: object) => mockNotice('profile', p));
let mockAsks: (on: boolean) => void = () => undefined;
jest.mock('../../../components/home/PushPermissionCard', () => (p: { onShown?: (on: boolean) => void }) => {
  if (p.onShown) mockAsks = p.onShown;
  return mockNotice('push', p);
});
jest.mock('../../../components/home/CoachIntroductionBanner', () => (p: object) => mockNotice('coachIntro', p));
jest.mock('../../../components/home/FullMacrosIntroCard', () => (p: object) => mockNotice('fullMacros', p));

import { lightTokens } from '../../../theme/tokens';
import RingsHomeScreen, { type RingsHomeScreenProps } from '../home/RingsHomeScreen';
import { NOTICE_RANK, useNoticeSlot, type NoticeId } from '../../../components/home/HomeNoticeSlot';
import { logger } from '../../../utils/logger';

const onRefresh = jest.fn(async () => undefined);
const props: RingsHomeScreenProps = {
  day: {
    ready: true, error: null, retrying: false, calories: 1030, calorieTarget: 1850, carbsTarget: 200, fatTarget: 60,
    protein: 73, carbs: 100, fat: 38, proteinTarget: 150, simple: false, waterOz: 48,
  },
  workout: { history: [], assignments: [], active: null, unsent: [], kept: null, exists: true, label: 'Start Full Body A', hint: '', onContinue: jest.fn(), hasCoachPlan: true, starts: true },
  refreshing: false,
  onRefresh,
};
const focus = (on: boolean) => act(() => { mockFocused = on; mockVisits.forEach((bump) => bump()); });
const foreground = () => act(() => { appState.forEach((h) => h('background')); appState.forEach((h) => h('active')); });
const settle = () => act(async () => undefined); // a Health read finishes
const reads = () => Object.fromEntries(Object.entries(mockRefetch).map(([k, f]) => [k, f.mock.calls.length]));
const each = (n: number) => Object.fromEntries(Object.keys(mockRefetch).map((k) => [k, n]));

beforeEach(() => {
  jest.clearAllMocks();
  mockDue.clear();
  mockFocused = true;
  mockRefreshOnDevice.mockResolvedValue({ kind: 'imported', postedCount: 0, complete: true });
});

it.each<[NoticeId, string]>([
  ['invite', '{}'],
  ['finishJoining', '{}'],
  ['profile', '{"hasCoachPlan":true,"hasTargets":true}'],
  ['push', '{"presentation":"section"}'],
  ['coachIntro', '{}'],
  ['fullMacros', '{"carbsG":200,"fatG":60}'],
])("%s, when due, shows in the slot at the foot, under the tiles, with today's Home props", async (id, given) => {
  mockDue.add(id);
  await render(<RingsHomeScreen {...props} />);
  expect(await screen.findByText(`${id} ${given}`)).toBeTruthy();
  const tree = JSON.stringify(screen.toJSON(), (k, v) => (k === 'refreshControl' ? undefined : v)); // an element, not a node
  const at = (testID: string) => tree.indexOf(`"${testID}"`);
  expect(at('home-tiles')).toBeGreaterThan(0);
  expect(at('home-notice-slot')).toBeGreaterThan(at('home-tiles'));
});

it('MSG-TIME-M: while a message of the coach waits, the ask for alerts stands first on the page, once, and stays there when it is read', async () => {
  mockDue.add('push').add('invite');
  await render(<RingsHomeScreen {...props} />);
  expect(screen.queryByText(/^push /)).toBeNull(); // nothing waits: it keeps its turn in the slot, behind the invite
  for (const unread of [1, 0]) {
    await act(() => mockUnread(unread));
    expect(screen.getAllByText(/^push /).map((t) => t.props.children)).toEqual([expect.stringContaining('"presentation":"home","coachWrites":true')]);
    const tree = JSON.stringify(screen.toJSON(), (k, v) => (k === 'refreshControl' ? undefined : v));
    const at = ['"home-dials"', '"push {', '"home-continue-cta"', '"home-tiles"', '"invite {'].map((id) => tree.indexOf(id));
    expect(at.every((i, n) => i > (n ? at[n - 1] : 0))).toBe(true);
  }
});

it('MSG-TIME-M: one green button at a time: the day\'s button waits in outline while the ask stands, and is green again after the answer', async () => {
  const fill = () => StyleSheet.flatten(screen.getByTestId('home-continue-cta').props.style).backgroundColor;
  await render(<RingsHomeScreen {...props} workout={{ ...props.workout, starts: false }} />);
  const green = fill();
  await act(() => mockUnread(1));
  await act(() => mockAsks(true));
  expect(fill()).toBe('transparent');
  await act(() => mockAsks(false));
  expect(fill()).toBe(green);
  expect(green).not.toBe('transparent');
});

it('with every notice due, the failed payment shows alone under the dials and the invite in the slot at the foot (#RINGS-PAY-SLOT)', async () => {
  ['renewal' as const, 'dunning' as const, ...NOTICE_RANK].reverse().forEach((id) => mockDue.add(id));
  await render(<RingsHomeScreen {...props} />);
  expect(await screen.findByText(/^invite /)).toBeTruthy();
  expect(screen.getAllByText(/^\w+ \{/).map((t) => String(t.props.children).split(' ')[0])).toEqual(['dunning', 'invite']);
  const tree = JSON.stringify(screen.toJSON(), (k, v) => (k === 'refreshControl' ? undefined : v));
  const at = ['"home-dials"', '"dunning {', '"home-tiles"', '"home-notice-slot"', '"invite {'].map((id) => tree.indexOf(id));
  expect(at.every((i, n) => i > (n ? at[n - 1] : 0))).toBe(true); // the dials, the payment, the tiles, then the slot with the invite
  const renewal = tree.indexOf('"renewal-home"'); // RENEWAL3 B1: the renewal banner above the dials, never beside the payment
  expect(renewal > tree.indexOf('"home-date"') && renewal < at[0]).toBe(true);
  expect(screen.getByText(/^dunning /).props.children).toContain('"surface":"HomeScreen","presentation":"section"');
});

it.each<[string, Array<'renewal' | 'dunning'>]>([
  ['neither', []],
  ['renewal only', ['renewal']],
  ['failed payment only', ['dunning']],
  ['both', ['renewal', 'dunning']],
])('%s: the renewal banner sits above the dials and the failed payment alone under them (RENEWAL3 B1, #RINGS-PAY-SLOT)', async (_, due) => {
  due.forEach((id) => mockDue.add(id));
  await render(<RingsHomeScreen {...props} />);
  await screen.findByTestId('home-dials');
  const tree = JSON.stringify(screen.toJSON(), (k, v) => (k === 'refreshControl' ? undefined : v));
  const [date, renewal, dials, pay, tiles] = ['"home-date"', '"renewal-home"', '"home-dials"', '"dunning {', '"home-tiles"'].map((id) => tree.indexOf(id));
  expect(renewal >= 0).toBe(due.includes('renewal'));
  expect(pay >= 0).toBe(due.includes('dunning'));
  if (renewal >= 0) expect(date < renewal && renewal < dials).toBe(true);
  if (pay >= 0) expect(dials < pay && pay < tiles).toBe(true);
  // HOME-C-M: the renewal banner stands on the masthead in the deeper green, the payment on the page with no second rule under its edge.
  const head = within(screen.getByTestId('home-masthead'));
  if (renewal >= 0) expect(StyleSheet.flatten(head.getByTestId('renewal-home').props.style)).toMatchObject({ backgroundColor: lightTokens.surface.masthead });
  if (pay >= 0) {
    expect(head.queryByText(/^dunning /)).toBeNull();
    expect(within(screen.getByTestId('home-page')).getByText(/^dunning /).props.children).toContain('"borderTopWidth":0');
  }
  expect(screen.queryAllByTestId('renewal-home')).toHaveLength(due.includes('renewal') ? 1 : 0); // one banner, one place
  const sp = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
  expect(sp('home-date').marginBottom + sp('home-dials').marginTop).toBe(18); // no banner: the date to the dials as before
  // RENEWAL3 B1 gap: 14 under the date, and 11 over the dials (about 14 to the ring itself), not 12 + 18.
  if (renewal >= 0) expect([sp('home-date').marginBottom + sp('renewal-home').marginTop, sp('renewal-home').marginBottom + sp('home-dials').marginTop]).toEqual([14, 11]);
});

it('Finish joining shows ahead of the notifications ask, and Finish your profile waits behind both (#RINGS-JOIN-FIRST)', async () => {
  (['profile', 'push', 'finishJoining'] as const).forEach((id) => mockDue.add(id));
  await render(<RingsHomeScreen {...props} />);
  expect(await screen.findByText(/^finishJoining /)).toBeTruthy();
  expect(screen.queryByText(/^push /)).toBeNull();
  expect(screen.queryByText(/^profile /)).toBeNull();
});

it('refreshes on open: a refocus and a return to the foreground re-read every dial and tile; Health on this phone on each return to the app', async () => {
  mockRefreshOnDevice.mockResolvedValueOnce({ kind: 'imported', postedCount: 3, complete: true });
  await render(<RingsHomeScreen {...props} />);
  // First open: Health on this phone once, and the new samples refetch the wearable reads.
  await waitFor(() => expect(mockInvalidate).toHaveBeenCalledTimes(1));
  expect(mockRefreshOnDevice).toHaveBeenCalledWith('APPLE_HEALTHKIT', mockConnectionsData);
  expect(reads()).toEqual(each(0));
  await settle();
  // Back to the app on another tab: Health on this phone is read; nothing re-reads behind the other screen.
  await focus(false);
  await foreground();
  expect(mockRefreshOnDevice).toHaveBeenCalledTimes(2);
  expect(reads()).toEqual(each(0));
  await settle();
  await focus(true);
  expect(reads()).toEqual(each(1));
  await foreground();
  expect(reads()).toEqual(each(2));
  expect(mockRefreshOnDevice).toHaveBeenCalledTimes(3);
  await settle();
  expect(mockInvalidate).toHaveBeenCalledTimes(1); // nothing new posted: nothing refetched
  expect(onRefresh).not.toHaveBeenCalled(); // quiet: no pull spinner
});

it('a Health read that settles after a sign-out or account switch refetches nothing (C-317-a)', async () => {
  let posted: (o: object) => void = () => undefined;
  mockRefreshOnDevice.mockReturnValueOnce(new Promise((resolve) => { posted = resolve; }));
  await render(<RingsHomeScreen {...props} />);
  mockGeneration += 1;
  await act(async () => posted({ kind: 'imported', postedCount: 3, complete: true }));
  await settle();
  expect(mockInvalidate).not.toHaveBeenCalled();
});

it('one Health read at a time, and a failed one logs nothing it carries', async () => {
  let fail: (e: Error) => void = () => undefined;
  mockRefreshOnDevice.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  await render(<RingsHomeScreen {...props} />);
  await foreground();
  expect(mockRefreshOnDevice).toHaveBeenCalledTimes(1); // the first is still reading
  await act(async () => fail(new Error('HealthKit said something private')));
  await waitFor(() => expect(logger.warn).toHaveBeenCalledWith('[home] on-device refresh failed'));
  expect(JSON.stringify((logger.warn as jest.Mock).mock.calls)).not.toContain('private');
  await settle();
  await foreground();
  expect(mockRefreshOnDevice).toHaveBeenCalledTimes(2);
});
