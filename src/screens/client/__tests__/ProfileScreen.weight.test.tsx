/** REFINE-2-1, 6: "Current weight" on Profile is the newest weigh-in; the weight of sign-up stands only where there is none, or none could be read. */
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockHistory = jest.fn();
const mockSamples = jest.fn();
jest.mock('../../../hooks/useCurrentUser', () => {
  const user = { id: 'client', name: 'Margaret', email: 'client@example.test', profile: { current_weight_lbs: 172, target_weight_lbs: 160 } };
  return { useCurrentUser: () => user };
});
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: (enter: () => void | (() => void)) => require('react').useEffect(enter, [enter]),
}));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn() },
  profileApi: { get: async () => ({ data: { current_weight_lbs: 172, target_weight_lbs: 160 } }) },
  weightApi: { getHistory: (...args: unknown[]) => mockHistory(...args) },
}));
jest.mock('../../../api/wearablesSamplesApi', () => ({ wearablesSamplesApi: { getSamples: (...args: unknown[]) => mockSamples(...args) } }));
jest.mock('../../../api/macrosApi', () => ({ macrosApi: { currentForSelf: async () => ({ data: null }) } }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn(), prepareSignOutConfirm: jest.fn() }));
jest.mock('../../../utils/logger', () => ({ logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() } }));
jest.mock('../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/community/MilestoneCabinet', () => () => null);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
import { allAnswered } from '../../../testSupport/answers';
import ProfileScreen from '../ProfileScreen';

const WEIGH_INS = [
  { id: 'b', date: '2027-01-24', weight_lbs: 169.4, created_at: '2027-01-24T12:00:00Z' },
  { id: 'a', date: '2027-01-04', weight_lbs: 172, created_at: '2027-01-04T12:00:00Z' },
];
const open = async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const page = await render(<QueryClientProvider client={cache}><ProfileScreen /></QueryClientProvider>);
  return { page, cache, weight: () => page.getByLabelText(/^Current weight: /).props.accessibilityLabel as string };
};
beforeEach(() => {
  mockHistory.mockReset().mockResolvedValue({ data: WEIGH_INS });
  mockSamples.mockReset().mockResolvedValue({ series: [] });
});

it('says the newest weigh-in, not the weight of sign-up, and leaves the target as it is', async () => {
  const { page, weight } = await open();
  await waitFor(() => expect(weight()).toBe('Current weight: 169.4 lbs. Tap to edit.'));
  expect(page.queryByText('172 lbs')).toBeNull();
  expect(page.getByText('160 lbs')).toBeTruthy();
});

it('says it too while the scales have not answered', async () => {
  mockSamples.mockReturnValue(new Promise(() => undefined));
  const { weight } = await open();
  await waitFor(() => expect(weight()).toBe('Current weight: 169.4 lbs. Tap to edit.'));
});

it.each([
  ['there is no weigh-in', () => mockHistory.mockResolvedValue({ data: [] })],
  ['the read failed', () => mockHistory.mockRejectedValue(new Error('offline'))],
])('keeps the number of the profile when %s, never a dash', async (_when, set) => {
  set();
  const { weight, cache } = await open();
  await allAnswered(cache);
  expect(mockHistory).toHaveBeenCalled();
  expect(weight()).toBe('Current weight: 172 lbs. Tap to edit.');
});
