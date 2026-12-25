jest.mock('../EmptyStateNoClients', () => jest.requireActual('../LsM13nobody'));
/** LS seat, attack on FIRST-LINK-M: the real user hook, user cache and storage; only the network, the sheet and the clipboard are faked. */
import React from 'react';
import { Platform, Share } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../haptics/haptics.service', () => ({ HapticService: { softImpact: async () => undefined } }));
const mockCapture = jest.fn();
jest.mock('../../../services/sentry', () => ({ captureError: (...a: unknown[]) => mockCapture(...a), setSentryUser: jest.fn() }));
const mockCopy = jest.fn();
jest.mock('expo-clipboard', () => ({ setStringAsync: (text: string) => mockCopy(text) }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url) }, coachApi: { listInviteCodes: () => mockGet('/coach/invite-codes') } }));

import { EmptyStateNoClients } from '../EmptyStateNoClients';
import { authEvents } from '../../../utils/authEvents';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { prefsStorage } from '../../../storage/mmkv';
import { inviteSharedKey } from '../../../lib/coachSetup/setupStatus';

const LINK = '/coaches/me/invite-link';
type Call = { url: string; done: (v: unknown) => Promise<void>; fail: (e: unknown) => Promise<void> };
let calls: Call[]; let share: jest.SpyInstance; let n = 0; let A = ''; let B = '';
const flush = () => act(async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); });
const ans = (code: string, over: object = { share_needs_get_paid: false }) => ({ data: { code, url: `https://app.example.test/join/${code}`, ...over } });
const msg = (code: string) => ({ message: `Join me on TGP Fitness. Use code ${code} or tap: https://app.example.test/join/${code}` });
const signIn = async (id: string) => { await act(async () => { await setUserCache({ id, email: `${id}@example.org`, role: 'coach' }); authEvents.emit('login'); }); await flush(); };
const signOut = async () => { await act(async () => { await clearUserCache(); authEvents.emit('logout'); }); await flush(); };
const on: Record<string, Array<() => void>> = { focus: [], blur: [] };
const fire = (name: string) => act(async () => { [...on[name]].forEach((r) => r()); });
const comeBack = async () => { await fire('blur'); await fire('focus'); await flush(); };
const nav = { navigate: jest.fn(), dispatch: jest.fn(), isFocused: () => true, addListener: (e: string, r: () => void) => { on[e]?.push(r); return () => { on[e] = on[e].filter((x) => x !== r); }; } };
const page = (pulls = 0) => <NavigationContext.Provider value={nav as never}><EmptyStateNoClients onInvite={jest.fn()} pulls={pulls} /></NavigationContext.Provider>;
const open = async () => { const v = await render(page()); await flush(); return v; };
const press = async (v: RenderResult, id: string) => { const el = v.queryByTestId(id); if (el) await fireEvent.press(el); await flush(); };
/** The press alone: fireEvent waits for the handler, and the handler for the sheet. */
const openSheet = async (v: RenderResult) => { await Promise.race([fireEvent.press(v.getByTestId('share-code-btn')), new Promise((r) => { setTimeout(r, 30); })]); await flush(); expect(share).toHaveBeenCalledTimes(1); };
const both = async (v: RenderResult) => { await press(v, 'share-code-btn'); await press(v, 'copy-code-btn'); };
const left = () => [share.mock.calls.length, mockCopy.mock.calls.length];
const codes = (v: RenderResult) => (JSON.stringify(v.toJSON()).match(/TGP-[A-Z0-9]+/g) ?? []);
const mark = async (id: string) => (await prefsStorage.getStringAsync(inviteSharedKey(id))) ?? null;
const readRuns = (v: RenderResult) => { expect(v.getByTestId('share-code-btn').props.accessibilityState?.disabled ?? v.getByTestId('share-code-btn').props['aria-disabled']).toBe(true); expect(codes(v)).toEqual([]); };

beforeEach(async () => {
  jest.clearAllMocks(); calls = []; n += 1; A = `coach-a-${n}`; B = `coach-b-${n}`; on.focus = []; on.blur = [];
  mockGet.mockImplementation((url: string) => new Promise((done, fail) => { calls.push({ url, done: async (v) => { await act(async () => { done(v); }); await flush(); }, fail: async (e) => { await act(async () => { fail(e); }); await flush(); } }); }));
  mockCopy.mockResolvedValue(true);
  share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
  await signIn(A);
});
afterEach(async () => { jest.restoreAllMocks(); await clearUserCache(); });

it('01 one opening is one read, no list, no Get paid question, also when the person is known late', async () => {
  const v = await open();
  await calls[0].done(ans('TGP-AAAA222'));
  expect(calls.map((c) => c.url)).toEqual([LINK]);
  await fire('focus'); await flush();
  expect(calls).toHaveLength(1);
  await v.rerender(page(1)); await flush();
  expect(calls.map((c) => c.url)).toEqual([LINK, LINK]);
});

it('02 signed out while the read runs, then another coach: the late answer is nobody\'s', async () => {
  const v = await open();
  await signOut();
  await calls[0].done(ans('TGP-AAAA222'));
  readRuns(v); await both(v); expect(left()).toEqual([0, 0]);
  expect(calls).toHaveLength(1);
  await signIn(B);
  readRuns(v); await both(v); expect(left()).toEqual([0, 0]);
  expect(calls).toHaveLength(2);
  await calls[1].done(ans('TGP-BBBB222'));
  await both(v);
  expect(share.mock.calls).toEqual([[msg('TGP-BBBB222')]]);
  expect(mockCopy.mock.calls).toEqual([['TGP-BBBB222']]);
  expect([await mark(A), await mark(B)]).toEqual([null, 'true']);
});

it('03 signed out with the link on the page: the code goes at once; the late answer of a second read too', async () => {
  const v = await open();
  await calls[0].done(ans('TGP-AAAA222'));
  expect(codes(v)).toContain('TGP-AAAA222');
  await comeBack();
  await signOut();
  readRuns(v);
  await calls[1].done(ans('TGP-AAAA333'));
  readRuns(v); await both(v);
  expect(left()).toEqual([0, 0]);
});

it('04 another coach signs in without a sign-out between: never the first one\'s link', async () => {
  const v = await open();
  await calls[0].done(ans('TGP-AAAA222'));
  await comeBack(); // a read of the first coach runs
  await signIn(B);
  await calls[1].done(ans('TGP-AAAA333'));
  await both(v);
  expect(codes(v)).toEqual([]);
  expect(left()).toEqual([0, 0]);
  await calls[2].done(ans('TGP-BBBB222'));
  await press(v, 'copy-code-btn');
  expect(mockCopy.mock.calls).toEqual([['TGP-BBBB222']]);
  expect([await mark(A), await mark(B)]).toEqual([null, 'true']);
});

it('05 the sheet of the first coach closes after the second one signed in: the mark is the first one\'s', async () => {
  let close: (v: unknown) => void = () => undefined;
  share.mockReturnValueOnce(new Promise((r) => { close = r; }));
  const v = await open();
  await calls[0].done(ans('TGP-AAAA222'));
  await openSheet(v);
  await signOut(); await signIn(B);
  await act(async () => close({ action: Share.sharedAction })); await flush();
  expect([await mark(A), await mark(B)]).toEqual(['true', null]);
});

it('06 an older answer never overtakes a newer one, neither its link nor its word', async () => {
  const v = await open();
  await comeBack();
  await calls[1].done(ans('TGP-NEWW222'));
  await calls[0].done(ans('TGP-OLDD222', { share_needs_get_paid: true }));
  expect(new Set(codes(v))).toEqual(new Set(['TGP-NEWW222']));
  await comeBack(); await comeBack();
  await calls[3].done(ans('TGP-NEWW222', { share_needs_get_paid: true }));
  await calls[2].done(ans('TGP-OLDD222'));
  expect(codes(v)).toEqual([]);
  expect(v.queryByTestId('share-code-btn')).toBeNull();
  expect(v.getByText('Finish Get paid setup to share your link.')).toBeTruthy();
});

it.each<[string, unknown, boolean]>([['true', { share_needs_get_paid: true }, true], ['false', { share_needs_get_paid: false }, false], ['missing', {}, false], ['null', { share_needs_get_paid: null }, false]])('07 the stop %s', async (_n, field, stops) => {
  const v = await open();
  readRuns(v);
  await calls[0].done(ans('TGP-AAAA222', field as object));
  expect(v.queryByTestId('share-code-btn') === null).toBe(stops);
  expect(v.queryByTestId('copy-code-btn') === null).toBe(stops);
  expect(v.queryByTestId('empty-no-clients-settings-btn')).toBeNull();
  expect(codes(v).length === 0).toBe(stops);
});

it('08 a coach who was stopped: the next opening has no button that shares, also while its read runs and when that fails', async () => {
  const first = await open();
  await calls[0].done(ans('TGP-AAAA222', { share_needs_get_paid: true }));
  await first.unmount();
  const v = await open();
  const shut = () => { expect(v.queryByTestId('share-code-btn')).toBeNull(); expect(v.queryByTestId('empty-no-clients-settings-btn')).toBeNull(); expect(codes(v)).toEqual([]); };
  shut();
  await calls.filter((c) => c.url === LINK)[1].fail(new Error('Network Error'));
  shut();
});

it.each<[string, string, string | null]>([['went through', 'sharedAction', 'true'], ['was closed', 'dismissedAction', null]])('09 the stop comes while the sheet is open, and the share %s', async (_n, action, noted) => {
  let close: (v: unknown) => void = () => undefined;
  share.mockReturnValueOnce(new Promise((r) => { close = r; }));
  const v = await open();
  await calls[0].done(ans('TGP-AAAA222'));
  await openSheet(v);
  await comeBack();
  await calls[1].done(ans('TGP-AAAA222', { share_needs_get_paid: true }));
  expect(v.queryByTestId('share-code-btn')).toBeNull();
  await act(async () => close({ action })); await flush();
  expect(await mark(A)).toBe(noted);
  expect(v.queryByTestId('share-code-btn')).toBeNull();
});

const refusal = (status: number) => Object.assign(new Error(`status ${status}`), { isAxiosError: true, response: { status, data: { message: 'x' } } });
it.each<[string, (c: Call) => Promise<void>]>([
  ...[401, 403, 404, 500].map((s): [string, (c: Call) => Promise<void>] => [String(s), (c) => c.fail(refusal(s))]),
  ['no url', (c) => c.done({ data: { code: 'TGP-AAAA222', share_needs_get_paid: false } })],
  ['an empty url', (c) => c.done({ data: { code: 'TGP-AAAA222', url: '' } })],
  ['no code', (c) => c.done({ data: { url: 'https://app.example.test/join/TGP-AAAA222' } })],
  ['nothing at all', (c) => c.done({ data: null })],
])('10 the server answers %s: the way to Codes, no code, nothing leaves, no mark', async (_n, answer) => {
  const v = await open();
  await answer(calls[0]);
  expect(v.getByTestId('empty-no-clients-settings-btn')).toBeTruthy();
  expect(codes(v)).toEqual([]);
  await both(v);
  expect(left()).toEqual([0, 0]);
  expect(await mark(A)).toBeNull();
  expect(calls.map((c) => c.url)).toEqual([LINK]);
});

it('11 nobody known on the phone: the link can be shared, and no mark is written for nobody', async () => {
  await signOut();
  const set = jest.spyOn(prefsStorage, 'set');
  const v = await open();
  await calls[0].done(ans('TGP-AAAA222'));
  await both(v);
  expect(set.mock.calls.filter(([k]) => String(k).startsWith('coach.setup.invite_shared'))).toEqual([]);
});

it('12 no code and no link in a log line or a report, also when the sheet and the clipboard fail', async () => {
  const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => jest.spyOn(console, k).mockImplementation(() => undefined));
  share.mockRejectedValue(new Error('no sheet for TGP-AAAA222')); mockCopy.mockRejectedValue(new Error('no clipboard for TGP-AAAA222'));
  const v = await open();
  await calls[0].done(ans('TGP-AAAA222'));
  await both(v);
  expect(left()).toEqual([1, 1]);
  expect(JSON.stringify(logs.flatMap((l) => l.mock.calls.map((c) => c.map(String))))).not.toMatch(/TGP-|\/join\//);
  expect(mockCapture).not.toHaveBeenCalled();
  expect(await mark(A)).toBeNull();
  expect(v.getByTestId('share-code-problem')).toBeTruthy();
});

it('13 the problem line goes when the next sheet opens', async () => {
  share.mockRejectedValueOnce(new Error('no sheet'));
  const v = await open();
  await calls[0].done(ans('TGP-AAAA222'));
  await press(v, 'share-code-btn');
  expect(v.getByTestId('share-code-problem')).toBeTruthy();
  await press(v, 'share-code-btn');
  expect(v.queryByTestId('share-code-problem')).toBeNull();
});

it('14 the page goes while the sheet is open (the first client joined): the share is still noted, nothing breaks', async () => {
  let close: (v: unknown) => void = () => undefined;
  share.mockReturnValueOnce(new Promise((r) => { close = r; }));
  const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const v = await open();
  await calls[0].done(ans('TGP-AAAA222'));
  await openSheet(v);
  await v.unmount();
  await act(async () => close({ action: Share.sharedAction })); await flush();
  expect(await mark(A)).toBe('true');
  expect(error).not.toHaveBeenCalled();
});

it('15 on Android the phone answers "shared" as soon as the sheet opens, also when it is closed without a share', async () => {
  share.mockRestore();
  const was = Platform.OS; Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  const native = jest.requireActual('react-native/Libraries/Share/NativeShareModule').default;
  console.info('LS-NATIVE-SHARE', native === null ? 'absent here' : typeof native?.share); // ShareModule.kt answers sharedAction straight after startActivity
  Object.defineProperty(Platform, 'OS', { configurable: true, value: was });
  share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
  const v = await open();
  await calls[0].done(ans('TGP-AAAA222'));
  await press(v, 'share-code-btn');
  expect(await mark(A)).toBe('true');
});
