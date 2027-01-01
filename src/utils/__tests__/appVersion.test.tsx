/**
 * VERSION-LINE: the foot of You, client Settings and coach Settings names the version of the app that is installed, as the
 * store does. It was typed by hand ("v1.0.0") and would be untrue from the next version on.
 */
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import CoachSettings from '../../screens/coach/SettingsScreen';
import ClientSettings from '../../screens/client/SettingsScreen';
import YouScreen from '../../screens/client/YouScreen';

jest.mock('expo-application', () => ({ ...jest.requireActual('expo-application'), nativeApplicationVersion: '1.2.3' }));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getParent: () => undefined, addListener: () => () => undefined };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useIsFocused: () => true, useNavigation: () => mockNav,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
let mockUser: Record<string, unknown> | null = null;
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useAIBudget', () => ({ useAIBudget: () => ({ isError: true }) }));
jest.mock('../../hooks/useCalendar', () => ({ useBookingOptions: () => ({ isError: false }) }));
jest.mock('../../hooks/useBiometricGate', () => ({ isBiometricSupportedOnDevice: async () => true, getBiometricOptIn: async () => false }));

test.each<[string, string, () => React.ReactElement]>([
  ['You', 'student', () => <YouScreen />],
  ['client Settings', 'student', () => <ClientSettings navigation={mockNav as never} />],
  ['coach Settings', 'coach', () => <CoachSettings />],
])('%s names the installed version', async (_page, role, page) => {
  mockUser = { id: 'u1', role, name: 'Riley Hartwell', email: 'riley@example.com', coach_id: role === 'student' ? 'c1' : null };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const metrics = { insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 393, height: 852 } };
  const view = await render(
    <QueryClientProvider client={client}><SafeAreaProvider initialMetrics={metrics}>{page()}</SafeAreaProvider></QueryClientProvider>,
  );
  await act(async () => { await new Promise((done) => { setImmediate(done); }); });
  expect(screen.getByText('TGP Fitness v1.2.3')).toBeTruthy();
  expect(screen.queryByText('TGP Fitness v1.0.0')).toBeNull();
  await act(async () => { view.unmount(); });
});
