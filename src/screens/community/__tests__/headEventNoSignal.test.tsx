/**
 * LO-1174-1. An answer to an event with no signal, in the app's own query client with its retries: the sentence over the
 * buttons, and what stands there some seconds later, when the event has been read again and that failed too.
 * Real: the page, its hooks, the query client. Stood in: HTTP, the navigator, the signed-in person, icons.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true, isFocused: () => true, getState: () => ({ index: 1 }) };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation, useRoute: () => ({ key: 'k', params: { eventId: '00000062-0000-4000-8000-000000000000' } }), useIsFocused: () => true, useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
const mockSignal = { on: true };
const mockGet = jest.fn(), mockPost = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) }, coachApi: {} }));

import CommunityEventDetailScreen from '../CommunityEventDetailScreenHead';
import { queryClient } from '../../../services/queryClient';

const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const AT = '2026-12-27T09:00:00.000Z';
const EVENT = { id: id(62), workspace_id: id(1), cohort_id: null, created_by_user_id: id(20), title: 'Sunday walk along the river', description: 'Meet at the bridge.', state: 'scheduled', starts_at: AT, ends_at: null,
  external_url: null, reflected_at: null, canceled: false, rsvp_counts: { going: 3, maybe: 0, declined: 0, attended: 0, missed: 0 }, viewer_rsvp_status: null, created_at: AT, updated_at: AT };
const none = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
beforeEach(() => {
  mockSignal.on = true; queryClient.clear(); jest.useFakeTimers();
  mockGet.mockReset().mockImplementation(async (url: string) => { if (!mockSignal.on) throw none(); if (/events/.test(url)) return { data: { event: EVENT } }; throw none(); });
  mockPost.mockReset().mockImplementation(async () => { throw none(); });
});
afterEach(() => { queryClient.clear(); jest.useRealTimers(); });
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

it('no signal: the answer that failed says so, and the event with its day, its sentence and its buttons still stands there ten seconds later', async () => {
  const view = await render(
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}><CommunityEventDetailScreen /></SafeAreaProvider>
    </QueryClientProvider>,
  );
  await pass(200);
  mockSignal.on = false;
  await fireEvent.press(view.getByTestId('community-event-rsvp-going'));
  await pass(200);
  const now = { sentence: !!view.queryByTestId('community-event-rsvp-error'), title: !!view.queryByText('Sunday walk along the river') };
  await pass(10_000);
  const later = { sentence: !!view.queryByTestId('community-event-rsvp-error'), title: !!view.queryByText('Sunday walk along the river') };
  expect({ now, later }).toEqual({ now: { sentence: true, title: true }, later: { sentence: true, title: true } });
  await view.unmount();
});
