/** LS on growth-project-mobile#1161: You laid out by the phone's own layout engine. The piece above the top moves nothing. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../services/queryClient';
import { onPhone, type Part } from '../testSupport/phoneScreen';

let mockSize = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockSize }));
jest.mock('../config/featureFlags', () => ({ featureFlags: new Proxy({}, { get: () => false }) }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn(async () => undefined) }) }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', name: 'Maximiliana Featherstonehaugh', email: 'm@example.test', role: 'student', coach_id: 'c1' }) }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: async () => ({ data: { id: 'c1', name: 'Sam Rivera' } }) } }));
jest.mock('../lib/packagePayment', () => ({ ...jest.requireActual('../lib/packagePayment'), listClientPlans: async () => [] }));
jest.mock('../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: async () => [] } }));
import YouScreen from '../screens/client/YouScreen';

const Stack = createNativeStackNavigator();
const find = (t: Part, id: string): Part | null => (t.props?.testID === id ? t : (t.children ?? []).reduce<Part | null>((f, c) => f ?? (typeof c === 'string' ? null : find(c, id)), null));
const without = (t: Part, id: string): Part => ({ ...t, children: t.children?.filter((c) => typeof c === 'string' || c.props?.testID !== id).map((c) => (typeof c === 'string' ? c : without(c, id))) ?? null });

it.each([[320, 568, 1], [320, 568, 1.3], [360, 640, 1.3], [390, 844, 1], [390, 844, 2], [390, 844, 3.1]])('%i by %i, text %f', async (width, height, fontScale) => {
  mockSize = { width, height, scale: 3, fontScale };
  queryClient.clear();
  const insets = { top: 47, bottom: 34, left: 0, right: 0 };
  const v = await render(
    <QueryClientProvider client={queryClient}>
      <SafeAreaInsetsContext.Provider value={insets}>
        <NavigationContainer><Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="Main" component={YouScreen} /></Stack.Navigator></NavigationContainer>
      </SafeAreaInsetsContext.Provider>
    </QueryClientProvider>,
  );
  await v.findByTestId('you-coach');
  const tree = v.toJSON() as unknown as Part;
  const page = find(tree, 'you-screen') as Part;
  expect(page).toBeTruthy();
  const phone = { width, height, fontScale, insets };
  const all = onPhone([page], phone);
  const piece = all.filter((p) => p.part.props?.testID === 'you-masthead-bleed');
  expect(piece).toHaveLength(1);
  const rest = all.filter((p) => p !== piece[0]).map(({ x, y, width: w, height: h }) => [x, y, w, h]);
  const old = onPhone([without(page, 'you-masthead-bleed')], phone).map(({ x, y, width: w, height: h }) => [x, y, w, h]);
  expect(rest).toEqual(old); // not a point wider, longer or moved
  const title = all.find((p) => (p.part.children ?? []).includes('You')) as { y: number };
  expect(title.y).toBeGreaterThan(insets.top);
  expect([piece[0].x, piece[0].y + piece[0].height, piece[0].width]).toEqual([0, 0, width]); // it ends where the page begins, edge to edge
  expect(piece[0].height).toBeGreaterThan(height); // no pull shows its upper end
  expect(StyleSheet.flatten(piece[0].part.props.style as object)).toMatchObject({ position: 'absolute' });
});
