/**
 * LS-1139-r1 B1: once the coach has looked at today's check-in, "Your coach reviewed this ..." stands on this page
 * (romanCompetencePill, on for v1; the server stamps coach_reviewed_at). On main 18 pt and a hairline parted it from the
 * first question. The new page took both away, so the line's white strip sits right on "How are you feeling?".
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, habitsRing: true, romanCompetencePill: true } };
});
const mockRow = {
  date: '2026-10-14', mood: 4, energy: 3, sleep_hours: 7.5, notes: 'Legs a little heavy.', coach_reviewed_at: '2026-10-14T08:41:00.000Z',
};
jest.mock('../../../../services/api', () => {
  const answer = () => jest.fn(async () => ({ data: [] }));
  const group = () => new Proxy({} as Record<string, unknown>, { get: (t, k: string) => (t[k] ??= answer()) });
  return {
    __esModule: true, default: { get: jest.fn(async () => ({ data: {} })), post: answer(), delete: answer() },
    habitsApi: group(), profileApi: group(), notificationsApi: group(), workoutApi: group(), consentApi: group(),
    checkInsApi: { list: async () => ({ data: [mockRow] }), save: async () => ({ data: mockRow }) },
  };
});
jest.mock('../../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'client-1', role: 'student', email: 'jordan@example.org', name: 'Jordan Lee', firstName: 'Jordan', coach_id: 'coach-1' }),
}));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach-1', name: 'Sam Carter' }] }) }));
jest.mock('../../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }),
}));
jest.mock('../../../../utils/date', () => ({ ...jest.requireActual('../../../../utils/date'), getTodayString: () => '2026-10-14' }));

import HabitsScreen from '../../HabitsScreen';

type Node = { type: string; parent: Node | null; children?: Node[]; props: Record<string, unknown> };
const styleOf = (n: Node) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, number | undefined>;
const upTo = (n: Node): Node[] => (n.parent ? [n, ...upTo(n.parent)] : [n]);
const top = (n: Node) => { const s = styleOf(n); return (s.marginTop ?? s.marginVertical ?? s.margin ?? 0) + (s.paddingTop ?? s.paddingVertical ?? s.padding ?? 0); };
const foot = (n: Node, own: boolean) => {
  const s = styleOf(n);
  return (s.marginBottom ?? s.marginVertical ?? s.margin ?? 0) + (own ? 0 : s.paddingBottom ?? s.paddingVertical ?? s.padding ?? 0);
};

it('the line that says the coach reviewed it stands clear of the first question', async () => {
  const Stack = createNativeStackNavigator();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const view = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}>
      <QueryClientProvider client={client}>
        <NavigationContainer initialState={{ index: 1, routes: [{ name: 'HomeMain' }, { name: 'Habits' }] }}>
          <Stack.Navigator>
            <Stack.Screen name="HomeMain" component={() => <Text>Home page</Text>} />
            <Stack.Screen name="Habits">{() => <HabitsScreen initialTab="checkin" />}</Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  const line = (await view.findByTestId('checkin-competence-pill')) as unknown as Node;
  const question = view.getByText('How are you feeling?') as unknown as Node;

  // All the room between the two, wherever it is set: under the line, over the question, or the gap of what holds both.
  const lineUp = upTo(line);
  const questionUp = upTo(question);
  const shared = lineUp.find((n) => questionUp.includes(n)) as Node;
  const room = lineUp.slice(0, lineUp.indexOf(shared)).reduce((sum, n, i) => sum + foot(n, i === 0), 0)
    + questionUp.slice(0, questionUp.indexOf(shared)).reduce((sum, n) => sum + top(n), 0)
    + (styleOf(shared).rowGap ?? styleOf(shared).gap ?? 0);
  await view.unmount();
  client.clear();
  expect(room).toBeGreaterThanOrEqual(16); // the streak card keeps 16 under it, the saved line 20
});
