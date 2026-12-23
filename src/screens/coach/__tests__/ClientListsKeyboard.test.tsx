/**
 * KEYBOARD-COACH-2-M: the two Clients lists while the keyboard is up. A drag closes it, but Android starts a drag only on
 * a page longer than the screen, and a search that leaves two or three clients is not one (LS seat, m#1117 round 1: at
 * 360 x 800 the second result ended at 547 and the keyboard started at 504). Both lists now end at the keyboard, as Needs
 * you does. With the older list the box itself is kept in view that way on a short phone (LO seat, C3).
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
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../ui', () => ({ Overline: jest.requireActual('react-native').Text, useScreenInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../lookup/ClientPeekSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../ui/skeletons', () => ({ SkeletonClientCard: () => null }));
jest.mock('../../../components/home/PushPermissionCard', () => () => null);

import ClientsListScreen from '../ClientsListScreen';
import { featureFlags } from '../../../config/featureFlags';
import { useCoachStore } from '../../../store/coachStore';

type Node = { type: string; props: Record<string, unknown>; parent: Node | null };
const realOS = Platform.OS;
const answerAs = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const UP = { endCoordinates: { screenX: 0, screenY: 504, width: 360, height: 296 }, duration: 0, easing: 'keyboard' };
const DOWN = { endCoordinates: { screenX: 0, screenY: 728, width: 360, height: 0 }, duration: 0, easing: 'keyboard' };
const emit = (name: string, e: object) => act(async () => { DeviceEventEmitter.emit(name, e); });
const parents = (id: string) => { const out: Node[] = []; for (let n = screen.getByText(id) as unknown as Node | null; n; n = n.parent) out.push(n); return out; };
const padding = (n: Node) => (StyleSheet.flatten(n.props.style as never) as { paddingBottom?: number } | undefined)?.paddingBottom ?? 0;
const lifts = () => parents('Ada Park').filter((n) => n.type === 'View' && padding(n) === 296).length;

/** The real page behind the Clients tab, searched for "ada": two of twenty clients are left. */
const searched = async (newer: boolean) => {
  jest.replaceProperty(featureFlags, 'coachClientLookup', newer);
  jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, 360, 800, 0, 0));
  const nav = { navigate: jest.fn(), setParams: jest.fn(), isFocused: () => true, addListener: () => () => undefined, getParent: () => ({ navigate: jest.fn(), addListener: () => () => undefined }) } as never;
  await render(<ClientsListScreen navigation={nav} route={undefined as never} />);
  await waitFor(() => expect(screen.getByText('Ben Carter')).toBeTruthy());
  await fireEvent.changeText(screen.getByTestId(newer ? 'lookup-search' : 'clients-search'), 'ada');
  await waitFor(() => expect(screen.queryByText('Ben Carter')).toBeNull());
};
afterEach(async () => {
  await emit('keyboardDidHide', DOWN);
  await act(async () => useCoachStore.getState().setSearchQuery(''));
  answerAs(realOS);
  jest.restoreAllMocks();
});

describe.each([['Clients', true], ['the older Clients list', false]] as const)('%s, a search that leaves two clients', (_name, newer) => {
  it('Android: the page ends at the keyboard while it is up, so the second client can be reached, and is as it was after', async () => {
    answerAs('android');
    await searched(newer);
    expect(lifts()).toBe(0);
    await emit('keyboardDidShow', UP);
    expect(lifts()).toBe(1);
    await emit('keyboardDidHide', DOWN);
    expect(lifts()).toBe(0);
  });

  it('iPhone: the list makes its own room; a drag still closes the keyboard and the first tap on a client works', async () => {
    answerAs('ios');
    await searched(newer);
    const list = parents('Ada Park').find((n) => /ScrollView$/.test(n.type));
    expect(list?.props).toMatchObject({ automaticallyAdjustKeyboardInsets: true, keyboardDismissMode: 'on-drag', keyboardShouldPersistTaps: 'handled' });
  });
});
