/**
 * COACHTABS: the entries that replace the old tabs behind
 * featureFlags.coachTabsV2. Overview's gear opens Settings, Messages opens
 * Community (only while coachCommunity is on), Your hours (Hours and rules
 * before COACH-HOURS-CHART-M) opens the four booking settings, and Money has no Back on its tab root. Flag off, none of
 * this renders. Where (as in InviteCtaWiring) mounting a whole screen drags in
 * too many providers, the wiring is read from source; coachTabsV2.test.tsx
 * proves each target lands in the real navigator.
 */
import React from 'react';
import * as fs from 'fs';
import * as path from 'path';
import { StyleSheet } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';

const mockFlags = { coachTabsV2: true, coachCommunity: true };
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getState: jest.fn(() => ({ index: 0 })) };
jest.mock('../../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNav }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), selection: jest.fn() } }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1' }) }));
let mockOptionsMissing = false; // an older server answers 404 for the booking options
const mockNotRead = () => ({ isError: false, refetch: () => undefined });
jest.mock('../../../hooks/useCalendar', () => ({
  useBookingOptions: () => ({ isError: mockOptionsMissing }), bookingOptionsUnavailable: () => mockOptionsMissing,
  useSchedulingTimezone: () => mockNotRead(), useCoachAppointmentTypes: () => mockNotRead(), useMyAvailabilityOverrides: () => mockNotRead(),
}));
jest.mock('../../../hooks/useScheduling', () => ({ useCoachAvailability: () => mockNotRead() }));
jest.mock('../../../hooks/useRefreshOnOpen', () => ({ useRefreshOnOpen: () => undefined })); // no page focus here: coachHoursPage.test.tsx
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'), useQueryClient: () => ({}) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const R = jest.requireActual<typeof import('react')>('react');
  const insets = { top: 47, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: R.createContext(insets) };
});
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: () => new Promise(() => undefined), post: jest.fn() } }));
jest.mock('../../../components/command-center/CoachLtvDashboard', () => () => null);
jest.mock('../command-center/CoachHomeCards', () => () => null);

// Required after the flag object exists (imports are hoisted above it).
const { HapticService } = require('../../../ui/haptics/haptics.service');
const { mediumTap } = require('../../../utils/haptics');
const { CommunityEntry } = require('../CommunityEntry');
const CoachHoursScreen = require('../CoachHoursScreen').default;
const CommandCenterScreen = require('../command-center/CommandCenterScreen').default;
const MoneyBack = require('../money/MoneyBack').default;

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.coachTabsV2 = true;
  mockFlags.coachCommunity = true;
  mockNav.getState.mockReturnValue({ index: 0 });
});

// FIX721 (Opus B1): beside the gear the five labels cap at 110% (as the bar) so all stay whole at 360 pt.
const caps = (v: Awaited<ReturnType<typeof render>>) =>
  ['overview', 'at-risk', 'win-streaks', 'inbox', 'action-queue'].map((k) => within(v.getByTestId(`command-center-tab-${k}`)).getByText(/\w/).props.maxFontSizeMultiplier);
it('Overview header: a 44 pt gear opens Settings with a soft haptic; flag off it is not there', async () => {
  const view = await render(<CommandCenterScreen />);
  expect(caps(view)).toEqual([1.1, 1.1, 1.1, 1.1, 1.1]);
  const gear = view.getByLabelText('Settings');
  expect(StyleSheet.flatten(gear.props.style)).toMatchObject({ width: 44, height: 44 });
  await fireEvent.press(gear);
  expect(HapticService.softImpact).toHaveBeenCalledTimes(1);
  expect(mockNav.navigate).toHaveBeenCalledWith('SettingsStack', { screen: 'SettingsHome', pop: true });
  mockFlags.coachTabsV2 = false;
  const off = await render(<CommandCenterScreen />);
  expect(off.queryByLabelText('Settings')).toBeNull();
  expect(caps(off)).toEqual([1.2, 1.2, 1.2, 1.2, 1.2]);
});

it('Messages header: Community opens the Community stack only while both flags are on', async () => {
  const view = await render(<CommunityEntry />);
  await fireEvent.press(view.getByLabelText('Community'));
  expect(HapticService.softImpact).toHaveBeenCalledTimes(1);
  expect(mockNav.navigate).toHaveBeenCalledWith('CommunityStack');
  mockFlags.coachCommunity = false;
  expect((await render(<CommunityEntry />)).toJSON()).toBeNull();
  mockFlags.coachCommunity = true;
  mockFlags.coachTabsV2 = false;
  expect((await render(<CommunityEntry />)).toJSON()).toBeNull();
});

it('Your hours: every button and row opens its booking screen in the Calendar stack', async () => {
  const view = await render(<CoachHoursScreen />);
  expect(view.getByText('Your hours')).toBeTruthy();
  const rows: [string, unknown[]][] = [
    ['Edit hours', ['CoachAvailabilityEditor', { coachId: 'coach-1' }]],
    ['Add time off', ['CoachTimeOff']],
    ['Minimum notice. Edit', ['CoachBookingOptions', { rule: 'min_notice_minutes' }]],
    ['Book up to. Edit', ['CoachBookingOptions', { rule: 'booking_window_days' }]],
    ['Break after each session. Edit', ['CoachBookingOptions', { rule: 'buffer_after_minutes' }]],
    ['Break before. Edit', ['CoachBookingOptions', { rule: 'buffer_before_minutes' }]],
    ['Most sessions in a day. Edit', ['CoachBookingOptions', { rule: 'daily_max_sessions' }]],
    ['Clients can move or cancel. Edit', ['CoachBookingOptions', { rule: 'cancel_notice_hours' }]],
    ['Open appointment types', ['CoachAppointmentTypes', { coachId: 'coach-1' }]],
    ['Open time off', ['CoachTimeOff']],
  ];
  for (const [label, call] of rows) {
    await fireEvent.press(view.getByLabelText(label));
    expect(mockNav.navigate).toHaveBeenLastCalledWith(...call);
  }
  expect(mediumTap).toHaveBeenCalledTimes(rows.length);
});

// COACH-BARS-C-M (owner #DYN-E31, K5 Style C C_availability): the stack's own forest bar with Back sits above this page.
it.each([false, true])('Your hours: the forest top right under the bar, then white cards of rows (older server: %s)', async (olderServer) => {
  mockOptionsMissing = olderServer;
  const view = await render(<CoachHoursScreen />);
  const styleOf = (node: unknown) => StyleSheet.flatten((node as { props: { style?: object } }).props.style) as Record<string, unknown>;
  const title = view.getByRole('header', { name: 'Your hours' });
  expect(styleOf(title)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 40, color: '#FBF7F0' });
  // No clock inset (47 here) is added a second time: the bar above has it.
  expect(styleOf(title.parent)).toMatchObject({ backgroundColor: '#1C3023', paddingTop: 4, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 });
  const page = view.getByTestId('coach-hours');
  expect(StyleSheet.flatten(page.props.contentContainerStyle)).toMatchObject({ paddingHorizontal: 24 });
  expect(styleOf(view.getByTestId('coach-hours-pull', { includeHiddenElements: true }))).toMatchObject({ position: 'absolute', top: -1000, height: 1000, left: 0, right: 0, backgroundColor: '#1C3023' });
  expect(styleOf(view.getByTestId('coach-hours-rows'))).toMatchObject({ backgroundColor: '#FFFDF8', borderRadius: 16, marginHorizontal: 0, marginTop: 24 });
  const rules = ['Minimum notice', 'Book up to', 'Break after each session', 'Break before', 'Most sessions in a day', 'Clients can move or cancel'];
  const labels = [...rules, 'Appointment types', 'Time off'];
  expect(labels.filter((label) => view.queryByText(label))).toEqual(olderServer ? labels.slice(6) : labels);
  // Between two rows, and nowhere else, a hairline that stops 16 pt short of both sides of the card.
  for (const [card, count] of [['coach-hours-rules', 5], ['coach-hours-rows', 1]] as const) {
    if (olderServer && card === 'coach-hours-rules') { expect(view.queryByTestId(card)).toBeNull(); continue; }
    const lines = view.getByTestId(card).children.map(styleOf).filter((style) => style.height === StyleSheet.hairlineWidth);
    expect([card, lines.length]).toEqual([card, count]);
    for (const line of lines) expect(line).toMatchObject({ marginLeft: 16, marginRight: 16 });
  }
  mockOptionsMissing = false;
});

it('Money: no Back on the Money tab root, Back above it, and flag off Back as today', async () => {
  expect((await render(<MoneyBack />)).queryByLabelText('Go back')).toBeNull();
  mockNav.getState.mockReturnValue({ index: 1 });
  expect((await render(<MoneyBack />)).getByLabelText('Go back')).toBeTruthy();
  mockFlags.coachTabsV2 = false;
  mockNav.getState.mockReturnValue({ index: 0 });
  expect((await render(<MoneyBack />)).getByLabelText('Go back')).toBeTruthy();
});

const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', '..', '..', rel), 'utf8');
it.each([
  ['Settings Back', 'screens/coach/SettingsScreen.tsx', /const back = featureFlags\.coachTabsV2 && navigation\.canGoBack\(\) \? \(\) => navigation\.goBack\(\) : undefined;[\s\S]*<StyleCYouBar onBack=\{back\} backTestID="settings-back" \/>/],
  ['Settings Money row', 'screens/coach/SettingsScreen.tsx', /if \(featureFlags\.coachTabsV2\) navigation\.navigate\('MoneyStack', \{ screen: 'CoachMoney', pop: true \}\);/],
  ['Settings booking rows', 'screens/coach/SettingsScreen.tsx', /const bookingTab = featureFlags\.coachTabsV2 \? 'CalendarStack' : 'ClientsStack';/],
  ['Home Money card', 'screens/coach/command-center/CoachHomeCards.tsx', /featureFlags\.coachTabsV2\s*\?\s*navigation\.navigate\("MoneyStack", \{ screen: "CoachMoney", pop: true \}\)/],
  ['Overview Money', 'screens/coach/command-center/CommandCenterScreen.tsx', /featureFlags\.coachTabsV2\s*\?\s*navigation\.navigate\('MoneyStack', \{ screen: 'CoachMoney', pop: true \}\)/],
  ['Team Back', 'screens/coach/TeamManagementScreen.tsx', /featureFlags\.coachTabsV2 && navigation\.canGoBack\(\) \?[\s\S]{0,80}onPress=\{\(\) => navigation\.goBack\(\)\}/],
  ['Clients Team entry', 'screens/coach/ClientsListScreen.tsx', /teamEntry \? \([\s\S]{0,120}onPress=\{\(\) => navigation\.getParent\(\)\?\.navigate\('TeamStack'\)\}[\s\S]{0,120}accessibilityLabel="Team"/],
  ['Community Back', 'navigation/CoachCommunityNavigator.tsx', /featureFlags\.coachTabsV2 \? \{[\s\S]{0,120}onPress=\{\(\) => navigation\.goBack\(\)\}[\s\S]{0,160}accessibilityLabel="Back"/],
])('%s is wired behind the flag', (_name, file, wire) => {
  expect(read(file)).toMatch(wire);
});
