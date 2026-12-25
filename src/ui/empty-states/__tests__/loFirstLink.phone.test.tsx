/** LO seat on FIRST-LINK-M: the four states as the phone lays them out, what VoiceOver reads and in which order, and what Home says after. */
import React from 'react';
import { Dimensions, Share, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => {
  const R = jest.requireActual('react');
  const { View: V } = jest.requireActual('react-native');
  return { Ionicons: ({ name, size }: { name: string; size: number }) => R.createElement(V, { testID: `icon-${name}`, style: { width: size, height: size } }) };
});
jest.mock('../../../components/roman/RomanAvatar', () => {
  const R = jest.requireActual('react');
  const { View: V } = jest.requireActual('react-native');
  return ({ size }: { size: number }) => R.createElement(V, { style: { width: size, height: size } });
});
jest.mock('../../haptics/haptics.service', () => ({ HapticService: { softImpact: async () => undefined } }));
const mockCopy = jest.fn(async (_t: string) => true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (t: string) => mockCopy(t) }));
const mockStore = new Map<string, string>();
jest.mock('../../../storage/mmkv', () => ({ prefsStorage: { getString: () => undefined, getStringAsync: async (k: string) => mockStore.get(k) ?? null, set: async (k: string, v: string) => { mockStore.set(k, v); }, delete: async () => undefined }, cacheStorage: { getStringAsync: async () => null, set: async () => undefined } }));
let mockCoach: string | undefined = 'c0';
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => (mockCoach ? { id: mockCoach, role: 'coach' } : null) }));
let mockLink: () => Promise<unknown> = async () => ({});
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (u: string) => (u === '/coaches/me/invite-link' ? mockLink() : u.startsWith('/coach/connect/status') ? Promise.resolve({ data: { state: 'details_needed' } }) : Promise.reject(new Error(`no answer ${u}`))) }, coachApi: {} }));

import { EmptyStateNoClients } from '../EmptyStateNoClients';
import { buildChecklist } from '../../../components/coach/setup/CoachSetupChecklist';
import { loadSetupStatus } from '../../../lib/coachSetup/setupStatus';

jest.setTimeout(60000);
type Phone = { width: number; height: number; fontScale: number };
const PHONES: Phone[] = [320, 375, 390].flatMap((width) => [1, 1.3, 2].map((fontScale) => ({ width, height: width === 320 ? 568 : width === 390 ? 844 : 667, fontScale })));
const listeners: Record<string, Array<() => void>> = { focus: [], blur: [] };
const nav = { navigate: jest.fn(), dispatch: jest.fn(), isFocused: () => true, getState: () => ({ type: 'stack' }), addListener: (name: string, run: () => void) => { listeners[name]?.push(run); return () => { listeners[name] = listeners[name]?.filter((l) => l !== run); }; } };
const comeBack = async () => { for (const name of ['blur', 'focus']) await act(async () => { [...listeners[name]].forEach((run) => run()); }); };
const real = Dimensions.get('window');
const page = (p: Phone) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: p.width, height: p.height }, insets: { top: 20, bottom: 0, left: 0, right: 0 } }}>
    <NavigationContext.Provider value={nav as never}><EmptyStateNoClients onInvite={jest.fn()} /></NavigationContext.Provider>
  </SafeAreaProvider>);
async function show(p: Phone) { Dimensions.set({ window: { ...p, scale: 3 } }); const v = await render(page(p)); await act(async () => undefined); return v; }
const lay = (v: RenderResult, p: Phone) => { const t = v.toJSON() as unknown as Part | Part[]; return onPhone(Array.isArray(t) ? t : [t], p); };
const at = (l: Placed[], id: string) => l.find((q) => q.part.props.testID === id)!;
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const linkOf = (code: string, stop = false) => ({ data: { code, url: `https://app.example.test/join/${code}`, share_needs_get_paid: stop } });
let n = 0;
beforeEach(() => { mockCoach = `phone-${(n += 1)}`; mockStore.clear(); mockCopy.mockClear(); nav.dispatch.mockClear(); mockLink = async () => linkOf('TGP-WWWWWWW'); jest.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: real }); });

it.each(PHONES.map((p): [string, Phone] => [`${p.width} by ${p.height} at ${p.fontScale * 100} percent`, p]))('%s: first read, link, no link and stop are whole; the answer moves nothing over the code', async (name, p) => {
  let answer: (v: unknown) => void = () => undefined;
  mockLink = () => new Promise((done) => { answer = done; });
  const v = await show(p);
  const before = lay(v, p);
  await act(async () => { answer(linkOf('TGP-WWWWWWW')); });
  const after = lay(v, p);
  for (const l of [before, after]) for (const q of l) if (q.part.type === 'Text' || q.part.props.testID) expect([said(q.part), q.x >= -0.5, q.x + q.width <= p.width + 0.5]).toEqual([said(q.part), true, true]);
  for (const id of ['share-code-btn', 'copy-code-btn']) {
    expect(at(after, id).height).toBeGreaterThanOrEqual(44);
    expect(Math.round(at(after, id).y)).toBe(Math.round(at(before, id).y));
  }
  const share = at(after, 'share-code-btn'); const copy = at(after, 'copy-code-btn'); const text = at(after, 'invite-code-text');
  expect([share.x, Math.round(share.width)]).toEqual([24, p.width - 48]);
  expect(text.x).toBeGreaterThanOrEqual(copy.x - 0.5); expect(text.x + text.width).toBeLessThanOrEqual(copy.x + copy.width + 0.5);
  expect(text.y + text.height).toBeLessThanOrEqual(copy.y + copy.height + 0.5);
  await v.unmount();
  mockCoach = `${mockCoach}-b`;
  mockLink = () => Promise.reject(new Error('no'));
  const none = await show(p); const l3 = lay(none, p);
  expect(Math.round(at(l3, 'empty-no-clients-settings-btn').y)).toBe(Math.round(share.y));
  await none.unmount();
  console.info(`${name}: share y ${Math.round(share.y)} h ${Math.round(share.height)}, copy y ${Math.round(copy.y)} h ${Math.round(copy.height)} x ${Math.round(copy.x)} w ${Math.round(copy.width)}, page ${Math.round(at(after, 'empty-no-clients').height)}`);
});

/** What a screen reader stops at, in the order of the tree. */
type Host = { type: string; props: Record<string, unknown>; children: Array<Host | string> | null };
function stops(h: Host | Host[] | string | null): string[] {
  if (!h || typeof h === 'string') return [];
  if (Array.isArray(h)) return h.flatMap(stops);
  const p = h.props as { accessible?: boolean; accessibilityRole?: string; accessibilityLabel?: string; accessibilityState?: { disabled?: boolean }; 'aria-disabled'?: boolean };
  if (p.accessible && p.accessibilityRole) return [`${p.accessibilityLabel}, ${p.accessibilityRole}${p.accessibilityState?.disabled || p['aria-disabled'] ? ', dimmed' : ''}`];
  if (h.type === 'Text') return [said(h as Part)];
  return (h.children ?? []).flatMap((c) => stops(c as Host));
}
const read = (v: RenderResult) => stops(v.toJSON() as unknown as Host);
const P = PHONES[4];
it('VoiceOver: the four states, in order', async () => {
  let answer: (v: unknown) => void = () => undefined;
  mockLink = () => new Promise((done) => { answer = done; });
  const v = await show(P);
  const top = ['No clients yet.', 'Share your link and your first client lands here.'];
  expect(read(v)).toEqual([...top, 'Share my invite link, button, dimmed', 'Copy invite code, button, dimmed']);
  await act(async () => { answer(linkOf('TGP-MINE234')); });
  expect(read(v)).toEqual([...top, 'Share my invite link, button', 'Copy invite code TGP-MINE234, button']);
  mockLink = async () => linkOf('TGP-MINE234', true);
  await comeBack();
  expect(read(v)).toEqual(['No clients yet.', 'Finish Get paid setup to share your link.', 'Get paid, button']);
  await v.unmount();
  mockCoach = `${mockCoach}-b`; mockLink = () => Promise.reject(new Error('no'));
  expect(read(await show(P))).toEqual([...top, 'Open invite codes, button']);
});

const homeLine = async () => { const s = await loadSetupStatus(mockCoach as string); return s.sharedLink ? 'shared' : 'open'; };
it('Home: open, then shared after a share or a copy; still open after a closed sheet; the step does not tick', async () => {
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.dismissedAction } as never);
  const v = await show(P);
  await fireEvent.press(v.getByTestId('share-code-btn')); await act(async () => undefined);
  expect(await homeLine()).toBe('open');
  share.mockResolvedValue({ action: Share.sharedAction });
  await fireEvent.press(v.getByTestId('share-code-btn')); await act(async () => undefined);
  expect(await homeLine()).toBe('shared');
  mockStore.clear();
  await fireEvent.press(v.getByTestId('copy-code-btn')); await act(async () => undefined);
  expect(await homeLine()).toBe('shared');
  const row = buildChecklist({ connectActive: true, hasPackage: true, hasClient: false, paid: false, sharedLink: true } as never).find((i) => i.key === 'invite')!;
  expect([row.detail, row.done]).toEqual(['You shared your link. This ticks when your first client joins.', false]);
});

it('every way from one state to the next', async () => {
  const states = (v: RenderResult) => ['share-code-btn', 'copy-code-btn', 'empty-no-clients-settings-btn', 'share-get-paid'].filter((id) => v.queryByTestId(id));
  const BOTH = ['share-code-btn', 'copy-code-btn'];
  const ok = async () => linkOf('TGP-MINE234'); const stop = async () => linkOf('TGP-MINE234', true); const none = () => Promise.reject(new Error('no'));
  const walk: Array<[() => Promise<unknown>, string[]]> = [
    [none, ['empty-no-clients-settings-btn']], [none, ['empty-no-clients-settings-btn']], [ok, BOTH], [none, BOTH], [stop, ['share-get-paid']], [none, ['share-get-paid']], [ok, BOTH], [stop, ['share-get-paid']],
  ];
  mockLink = walk[0][0];
  const v = await show(P);
  expect(states(v)).toEqual(walk[0][1]);
  for (const [say, want] of walk.slice(1)) { mockLink = say; await comeBack(); expect(states(v)).toEqual(want); }
  await v.unmount();
  mockLink = none; // no signal, the coach was stopped before: the block, not Open invite codes
  const w = await show(P);
  expect(states(w)).toEqual(['share-get-paid']);
  mockLink = ok; await comeBack(); expect(states(w)).toEqual(BOTH);
  // a share sheet that did not open, then the stop, then the link
  jest.spyOn(Share, 'share').mockRejectedValue(new Error('x'));
  await fireEvent.press(w.getByTestId('share-code-btn')); await act(async () => undefined);
  expect(w.getByTestId('share-code-problem')).toBeTruthy();
  mockLink = stop; await comeBack(); expect(w.queryByTestId('share-code-problem')).toBeNull();
});

/** The tap alone: the sheet stays open, so nothing waits for its end. */
const openSheet = (v: RenderResult) => act(async () => { (v.getByTestId('share-code-btn').props.onClick as (e: object) => void)({ stopPropagation() {}, preventDefault() {}, persist() {}, nativeEvent: {} }); });

it('the coach signs out while the share sheet is open: the mark is of the coach who shared', async () => {
  let close: (v: unknown) => void = () => undefined;
  jest.spyOn(Share, 'share').mockImplementation(() => new Promise((done) => { close = done as never; }));
  const v = await show(P); const who = mockCoach;
  await openSheet(v);
  mockCoach = undefined; await v.rerender(page(P)); await act(async () => undefined);
  expect(v.queryByText(/TGP-/)).toBeNull();
  await act(async () => { close({ action: Share.sharedAction }); });
  expect([...mockStore.keys()]).toEqual([`coach.setup.invite_shared:${who}`]);
});

it('while they wait the two are half drawn, and no longer once the link is there', async () => {
  let answer: (v: unknown) => void = () => undefined;
  mockLink = () => new Promise((done) => { answer = done; });
  const v = await show(P);
  const see = () => ['share-code-btn', 'copy-code-btn'].map((id) => (StyleSheet.flatten(v.getByTestId(id).props.style as object) as { opacity?: number }).opacity ?? 1);
  expect(see()).toEqual([0.5, 0.5]);
  await act(async () => { answer(linkOf('TGP-MINE234')); });
  await waitFor(() => expect(see()).toEqual([1, 1]), { timeout: 2000 }); // the button of the phone fades in a quarter of a second
});

it('no word on Get paid in the answer (the server could not work it out): the link is there', async () => {
  mockLink = async () => ({ data: { code: 'TGP-MINE234', url: 'https://app.example.test/join/TGP-MINE234' } });
  const v = await show(P);
  expect(read(v)).toContain('Copy invite code TGP-MINE234, button');
});
it.each([['no code', { url: 'https://app.example.test/join/' }], ['no url', { code: 'TGP-MINE234' }], ['nothing', {}]])('an answer with %s is no link: Open invite codes, and no half message', async (_n, data) => {
  mockLink = async () => ({ data });
  const v = await show(P);
  expect(read(v)).toContain('Open invite codes, button');
  expect(v.queryByTestId('share-code-btn')).toBeNull();
});
it('the first client joins and the page goes while the sheet is open: nothing breaks, the share is kept', async () => {
  let close: (v: unknown) => void = () => undefined;
  jest.spyOn(Share, 'share').mockImplementation(() => new Promise((done) => { close = done as never; }));
  const v = await show(P);
  await openSheet(v);
  await v.unmount();
  await act(async () => { close({ action: Share.sharedAction }); });
  expect([...mockStore.values()]).toEqual(['true']);
});
