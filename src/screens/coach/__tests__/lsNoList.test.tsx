/** LS round 2: the real page and client; an answer for the days off that is no list. */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
import api from '../../../services/api';
import CoachTimeOffScreen from '../CoachTimeOffScreen';

const net = api as unknown as Record<'get' | 'post', jest.Mock>;
const settle = () => act(async () => { for (let i = 0; i < 20; i++) await new Promise((done) => setTimeout(done, 0)); });
afterEach(async () => { await cleanup(); });

it.each([['a page of a network', '<html>Sign in</html>'], ['an object', {}], ['nothing', null]])('N3: %s: the page stands, says that it did not load, and Add still sends', async (_n, data) => {
  let bad = true;
  net.get.mockImplementation(async (url: string) => {
    if (/overrides/.test(url)) return { data: bad ? data : [{ id: 'x', coach_id: 'coach-1', date: '2099-01-01T00:00:00.000Z', start_minute: null, end_minute: null, kind: 'holiday', note: null }] };
    if (/calendar/.test(url)) return { data: { sessions: [] } };
    return { data: { coach_id: 'coach-1', timezone: 'America/New_York', generated_at: '', slots: [] } };
  });
  net.post.mockClear();
  net.post.mockImplementation(async (_u: string, body: object) => ({ data: { id: 'o', ...body } }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  await render(<QueryClientProvider client={qc}><CoachTimeOffScreen /></QueryClientProvider>);
  await settle();
  expect([screen.queryAllByText(/load time off/).length, screen.queryAllByText('No time off planned.').length, screen.getAllByRole('button', { name: 'Add time off' }).length]).toEqual([1, 0, 1]);
  await fireEvent.press(screen.getByRole('button', { name: 'Add time off' }));
  await settle();
  expect(net.post.mock.calls.map(([, body]) => Object.keys(body as object).sort())).toEqual([['date', 'kind']]);
  bad = false;
  await fireEvent.press(screen.getByRole('button', { name: 'Refresh time off' }));
  await settle();
  expect([screen.queryAllByText(/load time off/).length, screen.queryAllByText(/full day off/).length > 0]).toEqual([0, true]);
  qc.clear();
});
