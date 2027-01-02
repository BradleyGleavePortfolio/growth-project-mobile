/**
 * MSG-TIME-M: a coach's first message goes out 15 minutes after the client joined, and by then the app is closed. So Home asks
 * for alerts first on the page the first time it opens, with nothing unread yet: the real Home, the real card and the real way
 * of the address, over a made-up phone and server.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

let mockPhone: { status: string; canAskAgain: boolean };
const mockQuestion = jest.fn(async () => { mockPhone = { status: 'granted', canAskAgain: true }; return mockPhone; });
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: async () => mockPhone,
  requestPermissionsAsync: () => mockQuestion(),
  setNotificationChannelAsync: async () => undefined,
  getExpoPushTokenAsync: async () => ({ data: 'address-of-this-phone' }),
  AndroidImportance: { MAX: 5 },
}));
const mockServer: { address: string | null } = { address: null };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => ({ data: url === '/messages/unread-count' ? { total: 0 } : {}, headers: {} }) },
  usersApi: { updatePushToken: async (address: string) => { mockServer.address = address; } },
}));
const mockKept = new Map<string, string>();
jest.mock('../../../storage/mmkv', () => ({
  prefsStorage: { getStringAsync: async (k: string) => mockKept.get(k), set: async (k: string, v: string) => void mockKept.set(k, v) },
}));
const mockUser = { id: 'u1', coach_id: 'c1', profile: {} };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
const mockRead = { data: undefined, isSuccess: true, isError: false, refetch: jest.fn() };
jest.mock('../../../hooks/useApi', () => ({ useTodayCheckIn: () => mockRead }));
jest.mock('../../../hooks/useWearableSamples', () => ({ useWearableSamples: () => mockRead }));
jest.mock('../../../hooks/useWearableConnections', () => ({ useWearableConnections: () => mockRead }));
jest.mock('../../../hooks/useDeviceHealthOnOpen', () => ({ useDeviceHealthOnOpen: jest.fn() }));
for (const part of ['home/HomeHeaderActions', 'home/rings/HomeRomanLine', 'home/rings/HomeTiles', 'tour/TourTip', 'coachless/CoachlessHomeSlot', 'renewal/RenewalHome',
  'PendingInviteBanner', 'join/FinishJoining', 'home/ProfileNudge', 'home/CoachIntroductionBanner', 'home/FullMacrosIntroCard']) {
  jest.doMock(`../../../components/${part}`, () => () => null);
}
jest.mock('../../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));

const RingsHomeScreen = require('../home/RingsHomeScreen').default as typeof import('../home/RingsHomeScreen').default;

const props: React.ComponentProps<typeof RingsHomeScreen> = {
  user: mockUser as React.ComponentProps<typeof RingsHomeScreen>['user'],
  day: {
    ready: true, error: null, retrying: false, calories: 0, calorieTarget: 1850, carbsTarget: 200, fatTarget: 60,
    protein: 0, carbs: 0, fat: 0, proteinTarget: 150, simple: false, waterOz: 0,
  },
  workout: { history: [], assignments: [], active: null, unsent: [], kept: null, exists: true, label: 'Start Full Body A', hint: '', onContinue: jest.fn(), hasCoachPlan: true, starts: true },
  refreshing: false,
  onRefresh: async () => undefined,
  onTryAgain: async () => undefined,
};
const SENTENCE = 'Turn on notifications so you see it when your coach writes.';

beforeEach(() => {
  mockKept.clear();
  mockServer.address = null;
  mockQuestion.mockClear();
  mockUser.coach_id = 'c1';
});

it.each<[string, string]>([
  ['iPhone', 'undetermined'],
  ['Samsung', 'denied'], // Android 13 and later say so before they ever asked; that they can be asked is in canAskAgain
])('joined, no message yet, %s: the ask stands first on Home; the app is closed, and when the message goes out the server has the address', async (_, status) => {
  mockPhone = { status, canAskAgain: true };
  await render(<RingsHomeScreen {...props} />);
  expect(await screen.findByText(SENTENCE)).toBeTruthy();
  const tree = JSON.stringify(screen.toJSON(), (k, v) => (k === 'refreshControl' ? undefined : v));
  const at = ['"home-dials"', '"push-permission-card"', '"home-continue-cta"', '"home-notice-slot"'].map((id) => tree.indexOf(id));
  expect(at.every((i, n) => i > (n ? at[n - 1] : 0))).toBe(true);
  expect(mockQuestion).not.toHaveBeenCalled(); // the phone's own question only after the tap

  await fireEvent.press(screen.getByLabelText('Turn on notifications'));
  await waitFor(() => expect(screen.queryByTestId('push-permission-card')).toBeNull());
  await screen.unmount(); // the app is closed; 15 minutes later the server writes to the address it has
  expect(mockQuestion).toHaveBeenCalledTimes(1);
  expect(mockServer.address).toBe('address-of-this-phone');
});

it('a client without a coach is asked as before, in the last place', async () => {
  mockUser.coach_id = '';
  mockPhone = { status: 'undetermined', canAskAgain: true };
  await render(<RingsHomeScreen {...props} />);
  expect(await screen.findByText('Turn on notifications for reminders you set in the app.')).toBeTruthy();
  const tree = JSON.stringify(screen.toJSON(), (k, v) => (k === 'refreshControl' ? undefined : v));
  expect(tree.indexOf('"push-permission-card"')).toBeGreaterThan(tree.indexOf('"home-notice-slot"'));
});
