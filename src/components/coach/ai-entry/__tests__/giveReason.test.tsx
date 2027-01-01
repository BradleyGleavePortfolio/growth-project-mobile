/**
 * GIVE-REASON-M: a client's copy that could not be given says why. The numbers are those of the order; 3 for the page round
 * the bar is in workoutBuilderAnyLine.test.tsx, 5 in several/severalGive.test.tsx. The bar and its hook are the real ones.
 */
import React from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { allAnswered } from '../../../../testSupport/answers';
import { ClientCopyBar } from '../ClientCopyBar';

const mockPost = jest.fn();
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { post: (...a: unknown[]) => mockPost(...a) } }));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined), selectionAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens }) }));

/** As the server's filter sends it (backend src/filters/http-exception.filter.ts). */
const no = (status: number, message: string, error = 'Forbidden') =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: { statusCode: status, message, error, request_id: 'r-12345678' } } });
const coded = (status: number, code: string, message: string) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: { statusCode: status, code, message } } });
const page = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: '<html><body>Not Found</body></html>' } });
/** One client who is archived, who left or moved; and one whose account is gone (workout-builder.service.ts, assertMayGiveTo). */
const NOT_ON_THE_LIST = no(403, 'Client does not belong to this coach');
const NO_ACCOUNT = no(404, 'Client not found', 'Not Found');
const LOST = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const CONNECTION = 'The workout was not assigned to Omar. Check your connection and try again.';

const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
const os = Platform.OS;
beforeEach(() => { jest.clearAllMocks(); mockPost.mockReset(); say.mockImplementation(() => undefined); });
afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: os }); });

let client: QueryClient;
beforeEach(() => { client = new QueryClient({ defaultOptions: { mutations: { retry: false, gcTime: Infinity } } }); });
const open = () => render(
  <QueryClientProvider client={client}>
    <ClientCopyBar planId="copy-1" clientId="omar" firstName="Omar" prepare={async () => ({ ok: true, content: 'as it is' })} />
  </QueryClientProvider>,
);
const button = () => screen.getByTestId('client-copy-assign');
const tap = async () => { await act(async () => { fireEvent.press(button()); }); await allAnswered(client); };
const note = () => screen.queryByTestId('client-copy-note')?.props.children;
const keys = () => mockPost.mock.calls.map(([, , config]) => config.headers['Idempotency-Key']);
async function refused(err: unknown) {
  mockPost.mockRejectedValueOnce(err);
  await open();
  await tap();
  return note();
}

describe('1. a refusal says its reason, never the connection', () => {
  it.each([
    ['archived, left or moved', NOT_ON_THE_LIST, 'This person is not on your client list, so nothing was given.'],
    ['the account is gone', NO_ACCOUNT, 'This client account no longer exists.'],
    ['the workout is gone', no(404, 'Workout plan not found', 'Not Found'), 'This workout was archived.'],
    ['a refusal nobody has words for', no(400, 'scheduled_for must be a day', 'Bad Request'), 'Something went wrong. Not given.'],
    ['no right that has nothing to do with the client', no(403, 'Coach role required'), 'Something went wrong. Not given.'],
  ])('%s', async (_who, err, line) => { expect(await refused(err)).toBe(line); });
  // Only "Workout plan not found" means that the workout is gone; of a 404 in other words the reason is not known.
  it.each([
    ['the account is gone, from a server that sends a code with it', coded(404, 'client_not_found', 'This client account no longer exists.')],
    ['the same words with a full stop', no(404, 'Client not found.', 'Not Found')],
    ['no such route', no(404, 'Cannot POST /v1/workout-plans/copy-1/assignments', 'Not Found')],
    ['a page of a gateway', page(404)],
  ])('a 404 in other words, %s: not told as archived', async (_who, err) => { expect(await refused(err)).toBe('Something went wrong. Not given.'); });
});

describe('2. what is no refusal of this client', () => {
  it.each([
    ['no answer', LOST, CONNECTION],
    ['too many requests', no(429, 'ThrottlerException: Too Many Requests', 'Too Many Requests'), 'Could not give the workout: too many requests in a short time. Wait a minute, then retry.'],
    ['signed out', no(401, 'Unauthorized', 'Unauthorized'), 'Could not give the workout: your session has ended. Sign in again to carry on; anything already saved is kept.'],
  ])('%s: its words, and the next press asks again under the same key', async (_what, err, line) => {
    expect(await refused(err)).toBe(line);
    expect(button().props.accessibilityState).toEqual({ disabled: false, busy: false });
    mockPost.mockResolvedValueOnce({ data: { id: 'a1' } });
    await tap();
    expect([note(), keys().length, new Set(keys()).size]).toEqual(['Assigned to Omar for today.', 2, 1]);
  });
});

describe('3. who is not on the list is not asked for again', () => {
  it.each([['archived, left or moved', NOT_ON_THE_LIST], ['the account is gone', NO_ACCOUNT]])('%s: the button is off, a press sends nothing, the reason stays', async (_who, err) => {
    const line = await refused(err);
    expect(button().props.accessibilityState).toEqual({ disabled: true, busy: false });
    await tap();
    expect([mockPost.mock.calls.length, note()]).toEqual([1, line]);
  });
});

describe('4. a screen reader hears it', () => {
  it.each([['ios', ['This person is not on your client list, so nothing was given.']], ['android', []]] as const)('%s', async (system, heard) => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: system });
    await refused(NOT_ON_THE_LIST);
    // Android reads the live region by itself; an iPhone has none and is told.
    expect([say.mock.calls.map(([words]) => words), screen.getByTestId('client-copy-note').props.accessibilityLiveRegion]).toEqual([heard, 'polite']);
  });
  it('the same answer a second time is heard a second time', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    await refused(LOST);
    mockPost.mockRejectedValueOnce(LOST);
    await tap();
    expect(say.mock.calls.map(([words]) => words)).toEqual([CONNECTION, CONNECTION]);
  });
});
