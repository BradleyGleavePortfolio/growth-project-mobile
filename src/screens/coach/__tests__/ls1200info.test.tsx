import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import type { BookingOptionsView } from '../../../api/schedulingApi';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  schedulingApi: { getMyBookingOptions: jest.fn(), updateMyBookingOptions: jest.fn() },
}));
import { schedulingApi } from '../../../api/schedulingApi';
import CoachBookingOptionsScreen from '../CoachBookingOptionsScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const KEY = ['scheduling', 'bookingOptions'];
const BASE: BookingOptionsView = { coach_id: 'coach-1', min_notice_minutes: 720, booking_window_days: 60, buffer_after_minutes: 15, buffer_before_minutes: 0, daily_max_sessions: 8, cancel_notice_hours: 24 };
let server: BookingOptionsView;
type Wait = { ok: () => void; no: (e: unknown) => void };
let waiting: Wait[];
let refuse: Record<number, boolean>;
const clients: QueryClient[] = [];
const settle = (ms = 60) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const say = (name: string, value: unknown) => process.stderr.write(`\nOUT ${name}: ${JSON.stringify(value)}\n`);
beforeEach(() => {
  jest.useFakeTimers({ advanceTimers: true });
  jest.clearAllMocks();
  [server, waiting, refuse] = [{ ...BASE }, [], {}];
  api.getMyBookingOptions.mockImplementation(async () => server);
  let n = 0;
  api.updateMyBookingOptions.mockImplementation((input) => new Promise((done, fail) => {
    n += 1;
    if (!refuse[n]) server = { ...server, ...input };
    const after = server;
    waiting.push({ ok: () => done(after), no: fail });
  }));
});
afterEach(async () => { await cleanup(); clients.splice(0).forEach((c) => c.clear()); jest.useRealTimers(); });
const newClient = () => { const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } }); clients.push(qc); return qc; };
async function open(qc: QueryClient) {
  const view = await render(<QueryClientProvider client={qc}><CoachBookingOptionsScreen /></QueryClientProvider>);
  await settle();
  const button = () => view.getByTestId('booking-options-save');
  const text = (id: string) => (view.queryByTestId(id)?.props.children as string | undefined) ?? null;
  return {
    view, text,
    type: async (field: string, typed: string) => { await fireEvent.changeText(view.getByTestId(`booking-options-${field}`), typed); },
    value: (field: string) => view.getByTestId(`booking-options-${field}`).props.value as string,
    press: async () => { await fireEvent.press(button()); await settle(); },
    button: () => (within(button() as never).queryByText('Saving') ? 'Saving' : 'Save'),
    leave: async () => { await view.unmount(); await settle(); },
  };
}
const E500 = { response: { status: 500, data: {} } };
const answer = async (how: 'saved' | 'refused' | 'saved, the answer is lost') => { const w = waiting.shift()!; await act(async () => (how === 'saved' ? w.ok() : w.no(E500))); await settle(); };
const HOW = ['saved', 'refused', 'saved, the answer is lost'] as const;
const WHEN = ['before the second page', 'while the second page is typed on', 'after the second Save'] as const;
const PAGE = ['stays', 'is left'] as const;

describe('what is said', () => {
  const told = (page: Awaited<ReturnType<typeof open>>) => ({ saved: page.text('booking-options-saved'), error: page.text('booking-options-form-error'), breakAfter: page.value('buffer-after') });
  it('OUT the first is refused while the second page is open', async () => {
    refuse = { 1: true };
    const qc = newClient();
    const one = await open(qc);
    await one.type('buffer-after', '20'); await one.press(); await one.leave();
    const two = await open(qc);
    await two.type('cancel-notice', '48'); await two.press();
    await answer('refused');
    say('first refused, second still waits', told(two));
    await answer('saved');
    say('first refused, second saved', told(two));
  });
  it('OUT typed while the button says Saving', async () => {
    const page = await open(newClient());
    await page.type('window', '30'); await page.press();
    await page.type('buffer-after', '45');
    say('typed 45 while Saving', [page.button(), page.value('buffer-after')]);
    await answer('saved');
    say('after the answer', told(page));
  });
  it('OUT a refusal over a rule the page shows with an old number: the coach types the shown number again', async () => {
    const page = await open(newClient());
    server = { ...server, min_notice_minutes: 2880 };
    const message = 'Minimum notice (2 days) must be shorter than how far ahead clients may book (1 day).';
    api.updateMyBookingOptions.mockImplementation(async (input) => {
      const next = { ...server, ...input };
      if (next.min_notice_minutes >= next.booking_window_days * 1440) throw { response: { status: 400, data: { code: 'INVALID_BOOKING_OPTIONS', message } } };
      return (server = next);
    });
    await page.type('window', '1'); await page.press();
    await page.type('notice', '12'); await page.press();
    say('sent', api.updateMyBookingOptions.mock.calls);
    say('says', [page.text('booking-options-error-min_notice_minutes'), page.value('notice'), page.text('booking-options-form-error')]);
  });
});
