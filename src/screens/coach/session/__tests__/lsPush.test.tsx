/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 */
import React from 'react';
import { Text, AccessibilityInfo } from 'react-native';
import { act, cleanup, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, coachApi: { getClientTimeline: jest.fn(async () => { throw new Error('x'); }), getClientWeek: jest.fn(async () => { throw new Error('x'); }) } }));
jest.mock('../../../../api/macrosApi', () => ({ macrosApi: { currentForClient: jest.fn(async () => ({ data: null })) } }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: Object.fromEntries(['getSession', 'cancelSession', 'getMyBookingOptions'].map((name) => [name, jest.fn()])),
}));
import { schedulingApi } from '../../../../api/schedulingApi';
import CoachSessionScreen from '../CoachSessionScreen';
const push = require('../../../../services/pushTapRouter');
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const A = '5d1c7a40-2b0e-4f6e-9a51-6c1f0e2a7b11';
const at = (local: string) => new Date(`2026-10-${local}:00-04:00`).toISOString();
let held: Record<string, unknown>;
const ref = createNavigationContainerRef<ParamListBase>();
const Tab = createBottomTabNavigator(); const Stack = createNativeStackNavigator();
const Page = ({ route }: { route: { name: string } }) => <Text>{route.name}</Text>;
const Calendar = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="CoachBookingInbox" component={Page} />
    <Stack.Screen name="CoachSession" component={CoachSessionScreen as never} getId={({ params }) => (params as { sessionId?: string } | undefined)?.sessionId} />
  </Stack.Navigator>
);
const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
afterEach(async () => { await cleanup(); jest.useRealTimers(); });
it('a push about the session whose page stands open', async () => {
  jest.useFakeTimers({ now: new Date('2026-10-14T13:41:00Z') });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  held = { id: A, coach_id: 'coach-1', client_id: 'c1', status: 'scheduled', title: 'Check-in call', start_at: at('16T13:00'), end_at: at('16T13:30'), video_url: null, client_name: 'Jordan Fox', reschedulable: true };
  api.getSession.mockImplementation(async () => held as never);
  api.getMyBookingOptions.mockResolvedValue({ coach_id: 'coach-1', cancel_notice_hours: 24 } as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(<QueryClientProvider client={client}><NavigationContainer ref={ref}><Tab.Navigator screenOptions={{ headerShown: false }}>
    <Tab.Screen name="CommandCenter" component={Page} /><Tab.Screen name="ClientsStack" component={Page} /><Tab.Screen name="CalendarStack" component={Calendar} /></Tab.Navigator></NavigationContainer></QueryClientProvider>);
  push.attachPushNavigator(ref);
  push.setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
  await act(async () => push.routePushTap('CoachBookingInbox', { sessionId: A }, 'n1')); await wait(1000);
  const when = () => String(view.getByTestId('session-when').props.children).replace(/\u00A0/g, ' ');
  const say = (n: string, v: unknown) => process.stdout.write(`LS ${n}: ${JSON.stringify(v)}\n`);
  say('P1 first', [ref.getCurrentRoute()?.name, when(), api.getSession.mock.calls.length]);
  held = { ...held, start_at: at('17T15:00'), end_at: at('17T15:30'), moved_from_start_at: at('16T13:00'), moved_by_role: 'client' };
  await act(async () => push.routePushTap('CoachBookingInbox', { sessionId: A }, 'n2')); await wait(3000);
  say('P1 after the tap about its move', [ref.getCurrentRoute()?.name, when(), api.getSession.mock.calls.length]);
  await wait(60_000);
  say('P1 a minute later', [when(), api.getSession.mock.calls.length]);
  await act(async () => ref.navigate('CommandCenter')); await wait(10);
  await act(async () => push.routePushTap('CoachBookingInbox', { sessionId: A }, 'n3')); await wait(10);
  say('P2 from another tab', [ref.getCurrentRoute()?.name, api.getSession.mock.calls.length]);
});
