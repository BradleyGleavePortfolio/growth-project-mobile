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
jest.mock('../../ui/haptics/haptics.service', () => ({ HapticService: { mediumImpact: jest.fn(), selection: jest.fn(), softImpact: jest.fn(), error: jest.fn(), success: jest.fn() } }));
jest.mock('../../api/programsApi', () => ({ ...jest.requireActual('../../api/programsApi'), programsApi: { assignableClients: async () => [{ id: 'jordan', name: 'Jordan Fox', email: '' }, { id: 'ana', name: 'Ana Reyes', email: '' }] } }));
jest.mock('../../api/schedulingApi', () => ({
  ...jest.requireActual('../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), getAvailability: jest.fn(), listSessionTypes: jest.fn(), getOpenSlots: jest.fn(), getBookingDates: jest.fn() },
}));
for (const match of fs.readFileSync(path.join(__dirname, '..', 'CoachNavigator.tsx'), 'utf8').matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const label = match[1].split('/').pop() as string;
  if (['CoachBookingInboxScreen', 'CoachBookScreen', 'CoachAppointmentTypesScreen'].includes(label)) continue;
  const Page = () => <Text>{label}</Text>;
  jest.doMock(`../${match[1]}`, () => ({ __esModule: true, default: Page }));
}
const Programs = () => <Text>Programs</Text>;
jest.doMock('../../screens/coach/ed/FirstPaymentWowHost', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.doMock('../ProgramsStackNavigator', () => ({ __esModule: true, default: Programs }));
// eslint-disable-next-line @typescript-eslint/no-var-requires
const CoachNavigator = require('../CoachNavigator').default;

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


const later = (ms = 0) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const route = () => [ref.getRootState().routes[ref.getRootState().index].name, ref.getCurrentRoute()?.name];
/** What the native stack hands the phone for the bar of the page in front. */
function bar(view: Awaited<ReturnType<typeof calendar>>): Record<string, unknown> {
  type Host = { type?: unknown; props: Record<string, unknown>; queryAll: (match: (n: Host) => boolean) => Host[] };
  const root = view.root as unknown as Host;
  const [page] = [root, ...root.queryAll(() => true)].filter((n) => n.props?.screenId === ref.getCurrentRoute()?.key);
  return page.queryAll((n) => String(n.type) === 'RNSScreenStackHeaderConfig')[0].props;
}

it.each([['CommandCenter', 'ClientsStack'], ['ClientsStack', 'ClientsStack'], ['CalendarStack', 'CalendarStack']])('W1 from %s: page, "Add one" pressed, Appointment types with its bar, a type made there, and Back all the way', async (from, tab) => {
  const view = await calendar();
  const start = Date.now() + 3 * 86_400_000;
  const at = new Date(Math.ceil(start / 3_600_000) * 3_600_000).toISOString();
  const more = api as unknown as Record<'getOpenSlots' | 'getBookingDates' | 'listSessionTypes', jest.Mock>;
  more.getOpenSlots.mockResolvedValue({ timezone: 'UTC', slots: [{ start_at: at, end_at: at }] });
  more.getBookingDates.mockImplementation(async (q: { start_at: string }) => ({ timezone: 'UTC', client_time_zone: null, dates: [{ start_at: q.start_at, end_at: q.start_at, state: 'open', skipped: false, taken_by: null }] }));
  await act(async () => ref.navigate(from));
  const seen: unknown[] = [route()];
  if (tab === 'ClientsStack') await act(async () => ref.navigate('ClientsStack', { screen: 'ClientDetail', params: { clientId: 'jordan' }, initial: false }));
  await act(async () => ref.navigate('CoachBook', { clientId: 'jordan' }));
  await later(50);
  expect([route(), view.getByTestId('book-client').props.accessibilityLabel]).toEqual([[tab, 'CoachBook'], 'Client, Jordan Fox']);
  await fireEvent.press(view.getByTestId('book-add-kind'));
  await later(50);
  expect([route(), bar(view)]).toEqual([[tab, 'CoachAppointmentTypes'], expect.objectContaining({ hidden: false, title: '', ...(tab === 'ClientsStack' ? { backTitle: 'Back' } : {}) })]);
  expect([bar(view).hideBackButton ?? false, view.getAllByTestId('coach-types').length]).toEqual([false, 1]);
  more.listSessionTypes.mockResolvedValue([{ id: 'strength', name: 'Strength session', duration_minutes: 60, archived_at: null, is_welcome: false }]);
  await act(async () => ref.goBack());
  await later(1200);
  seen.push([route(), view.getByTestId('book-client').props.accessibilityLabel, view.getByTestId('book-kind').props.accessibilityLabel, view.getByTestId('book-press').props.accessibilityState]);
  for (let i = 0; i < 3 && ref.canGoBack(); i++) { await act(async () => ref.goBack()); seen.push(route()); }
  process.stdout.write(`LS2TABLE ${JSON.stringify([from, seen])}\n`);
  expect(seen[1]).toEqual([[tab, 'CoachBook'], 'Client, Jordan Fox', 'Session, Strength session, 60 min', expect.objectContaining({ disabled: false, busy: false })]);
  if (tab === 'ClientsStack') expect(seen[2]).toEqual(['ClientsStack', 'ClientDetail']);
});
