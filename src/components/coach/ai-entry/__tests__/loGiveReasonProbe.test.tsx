/** Review probe LO-GIVE-REASON-M-1. Never merged. */
import React from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { ClientCopyBar } from '../ClientCopyBar';
import { whyNotThisClient } from '../../../../utils/coach/notGiven';
import { canTryAgain, failedIn, giveAgain, resultLine, runLine, runTitle, startGiving } from '../../../../screens/coach/several/giving';
import { useGiving } from '../../../../store/givingStore';
import { whyNoWorkout } from '../../../../utils/coach/notGiven';

const mockPost = jest.fn();
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { post: (...a: unknown[]) => mockPost(...a) } }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined), selectionAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens }) }));

const no = (status: number, data: unknown) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
const body = (statusCode: number, message: unknown, error: string, more = {}) => no(statusCode, { statusCode, message, error, timestamp: 't', path: '/workout-plans/p/assignments', request_id: 'r-12345678', ...more });
const LOST = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const os = Platform.OS;
const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
beforeEach(() => { mockPost.mockReset(); say.mockReset(); say.mockImplementation(() => undefined); useGiving.setState({ runs: [] }); });
afterEach(async () => { await cleanup(); Object.defineProperty(Platform, 'OS', { configurable: true, value: os }); });

const open = (prepare = async () => ({ ok: true, content: 'as it is' })) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false, gcTime: Infinity } } })}>
    <ClientCopyBar planId="copy-1" clientId="omar" firstName="Omar" prepare={prepare} />
  </QueryClientProvider>,
);
const button = () => screen.getByTestId('client-copy-assign');
const tap = () => act(async () => { fireEvent.press(button()); await new Promise((r) => setTimeout(r, 0)); });
const note = () => screen.queryByTestId('client-copy-note')?.props.children;

describe('what the server answers today for one client', () => {
  it.each([
    ['LIVE/MAIN 403 off the list', body(403, 'Client does not belong to this coach', 'Forbidden')],
    ['LIVE/MAIN 404 account gone', body(404, 'Client not found', 'Not Found')],
    ['MAIN 404 workout archived', body(404, 'Workout plan not found', 'Not Found')],
    ['403 bare Forbidden (plan of another coach)', body(403, 'Forbidden', 'Forbidden')],
    ['403 coach role', body(403, 'Coach role required', 'Forbidden')],
    ['400 list', body(400, ['scheduled_for must be a day'], 'Bad Request')],
    ['409 the first try is still running', body(409, 'Request in progress - retry in a moment', 'Conflict')],
    ['500', body(500, 'Internal server error', 'Internal Server Error')],
    ['503', body(503, 'x', 'Service Unavailable')],
    ['408', body(408, 'x', 'Request Timeout')],
    ['html page of a proxy 403', no(403, '<html>')],
    ['null body 404', no(404, null)],
    ['LOCKED_DUNNING', body(403, 'locked', 'Forbidden', { code: 'LOCKED_DUNNING' })],
    ['FUTURE 403 with the code and the sentence', body(403, 'This person is not on your client list, so nothing was given.', 'Forbidden', { code: 'not_your_client' })],
    ['FUTURE 404 with the code and the sentence', body(404, 'This client account no longer exists.', 'Not Found', { code: 'client_not_found' })],
    ['FUTURE 404 same words with a full stop', body(404, 'Client not found.', 'Not Found', { code: 'client_not_found' })],
    ['no answer', LOST],
  ])('PRINT %s', (what, err) => { process.stdout.write(`PROBE ${what} => ${JSON.stringify(whyNotThisClient(err))}\n`); });
});

it('gone; the page is left and opened again after the client came back: given at once', async () => {
  mockPost.mockRejectedValueOnce(body(403, 'Client does not belong to this coach', 'Forbidden'));
  const v = await open(); await tap();
  expect(button().props.accessibilityState.disabled).toBe(true);
  await v.unmount();
  mockPost.mockResolvedValueOnce({ data: { id: 'a' } });
  await open();
  expect(button().props.accessibilityState.disabled).toBe(false);
  await tap();
  expect([note(), mockPost.mock.calls.length]).toEqual(['Assigned to Omar for today.', 2]);
});

it('lost, then refused as off the list, then the button is off', async () => {
  mockPost.mockRejectedValueOnce(LOST).mockRejectedValueOnce(body(403, 'Client does not belong to this coach', 'Forbidden'));
  await open(); await tap();
  expect(button().props.accessibilityState.disabled).toBe(false);
  await tap();
  expect([note(), button().props.accessibilityState.disabled]).toEqual(['This person is not on your client list, so nothing was given.', true]);
});

it('iPhone hears the saving line and the success too, Android nothing', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  const prepare = jest.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true, content: 'c' });
  mockPost.mockResolvedValueOnce({ data: { id: 'a' } });
  await open(prepare); await tap(); await tap();
  expect(say.mock.calls.map(([w]) => w)).toEqual(['Your last edit is still saving. Assign again in a moment.', 'Assigned to Omar for today.']);
});

describe('many at once, by name and in number', () => {
  const people = Array.from({ length: 120 }, (_, i) => ({ id: `c${i}`, name: `Name ${i}` }));
  const settle = async () => { for (let i = 0; i < 30; i += 1) await new Promise((r) => setTimeout(r, 0)); };
  it('120 people: 3 are off the list, one block has no answer; the second try asks only for that block, and nobody gets it twice', async () => {
    const has = new Map<string, number>();
    const asked: string[][] = [];
    let lostOnce = true;
    const OFF: Record<string, string> = { c3: 'not_your_client', c4: 'client_not_found', c110: 'not_your_client' };
    const WORDS: Record<string, string> = { not_your_client: 'This person is not on your client list, so nothing was given.', client_not_found: 'This client account no longer exists.' };
    const send = async (ids: string[]) => {
      asked.push(ids);
      const results = ids.map((id) => {
        if (OFF[id]) return { client_id: id, status: 'failed' as const, code: OFF[id], message: WORDS[OFF[id]] };
        if (has.has(id)) return { client_id: id, status: 'already_assigned' as const, assignment_id: `a${id}` };
        has.set(id, 1);
        return { client_id: id, status: 'assigned' as const, assignment_id: `a${id}` };
      });
      if (ids.includes('c60') && lostOnce) { lostOnce = false; throw LOST; } // given, the answer was lost
      return { results } as never;
    };
    const key = startGiving({ name: 'Upper body', from: '2026-12-28', once: true, people, send, refusal: whyNoWorkout, after: () => undefined } as never);
    await settle();
    const run = () => useGiving.getState().runs.find((r) => r.key === key)!;
    process.stdout.write(`PROBE many 1: ${runTitle(run())} | ${runLine(run())} | failed ${failedIn(run()).length} | asked ${asked.map((a) => a.length)}\n`);
    expect([resultLine(run(), 'c3'), resultLine(run(), 'c4'), resultLine(run(), 'c60')]).toEqual([WORDS.not_your_client, WORDS.client_not_found, 'No answer came back. Try again, nobody gets it twice.']);
    const again = Object.values(run().results).filter(canTryAgain).map((r) => r.client_id);
    expect([again.length, again.some((id) => OFF[id])]).toEqual([50, false]);
    giveAgain(key, again);
    await settle();
    process.stdout.write(`PROBE many 2: ${runTitle(run())} | ${runLine(run())} | failed ${failedIn(run()).length} | asked ${asked.map((a) => a.length)}\n`);
    expect([has.size, failedIn(run()).length, asked.at(-1)!.length]).toEqual([117, 3, 50]);
  });
});
