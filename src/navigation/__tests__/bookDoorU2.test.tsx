/**
 * COACH-BOOK-M point 1: the plus in the Calendar's bar, on the real CoachNavigator with the coach's real week. It stands on
 * every tab of the week's page, not where an older server has no week, and the bar's six things have room side by side.
 */
import React from 'react';
import { Dimensions, Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as fs from 'fs';
import * as path from 'path';
import { schedulingApi } from '../../api/schedulingApi';
import { onPhone, type Part } from '../../testSupport/phoneScreen';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
jest.mock('../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach', hasSubCoaches: false }) }));
jest.mock('../../services/api', () => ({ __esModule: true, default: {}, coachApi: { getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }) } }));
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../services/notificationsApi', () => ({ fetchUnreadCount: async () => 120 }));
jest.mock('../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../components/purchases/withNonP2PPurchaseGate', () => ({ withNonP2PPurchaseGate: (screen: unknown) => screen }));
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), error: jest.fn(), success: jest.fn() } }));
jest.mock('../../api/schedulingApi', () => ({
  ...jest.requireActual('../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), getAvailability: jest.fn(), listSessionTypes: jest.fn() },
}));
for (const match of fs.readFileSync(path.join(__dirname, '..', 'CoachNavigatorU2.tsx'), 'utf8').matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const label = match[1].split('/').pop() as string;
  if (label === 'CoachBookingInboxScreen') continue;
  const Page = () => <Text>{label}</Text>;
  jest.doMock(`../${match[1]}`, () => ({ __esModule: true, default: Page }));
}
const Programs = () => <Text>Programs</Text>;
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: Programs }));
// eslint-disable-next-line @typescript-eslint/no-var-requires
const CoachNavigator = require('../CoachNavigatorU2').default;

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const ref = createNavigationContainerRef<ParamListBase>();
const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
const clients: QueryClient[] = [];
beforeEach(() => {
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, sessions: [], stretches: [], full_days: [] }) as never);
  for (const read of [api.listMySessions, api.getAvailability, api.listSessionTypes]) (read as jest.Mock).mockResolvedValue([]);
});
afterEach(async () => { await cleanup(); for (const client of clients.splice(0)) client.clear(); });

async function calendar(width = 390, fontScale = 1) {
  const size = { width, height: 844, scale: 2, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  const view = await render(<QueryClientProvider client={client}><SafeAreaProvider initialMetrics={METRICS}><NavigationContainer ref={ref}><CoachNavigator /></NavigationContainer></SafeAreaProvider></QueryClientProvider>);
  await act(async () => ref.navigate('CalendarStack'));
  await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
  return view;
}

it.skip('1: the plus stands left of the bell on every tab, and opens Book a session with Back to the week', async () => {
  const view = await calendar();
  for (const tab of ['week', 'day', 'requests']) {
    await fireEvent.press(view.getByTestId(`calendar-tab-${tab}`));
    const right = view.getByTestId('calendar-hours-button').parent as unknown as Part;
    const names = onPhone([right], { width: 390, height: 56, fontScale: 1 }).filter((p) => p.part.props.accessibilityRole === 'button').map((p) => p.part.props.accessibilityLabel);
    expect([tab, names]).toEqual([tab, ['Book a session', 'Notifications, 99+ unread', 'Hours and rules']]);
  }
  await fireEvent.press(view.getByLabelText('Book a session'));
  expect([ref.getCurrentRoute()?.name, ref.getCurrentRoute()?.params, (ref.getCurrentOptions() as { headerShown?: boolean }).headerShown]).toEqual(['CoachBook', undefined, false]); // it draws its own top
  await act(async () => ref.goBack());
  expect(ref.getCurrentRoute()?.name).toBe('CoachBookingInbox');
});

it.skip('1: an older server without the week draws no plus; bell and gear stay', async () => {
  api.getCoachCalendar.mockRejectedValue(Object.assign(new Error('404'), { response: { status: 404 } }));
  const view = await calendar();
  expect([view.queryByTestId('calendar-book-button'), !!view.getByTestId('calendar-hours-button'), !!view.getByLabelText(/^Notifications/)]).toEqual([null, true, true]);
});

it.skip.each([320, 360, 375, 390].flatMap((width) => [1, 1.3, 1.4, 2].map((scale) => [width, scale] as const)))('1: %i wide, text at %d: the six things of the bar have room side by side, 44 or more each', async (width, scale) => {
  const view = await calendar(width, scale);
  for (const [tab, next, back] of [['week', 'Next week', 'This week'], ['day', 'Next day', 'Today']]) {
    await fireEvent.press(view.getByTestId(`calendar-tab-${tab}`));
    if (!view.queryByLabelText(back)) await fireEvent.press(view.getByLabelText(next));
    const word = view.getByLabelText(back);
    const [left, right] = [word.parent, view.getByTestId('calendar-hours-button').parent].map((part) => onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [part as unknown as Part] }], { width: 1000, height: 56, fontScale: scale }));
    const buttons = [...left, ...right].filter((p) => p.part.props.accessibilityRole === 'button');
    expect([buttons.length, buttons.every((b) => b.width >= 44 && b.height >= 43.99)]).toEqual([6, true]);
    const wide = (all: typeof left) => all[2].width; // the phone, the row around it, then the part itself
    expect(wide(left) + wide(right)).toBeLessThanOrEqual(width - 2 * 16);
    expect([width, scale, !!within(word).queryByText(back)]).toEqual([width, scale, width >= 360 && scale <= 1.3]);
  }
});

it('LO-1261-r1 B2: "Add one", pressed on the page that the client\'s file opened, leads to a page with a way back', async () => {
  // The page Appointment types draws no Back of its own: it stands under the phone's bar (Masthead underBar). The tab Calendar gives it that bar.
  await calendar();
  const shown: unknown[] = [];
  for (const tab of ['CalendarStack', 'ClientsStack']) {
    await act(async () => ref.navigate(tab, { screen: 'CoachBook', params: { clientId: 'jordan' }, initial: false }));
    await act(async () => ref.navigate('CoachAppointmentTypes', { coachId: 'coach-1' })); // what "Add one" does
    shown.push([tab, ref.getCurrentRoute()?.name, (ref.getCurrentOptions() as { headerShown?: boolean }).headerShown]);
  }
  expect(shown).toEqual([['CalendarStack', 'CoachAppointmentTypes', true], ['ClientsStack', 'CoachAppointmentTypes', true]]);
});
