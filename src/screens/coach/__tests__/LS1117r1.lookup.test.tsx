/**
 * LS seat, m#1117 round 1: Clients, the coach's own search. The guard's list says it needs nothing because "a drag on the
 * list closes the keyboard". On Android a drag starts only on a page longer than the screen, and a search that leaves two
 * or three clients is not (measured in the web preview at 360 x 800: two results, page 800 of 800; the second ends at 547,
 * the keyboard starts at 504). Needs you, which has the same search, now ends at the keyboard; this list does not.
 */
import React from 'react';
import { DeviceEventEmitter, Platform, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

// 20 clients: the search is on the page from 15 up.
const mockClients = ['Ada Nash', 'Ada Park', 'Ben Carter', 'Cleo Dunn', ...Array.from({ length: 16 }, (_, i) => `Client ${i}`)].map((name, i) => ({ id: `c${i}`, name, email: `c${i}@example.org`, created_at: '2026-10-01T10:00:00.000Z',
  activity: { shared: true, last_active_on: null, check_ins_to_review: 0, last_workout_on: null } }));
jest.mock('../../../services/api', () => ({
  coachApi: { getClients: async (status: string) => ({ data: status === 'archived' ? [] : mockClients }), getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }), sendNudge: jest.fn() },
}));
jest.mock('../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { cacheStorage: store, prefsStorage: store };
});
jest.mock('../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: async () => ({ data: { items: [] } }) } }));
jest.mock('../../../services/commandCenterApi', () => ({
  ...jest.requireActual('../../../services/commandCenterApi'),
  commandCenterApi: { getActionQueue: async () => ({ data: { items: [] } }) },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../../theme/ThemeProvider', () => {
  const anyColor = new Proxy({}, { get: () => '#000000' });
  return { useTheme: () => ({ colors: anyColor, semanticColors: anyColor }) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../ui', () => ({ Overline: jest.requireActual('react-native').Text, useScreenInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../lookup/ClientPeekSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../components/home/PushPermissionCard', () => () => null);

import ClientLookupScreen from '../lookup/ClientLookupScreen';

type Node = { type: string; props: Record<string, unknown>; parent: Node | null };
const realOS = Platform.OS;
afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); jest.restoreAllMocks(); });

it('Android: a search that leaves two clients: the page ends at the keyboard, so the second can be reached while typing', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
  jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, 360, 800, 0, 0));
  const nav = { navigate: jest.fn(), setParams: jest.fn(), isFocused: () => true, addListener: () => () => undefined, getParent: () => ({ navigate: jest.fn(), addListener: () => () => undefined }) } as never;
  await render(<ClientLookupScreen navigation={nav} route={undefined as never} />);
  await waitFor(() => expect(screen.getByTestId('lookup-search')).toBeTruthy());
  await fireEvent.changeText(screen.getByTestId('lookup-search'), 'ada');
  expect(screen.queryByText('Ben Carter')).toBeNull();
  const padded = () => {
    const found: number[] = [];
    for (let n = screen.getByText('Ada Park') as unknown as Node | null; n; n = n.parent) {
      if (n.type === 'View') found.push((StyleSheet.flatten(n.props.style as never) as { paddingBottom?: number } | undefined)?.paddingBottom ?? 0);
    }
    return found.includes(296);
  };
  expect(padded()).toBe(false);
  await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: 504, width: 360, height: 296 }, duration: 0, easing: 'keyboard' }); });
  expect(padded()).toBe(true);
});
