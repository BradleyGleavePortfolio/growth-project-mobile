jest.mock('../EmptyStateNoClients', () => jest.requireActual('../LsM14firstcoach'));
/**
 * FIRST-LINK-M: "Share my link" on the page of a coach without clients hands on the coach's own link
 * (GET /coaches/me/invite-link), never a row of the list of codes: the newest row can be the invite of one person.
 * The stop before Get paid on this page is held in src/__tests__/inviteStripeStop.table.test.tsx.
 */
import React from 'react';
import { Share } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../haptics/haptics.service', () => ({ HapticService: { softImpact: async () => undefined } }));
const mockCopy = jest.fn();
jest.mock('expo-clipboard', () => ({ setStringAsync: (text: string) => mockCopy(text) }));
const mockSet = jest.fn(async (_key: string, _value: string) => undefined);
jest.mock('../../../storage/mmkv', () => ({
  prefsStorage: { getStringAsync: async () => null, set: (key: string, value: string) => mockSet(key, value) },
}));
let mockCoach = 'coach-0';
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: mockCoach, role: 'coach' }) }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (url: string) => mockGet(url) },
  coachApi: { listInviteCodes: () => mockGet('/coach/invite-codes') },
}));

import { EmptyStateNoClients } from '../EmptyStateNoClients';

const LINK = '/coaches/me/invite-link';
const linkOf = (code: string) => ({ data: { code, url: `https://app.example.test/join/${code}`, share_needs_get_paid: false } });
const message = (code: string) => ({ message: `Join me on TGP Fitness. Use code ${code} or tap: https://app.example.test/join/${code}` });
const refused = (status: number) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: { message: 'Coach access required' } } });
const noSignal = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
/** A row as GET /coach/invite-codes answers it, newest first (growth-project-backend invite-codes.service.ts, listForCoach). */
const row = (over: object) => ({ id: 'i1', code: 'TGP-AMYY234', intended_email: null, expires_at: null, max_uses: null, used_count: 0, revoked: false, created_at: '2026-12-20T10:00:00Z', ...over });

let list: object[]; let link: () => Promise<unknown>; let share: jest.SpyInstance; let person = 0;
const listeners: Record<string, Array<() => void>> = { focus: [], blur: [] };
const nav = { navigate: jest.fn(), dispatch: jest.fn(), isFocused: () => true, addListener: (name: string, run: () => void) => { listeners[name]?.push(run); return () => { listeners[name] = listeners[name]?.filter((l) => l !== run); }; } };
const page = () => <NavigationContext.Provider value={nav as never}><EmptyStateNoClients onInvite={jest.fn()} /></NavigationContext.Provider>;
async function open() { const view = await render(page()); await act(async () => undefined); return view; }
/** The coach went to another page and came back. */
async function comeBack() { for (const name of ['blur', 'focus']) await act(async () => { [...listeners[name]].forEach((run) => run()); }); }
const tap = async (view: RenderResult, id: string) => { await fireEvent.press(view.getByTestId(id)); await act(async () => undefined); };
const marks = () => mockSet.mock.calls.filter(([key]) => key.startsWith('coach.setup.invite_shared'));
const TO_CODES = 'empty-no-clients-settings-btn';

beforeEach(() => {
  jest.clearAllMocks();
  mockCoach = `coach-${(person += 1)}`; // the app keeps the last word on each coach
  list = [];
  link = async () => linkOf('TGP-MINE234');
  mockGet.mockImplementation((url: string) => (url === LINK ? link() : Promise.resolve({ data: list })));
  mockCopy.mockResolvedValue(true);
  share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
});
afterEach(() => share.mockRestore());

it.each<[string, object[]]>([
  ['is the invite of one address', [row({ intended_email: 'amy@example.org', max_uses: 1, expires_at: '2027-01-08T10:00:00Z' }), row({ id: 'i2', code: 'TGP-FRNT234' })]],
  ['is turned off', [row({ revoked: true })]],
  ['is used up', [row({ max_uses: 1, used_count: 1 })]],
  ['has run out', [row({ expires_at: '2026-12-21T10:00:00Z' })]],
  ['is not there, no code was ever made', []],
])('the newest code %s: Share and Copy hand on the coach\'s own link and code, and the list is not asked for', async (_name, rows) => {
  list = rows;
  const view = await open();
  await tap(view, 'share-code-btn');
  expect(share.mock.calls).toEqual([[message('TGP-MINE234')]]);
  expect(view.getByTestId('copy-code-btn').props.accessibilityLabel).toBe('Copy invite code TGP-MINE234');
  await tap(view, 'copy-code-btn');
  expect(mockCopy.mock.calls).toEqual([['TGP-MINE234']]);
  expect(view.queryByTestId(TO_CODES)).toBeNull();
  expect(mockGet.mock.calls).toEqual([[LINK]]);
});

it('while the first read runs both buttons stand and wait, without a code; the answer moves nothing', async () => {
  let answer: (v: unknown) => void = () => undefined;
  link = () => new Promise((done) => { answer = done; });
  const view = await open();
  for (const id of ['share-code-btn', 'copy-code-btn']) await tap(view, id);
  expect(view.getByText('Copy code')).toBeTruthy();
  expect([share.mock.calls, mockCopy.mock.calls]).toEqual([[], []]);
  expect(view.queryByTestId(TO_CODES)).toBeNull();
  await act(async () => { answer(linkOf('TGP-MINE234')); });
  expect(view.getByText('Copy code TGP-MINE234')).toBeTruthy();
});

describe('the setup list hears of it, in the words of the invite card', () => {
  const mark = () => [[`coach.setup.invite_shared:${mockCoach}`, 'true']];
  it.each<[string, string, () => void, boolean]>([
    ['a share that went through', 'share-code-btn', () => undefined, true],
    ['a copied code', 'copy-code-btn', () => undefined, true],
    ['a share sheet that was closed', 'share-code-btn', () => share.mockResolvedValue({ action: Share.dismissedAction }), false],
    ['a share sheet that did not open', 'share-code-btn', () => share.mockRejectedValue(new Error('no sheet')), false],
    ['a copy that failed', 'copy-code-btn', () => mockCopy.mockRejectedValue(new Error('no clipboard')), false],
  ])('%s', async (_name, id, before, heard) => {
    before();
    await tap(await open(), id);
    expect(marks()).toEqual(heard ? mark() : []);
  });
});

it('a team coach, whom the server refuses the link (403): "Open invite codes" and no code', async () => {
  link = () => Promise.reject(refused(403));
  list = [row({})];
  const view = await open();
  expect(view.getByTestId(TO_CODES)).toBeTruthy();
  expect(view.queryByTestId('share-code-btn')).toBeNull();
  expect(view.queryByText(/TGP-/)).toBeNull();
});

it('the read fails, the coach comes back to the page and the read is good: Share my link takes its place', async () => {
  link = () => Promise.reject(noSignal());
  const view = await open();
  expect(view.getByTestId(TO_CODES)).toBeTruthy();
  link = async () => linkOf('TGP-MINE234');
  await comeBack();
  expect(view.queryByTestId(TO_CODES)).toBeNull();
  await tap(view, 'share-code-btn');
  expect(share).toHaveBeenCalledWith(message('TGP-MINE234'));
});

it('the link was replaced on the Codes page: the new one is shared after the way back', async () => {
  const view = await open();
  link = async () => linkOf('TGP-NEWW234');
  await comeBack();
  expect(view.getByText('Copy code TGP-NEWW234')).toBeTruthy();
  await tap(view, 'share-code-btn');
  expect(share).toHaveBeenCalledWith(message('TGP-NEWW234'));
});

it('another coach signs in while the read runs: only that coach\'s link, and the mark is that coach\'s', async () => {
  let late: (v: unknown) => void = () => undefined;
  link = () => new Promise((done) => { late = done; });
  const view = await open();
  mockCoach = 'coach-next';
  link = async () => linkOf('TGP-NEXT234');
  await view.rerender(page());
  await act(async () => { late(linkOf('TGP-MINE234')); });
  await tap(view, 'share-code-btn');
  expect(share.mock.calls).toEqual([[message('TGP-NEXT234')]]);
  expect(marks()).toEqual([['coach.setup.invite_shared:coach-next', 'true']]);
});

it('no signal at all: "Open invite codes" and no code anywhere', async () => {
  mockGet.mockImplementation(() => Promise.reject(noSignal()));
  const view = await open();
  expect(view.getByTestId(TO_CODES)).toBeTruthy();
  expect(view.queryByText(/TGP-|Copy code/)).toBeNull();
});
