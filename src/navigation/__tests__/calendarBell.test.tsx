/**
 * COACH-REQUESTS-M part 10: the bell of the Calendar tab, left of the gear, on the real CoachNavigator with the real badge.
 * It says the same as the bell of the Clients tab, asks the server nothing more, and opens the coach's list of notices.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as fs from 'fs';
import * as path from 'path';
import { onPhone, type Part, type Placed } from '../../testSupport/phoneScreen';
import { lightTokens } from '../../theme/tokens';
import { noticesWereRead } from '../../services/noticesRead';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../services/api', () => ({ coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }) } }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
const mockUnread = jest.fn();
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: () => mockUnread() }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
// As the real one (create-icon-set.js): one letter of the icon font, with a size and no height, so a box that is too low squeezes it.
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, color, size, style }: { name: string; color?: string; size?: number; style?: object }) =>
    require('react').createElement(require('react-native').Text, { testID: name, allowFontScaling: false, style: [{ fontSize: size, color }, style, { fontFamily: 'ionicons' }] }, '\uf47f'),
}));
for (const match of fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8').matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const label = match[1].split('/').pop() as string;
  const Page = () => <Text>{label}</Text>;
  jest.doMock(`../${match[1]}`, () => ({ __esModule: true, default: Page }));
}
const Programs = () => <Text>Programs</Text>;
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: Programs }));
// eslint-disable-next-line @typescript-eslint/no-var-requires
const CoachNavigator = require('../CoachNavigator').default;

jest.setTimeout(120_000);
const ref = createNavigationContainerRef<ParamListBase>();
const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
const calendar = async (unread: number) => {
  mockUnread.mockClear().mockResolvedValue(unread);
  const view = await render(<SafeAreaProvider initialMetrics={METRICS}><NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer></SafeAreaProvider>);
  await act(async () => ref.navigate('CalendarStack'));
  const right = view.getByTestId('calendar-hours-button').parent!;
  return { view, right, bell: within(right).getByLabelText(/^Notifications/) };
};

it.each([[0, 'Notifications', null], [3, 'Notifications, 3 unread', '3'], [48, 'Notifications, 48 unread', '48'], [120, 'Notifications, 99+ unread', '99+']] as const)('%i unread reads "%s", light on the green', async (unread, label, count) => {
  const { bell } = await calendar(unread);
  expect(bell.props.accessibilityLabel).toBe(label);
  expect(StyleSheet.flatten(within(bell).getByTestId('notifications-outline').props.style).color).toBe(lightTokens.textOnAccent);
  if (count) expect(StyleSheet.flatten(within(bell).getByLabelText(`${count} unread notifications`).props.style).backgroundColor).toBe(lightTokens.textOnAccent);
  else expect(within(bell).queryByLabelText(/unread notifications/)).toBeNull();
});

it('opens the notices in the Clients tab with the clients under them; the gear still opens Hours and rules', async () => {
  const { view, bell } = await calendar(3);
  await fireEvent.press(bell);
  const { routes, index } = ref.getRootState();
  expect([routes[index].name, routes[index].state?.routes.map((r) => r.name)]).toEqual(['ClientsStack', ['ClientsList', 'NotificationCenter']]);
  await act(async () => ref.navigate('CalendarStack'));
  await fireEvent.press(view.getByTestId('calendar-hours-button'));
  expect(ref.getCurrentRoute()?.name).toBe('CoachHours');
});

// PHONE-FINDS-3-M: after Mark all read the bell kept its 32 for up to 30 seconds.
it('notices taken as read: the bell asks again at once, and an answer from before does not bring the old number back', async () => {
  const { view } = await calendar(32);
  let old: (n: number) => void = () => undefined;
  mockUnread.mockReturnValueOnce(new Promise((r) => { old = r; }));
  await act(async () => noticesWereRead());
  mockUnread.mockResolvedValue(0);
  await act(async () => noticesWereRead());
  expect(view.queryByLabelText(/^Notifications, /)).toBeNull();
  await act(async () => old(32));
  expect(view.queryByLabelText(/^Notifications, /)).toBeNull();
});

it('both bells share one read of the count', async () => {
  const { view } = await calendar(7);
  expect(mockUnread).toHaveBeenCalledTimes(1);
  await act(async () => ref.navigate('ClientsStack', { screen: 'ClientConsultation', params: {}, initial: false }));
  expect(view.getByLabelText('Notifications, 7 unread')).toBeTruthy();
});

it.each(([['3', 3], ['48', 48], ['99+', 150]] as const).flatMap(([words, unread]) => [1, 1.3, 2].map((scale) => [words, scale, unread] as const)))('"%s" at %d times the text: every digit is whole, and bell and gear are 44 by 44 side by side', async (words, fontScale, unread) => {
  const { right } = await calendar(unread);
  const phone = { width: 390, height: 844, fontScale };
  const parts = onPhone([right as unknown as Part], phone);
  const said = (p: Placed) => (p.part.children ?? []).join('');
  const count = parts.find((p) => said(p) === words)!;
  const alone = onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [count.part] }], phone).find((p) => said(p) === words)!;
  expect(count.width).toBeGreaterThanOrEqual(alone.width);
  const [bell, gear] = parts.filter((p) => p.part.props.accessibilityRole === 'button');
  expect([bell.width, bell.height, gear.width, gear.height, gear.x - bell.x]).toEqual([44, 44, 44, 44, 44]);
});

// iOS 26 with plain bars (mobile#1512): the bar shows about 16 pt above its buttons' middle; what stands higher is cut flat.
it.each([['3', 3], ['33', 33], ['99+', 150]] as const)('"%s" on the bell stands under the top of a plain bar, and the bell stays whole and in the middle', async (words, unread) => {
  const { right } = await calendar(unread);
  for (const fontScale of [1, 1.3, 2]) {
    const parts = onPhone([right as unknown as Part], { width: 390, height: 844, fontScale });
    const bell = parts.find((p) => p.part.props.accessibilityRole === 'button')!;
    const middle = bell.y + bell.height / 2;
    const count = parts.find((p) => p.part.props.accessibilityLabel === `${words} unread notifications`)!;
    const glyph = parts.find((p) => p.part.props.testID === 'notifications-outline')!;
    expect(middle - count.y).toBeLessThanOrEqual(15);
    expect(glyph.y + glyph.height / 2).toBeCloseTo(middle, 1);
    // A phone draws nothing of a letter under the edge of its text: the line of Ionicons (454 up, 71 down, of 512) has to fit.
    expect(glyph.height).toBeGreaterThanOrEqual((24 * (454 + 71)) / 512);
  }
});
