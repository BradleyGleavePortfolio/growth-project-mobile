/**
 * AUDIT LS round 2 on growth-project-mobile#1200, B1: the second save of the booking options waits for the first, and a
 * save that waits is written to the phone with the rest of the cache. When the app is closed in that moment, the next
 * start brings it back as a save that nobody can send, and every later save waits behind it for good.
 * Real parts: the page, its hook, the library and the app's own saved cache. Only the network is a stand-in.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import type { BookingOptionsView } from '../../../api/schedulingApi';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  schedulingApi: { getMyBookingOptions: jest.fn(), updateMyBookingOptions: jest.fn() },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import { createIdentityPersistence, type IdentityPersistence } from '../../../services/queryClient';
import CoachBookingOptionsScreen from '../CoachBookingOptionsScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
let server: BookingOptionsView;
const settle = (ms = 60) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const running: { qc: QueryClient; kept: IdentityPersistence }[] = [];

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), advanceTimers: true });
  jest.clearAllMocks();
  await AsyncStorage.clear();
  server = { coach_id: 'coach-1', min_notice_minutes: 720, booking_window_days: 60, buffer_after_minutes: 15, buffer_before_minutes: 0, daily_max_sessions: 8, cancel_notice_hours: 24 };
  api.getMyBookingOptions.mockImplementation(async () => server);
  api.updateMyBookingOptions.mockImplementation(async (input) => { server = { ...server, ...input }; return server; });
});
afterEach(async () => { await cleanup(); running.splice(0).forEach(({ qc, kept }) => { kept.retire(); qc.clear(); }); jest.useRealTimers(); });

/** A start of the app: a new client, filled with what the phone kept for this coach. */
async function start() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const kept = createIdentityPersistence('coach-1', { client: qc });
  running.push({ qc, kept });
  await act(async () => { const read = kept.restore({ timeoutMs: 4000 }); await jest.advanceTimersByTimeAsync(50); await read; });
  return {
    open: async () => {
      const view = await render(<QueryClientProvider client={qc}><CoachBookingOptionsScreen /></QueryClientProvider>);
      await settle();
      const button = () => view.getByTestId('booking-options-save');
      return {
        save: async (field: string, typed: string) => { await fireEvent.changeText(view.getByTestId(`booking-options-${field}`), typed); await fireEvent.press(button()); await settle(); },
        button: () => (within(button() as never).queryByText('Saving') ? 'Saving' : 'Save booking options'),
        leave: async () => { await view.unmount(); await settle(); },
      };
    },
    /** The app is closed: nothing more is written, nothing more is answered. */
    close: async () => { kept.retire(); await cleanup(); await jest.advanceTimersByTimeAsync(100); },
  };
}
const hangs = () => new Promise<never>(() => undefined);

describe('the window', () => {
  it.each([['answered, closed two seconds later', true, 2000], ['answered, closed at once', true, 100], ['sent, not answered, closed at once', false, 100], ['sent, not answered, closed two seconds later', false, 2000]])('the second save is %s', async (name, answered, ms) => {
    const app = await start();
    let first: () => void = () => undefined;
    api.updateMyBookingOptions.mockImplementationOnce(() => new Promise((done) => { first = () => { server = { ...server, buffer_after_minutes: 20 }; done(server); }; }));
    if (!answered) api.updateMyBookingOptions.mockImplementationOnce(hangs);
    const one = await app.open();
    await one.save('buffer-after', '20');
    await one.leave();
    const two = await app.open();
    await two.save('cancel-notice', '48');
    await settle(3000);
    await act(async () => first());
    if (!answered) api.updateMyBookingOptions.mockImplementationOnce(hangs);
    await settle(ms);
    const calls = api.updateMyBookingOptions.mock.calls.length;
    await app.close();
    api.updateMyBookingOptions.mockReset();
    api.updateMyBookingOptions.mockImplementation(async (input) => { server = { ...server, ...input }; return server; });
    const page = await (await start()).open();
    await page.save('window', '30');
    await settle(120_000);
    process.stderr.write(`\nOUT window, ${name}: sent before ${calls}, sent after the restart ${api.updateMyBookingOptions.mock.calls.length}, button ${page.button()}\n`);
  });
  it('signing in again clears it: a start without the saved cache', async () => {
    const app = await start();
    api.updateMyBookingOptions.mockImplementationOnce(hangs);
    const one = await app.open(); await one.save('buffer-after', '20'); await one.leave();
    const two = await app.open(); await two.save('cancel-notice', '48'); await settle(3000);
    await app.close();
    await AsyncStorage.clear();
    const page = await (await start()).open();
    await page.save('window', '30');
    process.stderr.write(`\nOUT saved cache cleared: button ${page.button()}, server ${server.booking_window_days}\n`);
  });
});
