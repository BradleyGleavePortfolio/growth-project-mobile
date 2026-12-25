/** Tries of the builder, never committed. */
import React from 'react';
import { Dimensions, Share } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/roman/RomanAvatar', () => { const R = jest.requireActual('react'); const { View } = jest.requireActual('react-native'); return ({ size }: { size: number }) => R.createElement(View, { style: { width: size, height: size } }); });
jest.mock('../../haptics/haptics.service', () => ({ HapticService: { softImpact: async () => undefined } }));
const mockCopy = jest.fn(async (_t: string) => true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (text: string) => mockCopy(text) }));
const mockSet = jest.fn(async (_k: string, _v: string) => undefined);
jest.mock('../../../storage/mmkv', () => ({ prefsStorage: { getStringAsync: async () => null, set: (k: string, v: string) => mockSet(k, v) } }));
let mockCoach: string | null = 'coach-0';
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => (mockCoach ? { id: mockCoach, role: 'coach' } : null) }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url) }, coachApi: {} }));
import { EmptyStateNoClients } from '../EmptyStateNoClients';
jest.setTimeout(300000);
const linkOf = (code: string) => ({ data: { code, url: `https://app.trygrowthproject.com/join/${code}`, share_needs_get_paid: false } });
let person = 0; let errors: jest.SpyInstance;
beforeEach(() => { jest.clearAllMocks(); mockCoach = `try-${(person += 1)}`; errors = jest.spyOn(console, 'error').mockImplementation(() => undefined); mockGet.mockImplementation(async () => linkOf('TGP-MINE234')); });
afterEach(() => { jest.restoreAllMocks(); });
const settle = () => act(async () => undefined);

it('two quick taps on Share while the first sheet is open: what is sent and marked', async () => {
  const done: Array<(v: unknown) => void> = [];
  const share = jest.spyOn(Share, 'share').mockImplementation(() => new Promise((r) => { done.push(r as never); }) as never);
  const v = await render(<EmptyStateNoClients onInvite={jest.fn()} />); await settle();
  await act(async () => { fireEvent.press(v.getByTestId('share-code-btn')); fireEvent.press(v.getByTestId('share-code-btn')); });
  console.log('TRY two taps: calls', share.mock.calls.length, new Set(share.mock.calls.map((c) => JSON.stringify(c))).size);
  await act(async () => { done.forEach((d, i) => d({ action: i ? 'dismissedAction' : 'sharedAction' })); });
  expect(new Set(mockSet.mock.calls.map(([k]) => k)).size).toBe(1);
});

it('the first client joins while the read runs or the sheet is open: the page goes, nothing is said and nothing breaks', async () => {
  let late: (v: unknown) => void = () => undefined;
  mockGet.mockImplementation(() => new Promise((r) => { late = r; }));
  const a = await render(<EmptyStateNoClients onInvite={jest.fn()} />); await settle(); await a.unmount();
  await act(async () => { late(linkOf('TGP-MINE234')); });
  mockGet.mockImplementation(async () => linkOf('TGP-MINE234'));
  let close: (v: unknown) => void = () => undefined;
  jest.spyOn(Share, 'share').mockImplementation(() => new Promise((r) => { close = r as never; }) as never);
  const b = await render(<EmptyStateNoClients onInvite={jest.fn()} />); await settle();
  await fireEvent.press(b.getByTestId('share-code-btn')); await b.unmount();
  await act(async () => { close({ action: 'sharedAction' }); });
  expect(mockSet).toHaveBeenCalledTimes(1);
  expect(errors).not.toHaveBeenCalled();
});

it('signed out while the link stands: no code of the coach before', async () => {
  const v = await render(<EmptyStateNoClients onInvite={jest.fn()} />); await settle();
  expect(v.getByText('Copy code TGP-MINE234')).toBeTruthy();
  mockCoach = null; await v.rerender(<EmptyStateNoClients onInvite={jest.fn()} />); await settle();
  expect(v.queryByText(/TGP-/)).toBeNull();
});

it('pulled down after a failed read: the link takes its place', async () => {
  mockGet.mockRejectedValueOnce(new Error('x'));
  const v = await render(<EmptyStateNoClients onInvite={jest.fn()} pulls={0} />); await settle();
  expect(v.getByTestId('empty-no-clients-settings-btn')).toBeTruthy();
  await v.rerender(<EmptyStateNoClients onInvite={jest.fn()} pulls={1} />); await settle();
  expect(v.getByTestId('share-code-btn')).toBeTruthy();
});

it('spoken: both buttons by role and name, off while they wait', async () => {
  let late: (v: unknown) => void = () => undefined;
  mockGet.mockImplementation(() => new Promise((r) => { late = r; }));
  const v = await render(<EmptyStateNoClients onInvite={jest.fn()} />); await settle();
  const off = (id: string) => { const p = v.getByTestId(id).props; return [p.accessibilityRole, p.accessibilityLabel, p.accessibilityState, p['aria-disabled']]; };
  console.log('TRY waits', JSON.stringify([off('share-code-btn'), off('copy-code-btn')]));
  await act(async () => { late(linkOf('TGP-MINE234')); });
  console.log('TRY open', JSON.stringify([off('share-code-btn'), off('copy-code-btn')]));
  expect(v.getByRole('button', { name: 'Share my invite link' })).toBeTruthy();
  expect(v.getByRole('button', { name: 'Copy invite code TGP-MINE234' })).toBeTruthy();
});

const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const PHONES = [[375, 667, 2], [375, 667, 1], [390, 844, 1], [320, 568, 1.3], [320, 568, 2]] as const;
it.each(PHONES)('on the glass %s by %s, text %s: nothing jumps when the answer comes, and all of it is whole', async (width, height, fontScale) => {
  for (const code of ['TGP-MINE234', 'TGP-WWWWWWW', 'GP-BRADLEY', 'W'.repeat(32)]) {
    mockCoach = `glass-${(person += 1)}`;
    let late: (v: unknown) => void = () => undefined;
    mockGet.mockImplementation(() => new Promise((r) => { late = r; }));
    Dimensions.set({ window: { width, height, scale: 3, fontScale } });
    const v = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: 20, bottom: 0, left: 0, right: 0 } }}><EmptyStateNoClients onInvite={jest.fn()} /></SafeAreaProvider>); await settle();
    const lay = () => { const t = v.toJSON() as unknown as Part | Part[]; return onPhone(Array.isArray(t) ? t : [t], { width, height, fontScale }); };
    const at = (places: Placed[], id: string) => { const q = places.find((x) => x.part.props.testID === id)!; return [q.x, q.y, q.width, q.height].map(Math.round); };
    const w = lay(); await act(async () => { late(linkOf(code)); }); const o = lay();
    console.log('TRY glass', width, height, fontScale, code, 'share', at(w, 'share-code-btn'), at(o, 'share-code-btn'), 'copy', at(w, 'copy-code-btn'), at(o, 'copy-code-btn'), 'text', at(o, 'invite-code-text'), said(o.find((x) => x.part.props.testID === 'invite-code-text')!.part));
    expect(at(o, 'share-code-btn')).toEqual(at(w, 'share-code-btn'));
    const [x, , tw] = at(o, 'invite-code-text');
    expect(x).toBeGreaterThanOrEqual(0); expect(x + tw).toBeLessThanOrEqual(width);
    await v.unmount();
  }
});
