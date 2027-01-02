/**
 * PHONE-LOOKS-3-M: "You are offline" stood there for a moment while the server answered. NetInfo asks one outside address
 * whether there is a network, and says no after one failed answer; five seconds later it asks again. The bar waits for the
 * second answer. A phone with no connection at all says so at once.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';

jest.mock('../../lib/userCache', () => ({ readUserCacheSync: () => ({ role: 'coach' }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import OfflineBanner from '../OfflineBanner';

const LINE = 'You are offline. Reconnect to see the latest.';
const net = NetInfo as unknown as { __setState: (next: object) => void; __reset: () => void };
const says = (next: object) => act(async () => { net.__setState(next); });
const later = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => { jest.useFakeTimers(); net.__reset(); });
afterEach(() => { jest.useRealTimers(); });

it('one failed answer, and the second one comes: no bar', async () => {
  const view = await render(<OfflineBanner />);
  await says({ isConnected: true, isInternetReachable: false });
  expect(view.queryByText(LINE)).toBeNull();
  await later(6000);
  expect(view.queryByText(LINE)).toBeNull();
  await says({ isInternetReachable: true });
  await later(60000);
  expect(view.queryByText(LINE)).toBeNull();
});

it('the second answer fails too: the bar comes, and goes with the first good answer; the next time it waits again', async () => {
  const view = await render(<OfflineBanner />);
  await says({ isConnected: true, isInternetReachable: false });
  await later(8000);
  expect(view.getByText(LINE)).toBeTruthy();
  await says({ isInternetReachable: true });
  expect(view.queryByText(LINE)).toBeNull();
  await says({ isInternetReachable: false });
  expect(view.queryByText(LINE)).toBeNull();
});

it('no connection at all: the bar is there at once, also when it was waiting', async () => {
  const view = await render(<OfflineBanner />);
  await says({ isConnected: false, isInternetReachable: false });
  expect(view.getByText(LINE)).toBeTruthy();
  await says({ isConnected: true, isInternetReachable: true });
  expect(view.queryByText(LINE)).toBeNull();
  await says({ isInternetReachable: false });
  await says({ isConnected: false });
  expect(view.getByText(LINE)).toBeTruthy();
});
