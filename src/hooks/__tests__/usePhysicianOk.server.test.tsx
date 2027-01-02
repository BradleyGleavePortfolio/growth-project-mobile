/**
 * OK-KEPT: "I have the OK" is kept by the server, so it is there after a sign-in on any phone. An answer that an earlier app
 * left on the phone moves there once. A server without the field (`physician_ok_at` is missing) is never sent anything: with it
 * the word stays on the phone, as before. The real hook and store over a stand-in for the server.
 */
import { act, cleanup, renderHook } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { usePhysicianOk } from '../usePhysicianOk';

jest.mock('../useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-a' }) }));
jest.mock('../useRefreshOnOpen', () => ({ useRefreshOnOpen: () => undefined }));
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url), post: (url: string, body: unknown) => mockPost(url, body) } }));

const DAY = '2027-01-02T09:00:00.000Z';
const secure = (SecureStore as unknown as { __store: Map<string, string> }).__store;
/** What the server holds: a day, null, or undefined for the server of before. */
let kept: string | null | undefined;
let signal: boolean;
const wait = (ms = 50) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
/** The app is opened anew. */
const open = async () => {
  await cleanup();
  const { result } = await renderHook(() => usePhysicianOk());
  await wait();
  return () => result.current;
};
const posts = () => mockPost.mock.calls.map(([url]) => url);

beforeEach(() => {
  jest.useFakeTimers();
  secure.clear();
  kept = null;
  signal = true;
  mockGet.mockReset().mockImplementation(async () => {
    if (!signal) throw new Error('offline');
    return { data: { answers: { P2: 'yes' }, completed: true, ...(kept === undefined ? {} : { physician_ok_at: kept }) } };
  });
  mockPost.mockReset().mockImplementation(async () => {
    if (!signal) throw new Error('offline');
    kept = DAY;
    return { data: { physician_ok_at: DAY } };
  });
});
afterEach(async () => { await cleanup(); jest.useRealTimers(); });

it('a phone that knows nothing of it does not ask again when the server has it', async () => {
  kept = DAY;
  const now = await open();
  expect(now()).toMatchObject({ known: true, waits: false });
  expect(posts()).toEqual([]);
});

it('a tap is sent once, leaves the phone, and holds after the next start', async () => {
  const now = await open();
  expect(now()).toMatchObject({ known: true, waits: true });
  await act(async () => { now().haveIt(); });
  expect(now()).toMatchObject({ known: true, waits: false });
  await wait();
  expect(posts()).toEqual(['/me/onboarding/physician-ok']);
  expect([...secure]).toEqual([['physician_last', 'free:client-a']]);
  const later = await open();
  expect(later().waits).toBe(false);
  expect(posts()).toHaveLength(1);
});

it('an answer that an earlier app kept on the phone moves to the server once', async () => {
  secure.set('physician_ok_by', 'client-a');
  const now = await open();
  expect(now()).toMatchObject({ known: true, waits: false });
  expect(posts()).toHaveLength(1);
  expect(secure.has('physician_ok_by')).toBe(false);
  await open();
  expect(posts()).toHaveLength(1);
});

it('said without a signal it holds, and goes when the signal is back', async () => {
  const now = await open();
  signal = false;
  await act(async () => { now().haveIt(); });
  await wait();
  expect(now().waits).toBe(false);
  expect(secure.get('physician_ok_by')).toBe('client-a');
  const again = await open();
  expect(again()).toMatchObject({ known: true, waits: false });
  signal = true;
  await wait(5_100);
  expect(kept).toBe(DAY);
  expect(again().waits).toBe(false);
  expect(secure.has('physician_ok_by')).toBe(false);
});

it('a server without the field: nothing is sent, the word stays on the phone', async () => {
  kept = undefined;
  const now = await open();
  expect(now().waits).toBe(true);
  await act(async () => { now().haveIt(); });
  await wait(60_000);
  const later = await open();
  expect(later()).toMatchObject({ known: true, waits: false });
  expect(secure.get('physician_ok_by')).toBe('client-a');
  expect(posts()).toEqual([]);
});
