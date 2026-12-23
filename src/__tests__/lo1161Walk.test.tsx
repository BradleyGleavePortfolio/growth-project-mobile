/** LO seat, round 1 on #1161 (scratch, never merge): the real ClientNavigator and its real pages, every tab with You in between. */
import React, { useLayoutEffect } from 'react';
import { NativeModules, StyleSheet, Text, View } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockOFF = ['learnHub', 'learnCourses', 'coachLessons', 'bloodwork', 'teamMode', 'privateCommunityHub', 'clientTutorial', 'consultationOnboarding'];
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: new Proxy(actual.featureFlags, { get: (t: Record<string, unknown>, k: string) => (typeof t[k] === 'boolean' ? !mockOFF.includes(k) : t[k]) }) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, MaterialCommunityIcons: () => null, Feather: () => null }));
jest.mock('expo-video', () => ({ useVideoPlayer: () => ({ play: () => undefined, pause: () => undefined, addListener: () => ({ remove: () => undefined }) }), VideoView: () => null }));
jest.mock('@stripe/stripe-react-native', () => ({ StripeProvider: ({ children }: { children: unknown }) => children, useStripe: () => ({}), usePaymentSheet: () => ({}), CardField: () => null, CardForm: () => null, initStripe: async () => undefined }));
jest.mock('react-native-webview', () => ({ __esModule: true, default: () => null, WebView: () => null }));
jest.mock('react-native-view-shot', () => ({ __esModule: true, default: () => null, captureRef: async () => '' }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => ({ execAsync: async () => undefined, getAllAsync: async () => [], getFirstAsync: async () => null, runAsync: async () => undefined }), openDatabaseSync: () => ({ execSync: () => undefined, getAllSync: () => [], runSync: () => undefined }) }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn(async () => undefined) }) }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
let mockCoachless = false;
const mockWith = { id: 'u1', name: 'Jordan Lee', email: 'jordan@example.org', role: 'student', coach_id: 'c1', profile: {} };
const mockWithout = { ...mockWith, coach_id: null };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => (mockCoachless ? mockWithout : mockWith) }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => (mockCoachless ? mockWithout : mockWith) }));
jest.mock('../entitlements/EntitlementProvider', () => ({ ...jest.requireActual('../entitlements/EntitlementProvider'), useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(async () => undefined), openPlans: jest.fn() }) }));
jest.mock('../components/community/CommunityTermsGate', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children, withCommunityTerms: (p: unknown) => p }));
jest.mock('../hooks/useServerCoachRefresh', () => ({ useServerCoachRefresh: () => undefined }));
jest.mock('../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => undefined }));
jest.mock('../hooks/useMessageOutbox', () => ({ ...jest.requireActual('../hooks/useMessageOutbox'), useMessageOutboxDrain: () => undefined }));
jest.mock('../services/sentry', () => ({ ...jest.requireActual('../services/sentry'), captureError: jest.fn() }));

/* eslint-disable @typescript-eslint/no-var-requires */
const api = require('../services/api').default;
const { queryClient } = require('../services/queryClient');
const { StatusBarBand, STATUS_BAR_BONE } = require('../components/StatusBarBand');
const ClientNavigator = require('../navigation/ClientNavigator').default;
/* eslint-enable @typescript-eslint/no-var-requires */

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
const NAMES: Record<string, string> = { '#1C3023': 'You-green', '#2C4A36': 'Home-green', [STATUS_BAR_BONE]: 'cream' };
/** Every colour the strip is committed in, in order, and every word the phone's clock is told. */
let commits: string[] = [];
function Recorder() {
  const el = StatusBarBand(); // the real strip, its own hooks and all; only what it draws is written down
  const colour = el ? (StyleSheet.flatten(el.props.style) as { backgroundColor: string }).backgroundColor : 'none';
  useLayoutEffect(() => { commits.push(NAMES[colour] ?? colour); });
  return el;
}
const setStyle = () => NativeModules.StatusBarManager.setStyle as jest.Mock;
const ref = createNavigationContainerRef<ParamListBase>();
const settle = async () => { for (let i = 0; i < 3; i += 1) await act(async () => { await new Promise((r) => { setTimeout(r, 15); }); }); };
async function mount(): Promise<RenderResult> {
  const v = await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>
      </QueryClientProvider>
      <Recorder />
    </SafeAreaProvider>,
  );
  await settle();
  return v;
}
type Seen = { at: string; strip: string[]; clock: string[] };
async function step(move: () => void): Promise<Seen> {
  commits = [];
  setStyle().mockClear();
  await act(async () => { move(); });
  const now = [...commits];
  await settle();
  const r = ref.getCurrentRoute()?.name ?? '?';
  return { at: r, strip: [...now, ...(commits.length > now.length ? ['later', ...commits.slice(now.length)] : [])], clock: setStyle().mock.calls.map((c) => String(c[0]).replace('-content', '')) };
}
const say = (title: string, rows: unknown[]) => process.stdout.write(`\nLOSAY ${title}\n${rows.map((r) => `LOSAY   ${typeof r === 'string' ? r : JSON.stringify(r)}`).join('\n')}\n`);

beforeEach(() => {
  mockCoachless = false;
  queryClient.clear();
  queryClient.setDefaultOptions({ queries: { ...queryClient.getDefaultOptions().queries, retry: false } });
  api.defaults.adapter = async () => { throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', isAxiosError: true }); };
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => { queryClient.clear(); jest.restoreAllMocks(); });

const TABS = ['Home', 'WorkoutTab', 'Log', 'CalendarTab', 'CommunityTab'];
const tapTab = (v: RenderResult, name: RegExp) => fireEvent.press(v.getAllByLabelText(name).at(-1)!);

describe.each([['with a coach', false], ['without a coach', true]] as const)('%s', (who, solo) => {
  it('every tab with You in between: first visit, second visit', async () => {
    mockCoachless = solo;
    const v = await mount();
    const rows: string[] = [`start ${ref.getCurrentRoute()?.name} ${commits.at(-1)}`];
    const bad: string[] = [];
    for (const round of [1, 2]) {
      for (const tab of TABS) {
        const a = await step(() => ref.navigate('MoreTab'));
        const b = await step(() => ref.navigate(tab));
        for (const [name, s] of [[`${round} ${tab} -> You`, a], [`${round} You -> ${tab}`, b]] as const) {
          rows.push(`${name} | at ${s.at} | strip ${s.strip.join(' > ') || 'unchanged'} | clock ${s.clock.join(' > ') || 'unchanged'}`);
          if (s.strip.filter((c) => c !== 'later').length > 1) bad.push(rows.at(-1) as string);
        }
        expect([a.at, a.strip.at(-1) ?? 'You-green']).toEqual(['MoreIndex', 'You-green']);
      }
    }
    say(`tabs, ${who}`, rows);
    say(`more than one strip in one move, ${who}`, bad);
    expect(v.getByTestId('status-bar-band')).toBeTruthy();
  });
});

it('real taps on the bar, five fast', async () => {
  const v = await mount();
  const rows: string[] = [];
  const order: [string, RegExp][] = [['You', /^You$/], ['Community', /^Community$/], ['You', /^You$/], ['Calendar', /^Calendar$/], ['You', /^You$/], ['Train', /^Train$/], ['You', /^You$/], ['Food', /^Log food$/], ['You', /^You$/], ['Home', /^Home$/], ['You', /^You$/]];
  for (const [name, re] of order) {
    commits = [];
    await tapTab(v, re);
    const now = [...commits];
    await settle();
    rows.push(`${name} | ${ref.getCurrentRoute()?.name} | ${now.join(' > ') || 'unchanged'} | later ${commits.slice(now.length).join(' > ') || '-'}`);
  }
  say('real taps', rows);
  commits = [];
  await act(async () => { for (let i = 0; i < 5; i += 1) { ref.navigate('CommunityTab'); ref.navigate('MoreTab'); } });
  await settle();
  say('five fast Community and You', [commits.join(' > ') || 'unchanged']);
  expect(ref.getCurrentRoute()?.name).toBe('MoreIndex');
});

const OVER = ['ProfileMain', 'EditProfile', 'ClientPackages', 'NotificationSettings', 'Settings', 'Copilot', 'RomanChat', 'Health', 'Connections', 'Progress', 'Timeline', 'Recipes', 'GroceryList', 'PrepGuide', 'Fast', 'FoodWeek', 'ClientMacros', 'ClientDailyMealPlan', 'Kitchen', 'YourWeeks', 'Community',
  'CommunitySafety', 'Report', 'Widgets', 'TrustCenter', 'DeleteAccount', 'RomanConversations', 'Preferences', 'Membership', 'Leaderboard', 'SupportInbox', 'DataExport', 'Deliverables', 'BlockedUsers', 'AddCoachCode', 'CoachSharing', 'ClientUpcomingSessions'];
it('every page over You and Back', async () => {
  await mount();
  await step(() => ref.navigate('MoreTab'));
  const rows: string[] = []; const wrong: string[] = [];
  for (const page of OVER) {
    let line = '';
    try {
      const a = await step(() => ref.navigate('MoreTab', { screen: page }));
      const b = await step(() => ref.goBack());
      line = `You -> ${page} | at ${a.at} | strip ${a.strip.join(' > ') || 'unchanged'} | clock ${a.clock.join(' > ') || 'unchanged'} || Back at ${b.at} | strip ${b.strip.join(' > ') || 'unchanged'} | clock ${b.clock.join(' > ') || 'unchanged'}`;
      if (b.at !== 'MoreIndex' || (b.strip.length > 0 && b.strip.at(-1) !== 'You-green')) wrong.push(line);
    } catch (e) { line = `You -> ${page} | threw ${String((e as Error).message).slice(0, 120)}`; }
    rows.push(line);
  }
  say('pages over You', rows); say('Back is not green', wrong);
  expect(wrong).toEqual([]);
});

it('a link that opens a page of another tab from You, and one of You from another tab', async () => {
  await mount();
  const rows: string[] = [];
  for (const [name, move] of [
    ['You', () => ref.navigate('MoreTab')],
    ['link: messages (Home stack)', () => ref.navigate('Home', { screen: 'Messages', initial: false })],
    ['You again', () => ref.navigate('MoreTab')],
    ['link: Your plans over You', () => ref.navigate('MoreTab', { screen: 'ClientPackages', initial: false })],
    ['Home while Your plans is open', () => ref.navigate('Home', { screen: 'HomeMain' })],
    ['the You tab: Your plans still open', () => ref.navigate('MoreTab')],
    ['Back to You', () => ref.goBack()],
    ['link: notifications', () => ref.navigate('Home', { screen: 'NotificationCenter', initial: false })],
    ['Back (to Home under it)', () => ref.goBack()],
    ['You', () => ref.navigate('MoreTab')],
  ] as const) {
    const s = await step(move as () => void);
    rows.push(`${name} | at ${s.at} | strip ${s.strip.join(' > ') || 'unchanged'} | clock ${s.clock.join(' > ') || 'unchanged'}`);
  }
  say('links', rows);
  expect(rows.at(-1)).toContain('at MoreIndex');
});

it('signing out from You and in again: cream, then the new You is green', async () => {
  const tree = (inside: React.ReactElement) => (
    <SafeAreaProvider initialMetrics={METRICS}>
      <QueryClientProvider client={queryClient}><StatusBar style="dark" /><NavigationContainer ref={ref}>{inside}</NavigationContainer></QueryClientProvider>
      <Recorder />
    </SafeAreaProvider>
  );
  const v = await render(tree(<ClientNavigator />));
  await settle();
  const a = await step(() => ref.navigate('MoreTab'));
  commits = []; setStyle().mockClear();
  await v.rerender(tree(<ClientNavigator key="none" />)); // another person: a new navigator
  await settle();
  const fresh = [ref.getCurrentRoute()?.name, commits.join(' > ')];
  commits = []; setStyle().mockClear();
  // The lock over the app, the sign-in page and any other page without a navigator of its own: the whole tree is gone.
  await v.rerender(
    <SafeAreaProvider initialMetrics={METRICS}>
      <QueryClientProvider client={queryClient}><StatusBar style="dark" /><View><Text>Locked</Text></View></QueryClientProvider>
      <Recorder />
    </SafeAreaProvider>,
  );
  await settle();
  const gone = [commits.join(' > '), setStyle().mock.calls.map((c) => c[0]).join(' > ')];
  await v.rerender(tree(<ClientNavigator />));
  await settle();
  const back = await step(() => ref.navigate('MoreTab'));
  say('sign out, lock', [JSON.stringify(a), JSON.stringify(fresh), JSON.stringify(gone), JSON.stringify(back)]);
  expect(back.strip.at(-1) ?? 'You-green').toBe('You-green');
});
