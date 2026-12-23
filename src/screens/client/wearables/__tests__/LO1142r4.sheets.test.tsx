/** LO round 4: both sheets of this head beside those of 73b05f3a, in the phone's own layout engine. */
import React from 'react';
import { Dimensions, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockStart = jest.fn();
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useStartOauth: () => ({ mutateAsync: (p: unknown) => mockStart(p), isPending: false }),
  useInvalidateWearableConnections: () => jest.fn(),
}));
const mockAsk = jest.fn();
const mockOpens = jest.fn(async () => false);
jest.mock('../../../../services/health/onDeviceConnect', () => ({
  connectOnDeviceProvider: (...a: unknown[]) => mockAsk(...a),
  openHealthConnectPermissions: () => mockOpens(),
  openHealthConnectStore: () => mockOpens(),
}));
jest.mock('../../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../../lib/consultation/report', () => ({ reportUnexpected: jest.fn() }));
jest.mock('../../../../utils/correlation', () => ({ ...jest.requireActual('../../../../utils/correlation'), newRequestId: () => '3f2b8c1e-7a4d-4c55-9b1e-2f6a7c8d9e01' }));
jest.mock('../../../../config/healthConnect', () => ({ ...jest.requireActual('../../../../config/healthConnect'), isHealthConnectProviderDisabled: () => false }));
const mockImport = jest.fn();
jest.mock('../../../../services/health/onDeviceSync', () => ({
  ...jest.requireActual('../../../../services/health/onDeviceSync'),
  beginOnDeviceConnect: async () => ({ userId: 'u', assertCurrent: async () => undefined, throwIfStopped: () => undefined, cancel: () => undefined }),
  connectOnDevice: (...a: unknown[]) => mockImport(...a),
}));
const mockWindow = jest.fn();
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: (...a: unknown[]) => mockWindow(...a) }));

import ConnectProviderSheet from '../ConnectProviderSheet';
import ConnectProviderSheetOld from '../ConnectProviderSheetOld';
import DisconnectConfirmDialog from '../DisconnectConfirmDialog';
import DisconnectConfirmDialogOld from '../DisconnectConfirmDialogOld';
import { disconnectFailureMessage } from '../disconnectCopy';
import { configFor, type WearableProvider } from '../../../../api/wearablesConnectionsApi';
import { OnDeviceSessionChangedError } from '../../../../services/health/sessionFence';
import type { Part } from '../../../../testSupport/phoneScreen';
import { ends, flat, look, modalOf, painted, said, setWindow, stops, type Seen, type Size } from './lo1142r4Tools';

jest.setTimeout(900000);
const http = (status: number, data: object = {}) => Object.assign(new Error('x'), { isAxiosError: true, response: { status, data, headers: {} } });
const off = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
type State = [string, WearableProvider, (() => void) | null, number]; // the last: how often the green button is pressed
const cloud = (p: WearableProvider): State[] => [
  ['opens', p, null, 0],
  ['no signal', p, () => mockStart.mockRejectedValue(off()), 1],
  ['401', p, () => mockStart.mockRejectedValue(http(401)), 1],
  ['403', p, () => mockStart.mockRejectedValue(http(403)), 1],
  ['429', p, () => mockStart.mockRejectedValue(http(429)), 1],
  ['switched off', p, () => mockStart.mockRejectedValue(http(503, { code: 'wearables_cloud_disabled' })), 1],
  ['unexpected', p, () => mockStart.mockRejectedValue(http(500)), 1],
  ['the window did not open', p, () => { mockStart.mockResolvedValue({ authorizationUrl: 'u' }); mockWindow.mockRejectedValue(new Error('x')); }, 1],
  ['another window is open', p, () => { mockStart.mockResolvedValue({ authorizationUrl: 'u' }); mockWindow.mockResolvedValue({ type: 'locked' }); }, 1],
  ['sign-in not finished', p, () => { mockStart.mockResolvedValue({ authorizationUrl: 'u' }); mockWindow.mockResolvedValue({ type: 'success', url: 'tgp://x?status=error' }); }, 1],
];
const granted = (r: unknown) => () => { mockAsk.mockResolvedValue('granted'); mockImport.mockResolvedValue(r); };
const breaks = (e: unknown) => () => { mockAsk.mockResolvedValue('granted'); mockImport.mockRejectedValue(e); };
const brought = (n: number, complete: boolean) => granted({ kind: 'imported', source: 'X', connectionId: 'c1', postedCount: n, complete });
const phone = (p: WearableProvider): State[] => [
  ['opens', p, null, 0],
  ...(['denied', 'error', 'unavailable', 'update_required', 'unsupported'] as const).map((o): State => [o, p, () => mockAsk.mockResolvedValue(o), 1]),
  ['bringing in', p, () => { mockAsk.mockResolvedValue('granted'); mockImport.mockReturnValue(new Promise(() => undefined)); }, 1],
  ['nothing to bring in', p, brought(0, true), 1],
  ['part is in', p, brought(3, false), 1],
  ['history not read', p, brought(0, false), 1],
  ['lane off', p, granted({ kind: 'disabled' }), 1],
  ['not set up any more', p, granted({ kind: 'not_authorized' }), 1],
  ['the account changed', p, breaks(new OnDeviceSessionChangedError()), 1],
  ...[401, 403, 429, 500].map((s): State => [String(s), p, breaks(http(s)), 1]),
  ['no signal', p, breaks(off()), 1],
  ...(p === 'APPLE_HEALTHKIT' ? [] : [
    ['refused, then settings did not open', p, () => { mockAsk.mockResolvedValue('denied'); mockOpens.mockResolvedValue(false); }, 2] as State,
    ['refused, then back from settings', p, () => { mockAsk.mockResolvedValue('denied'); mockOpens.mockResolvedValue(true); }, 2] as State,
    ['not installed, then the store did not open', p, () => { mockAsk.mockResolvedValue('unavailable'); mockOpens.mockResolvedValue(false); }, 2] as State,
  ]),
];
const STATES: State[] = [...cloud('OURA'), ...cloud('GARMIN'), ...phone('APPLE_HEALTHKIT'), ...phone('HEALTH_CONNECT'), ...phone('SAMSUNG_HEALTH')];
const PHONES = [[320, 568], [320, 640], [360, 592], [360, 640], [360, 800], [375, 667], [390, 844], [412, 915]] as const;
const TEXT = [1, 1.3, 1.5, 2] as const;
const sizes = (p: WearableProvider): Size[] => {
  const all = PHONES.flatMap(([width, height]) => TEXT.map((fontScale) => ({ width, height, fontScale })));
  return p === 'HEALTH_CONNECT' || p === 'SAMSUNG_HEALTH' ? all : [...all, ...[2.64, 3.14].flatMap((fontScale) => [{ width: 375, height: 667, fontScale }, { width: 390, height: 844, fontScale }])];
};
const at = (s: Size) => `${s.width}x${s.height} at ${Math.round(s.fontScale * 100)}`;
const os = Platform.OS;
const back = Dimensions.get('window');
afterEach(() => { Platform.OS = os; setWindow(back as Size); });
const green = () => screen.getAllByRole('button').find((b) => /^(Continue|Open|Get|Update|Try again)/.test(String(b.props.accessibilityLabel)));
const oldGreen = () => screen.getByLabelText(/^(Continue|Open|Get|Update|Try again)/);

async function sheet(Sheet: typeof ConnectProviderSheet, [, provider, answer, presses]: State, s: Size, coachless = false): Promise<Part> {
  setWindow(s);
  answer?.();
  const page = await render(<Sheet provider={provider} visible coachless={coachless} onClose={jest.fn()} />);
  for (let i = 0; i < presses; i++) await act(async () => { fireEvent.press(oldGreen()); await new Promise((r) => setTimeout(r, 3)); });
  const m = modalOf(screen.toJSON())!;
  await page.unmount();
  return m;
}
/** Every painted part of the two in the same place with the same words and look; the parts that differ, by name. */
function apart(a: Seen, b: Seen): string[] {
  if (a.all.length !== b.all.length) return ['another number of parts'];
  const out: string[] = [];
  a.all.forEach((p, i) => {
    const q = b.all[i];
    const moved = (['x', 'y', 'width', 'height'] as const).filter((k) => Math.abs(p[k] - q[k]) > 0.01);
    const { marginBottom: _m, maxHeight: _h, ...f } = flat(p.part); const { marginBottom: _n, maxHeight: _g, ...g } = flat(q.part);
    if (p.part.type === 'Text' && said(p.part) !== said(q.part)) out.push(`words: ${said(p.part)}`);
    if (JSON.stringify(f) !== JSON.stringify(g)) out.push(`style of ${p.part.type}`);
    if (moved.length && painted(p)) out.push(`${p.part.type} ${said(p.part).slice(0, 20)} ${moved.map((k) => `${k} ${p[k]}>${q[k]}`).join(' ')}`);
  });
  return out;
}
const table: string[] = [];
afterAll(() => { console.log(`LO1142 TABLE\n${table.join('\n')}`); });

it('the connect sheet: every answer, old beside new', async () => {
  const wrong: string[] = []; const foot: Record<string, { under: number; gap: number; sight: number; n: number }> = {};
  let cases = 0, tight = 0, tightOld = 0, movedCases = 0, scrolls = 0; let leastAt = ''; let leastLines = 99, leastLinesOld = 99, leastWords = 999; let boxShift = new Set<string>();
  for (const state of STATES) {
    Platform.OS = state[1] === 'HEALTH_CONNECT' || state[1] === 'SAMSUNG_HEALTH' ? 'android' : 'ios';
    for (const s of sizes(state[1])) {
      const now = look(await sheet(ConnectProviderSheet, state, s), s);
      const old = look(await sheet(ConnectProviderSheetOld, state, s), s);
      const name = `${state[1]}, ${state[0]}, ${at(s)}`;
      cases++;
      const d = apart(old, now);
      if (d.length) { movedCases++; wrong.push(`${name}: ${d.join(' | ')}`); }
      if (now.box) boxShift.add((old.box!.height - now.box.height).toFixed(1));
      const long = now.box && now.alert!.height > now.box.height + 1.5;
      if (long) scrolls++;
      if (now.gap != null && now.gap < 11) { tight++; wrong.push(`${name}: ${now.gap} pt over the button`); }
      if (old.gap != null && old.gap < 11) tightOld++;
      if (now.under > 0 && s.fontScale < 3) wrong.push(`${name}: the last button ${now.under} pt under the edge`);
      if (now.under > 0) table.push(`UNDER ${name}: ${now.under.toFixed(1)}, before ${old.under.toFixed(1)}`);
      if (now.lines != null && long && now.lines < leastLines) { leastLines = now.lines; leastAt = `${name}, ${now.sight!.toFixed(0)} pt`; }
      if (old.lines != null && long) leastLinesOld = Math.min(leastLinesOld, old.lines);
      leastWords = Math.min(leastWords, now.wordsLeft ?? 999);
      const f = (foot[at(s)] ??= { under: 999, gap: 999, sight: 999, n: 0 });
      f.under = Math.min(f.under, now.edge); f.gap = Math.min(f.gap, now.gap ?? 999); f.sight = Math.min(f.sight, now.lines ?? 999); f.n++;
    }
  }
  table.push(`SHEET cases ${cases}, answer scrolls in ${scrolls}, under 11 pt over the button: before ${tightOld}, now ${tight}; painted parts moved in ${movedCases}; box shorter by ${[...boxShift].join(',')}; least lines in sight of an answer that scrolls ${leastLines.toFixed(1)}, ${leastAt} (before ${leastLinesOld.toFixed(1)}); least height of the words ${leastWords}`);
  for (const [k, f] of Object.entries(foot)) table.push(`SHEET FOOT ${k}: last button ends at least ${f.under.toFixed(1)} over the lower edge of the phone, answer at least ${f.gap.toFixed(1)} over the button, at least ${f.sight.toFixed(1)} lines in sight, ${f.n} states`);
  expect(wrong).toEqual([]);
});

const FAILS: Array<[string, unknown, boolean]> = [['asks', null, false], ['works', null, true], ['no signal', off(), false], ['401', http(401), false], ['403', http(403), false], ['429', http(429), false], ['unexpected', http(500), false]];
async function question(Dialog: typeof DisconnectConfirmDialog, provider: WearableProvider, err: unknown, pending: boolean, s: Size, coachless: boolean) {
  setWindow(s);
  const name = configFor(provider).displayName;
  const f = err ? disconnectFailureMessage(err, name) : null;
  const page = await render(<Dialog provider={provider} name={name} visible pending={pending} errorText={f?.text ?? null} canRetry={f?.kind !== 'none'} onCancel={jest.fn()} onConfirm={jest.fn()} coachless={coachless} />);
  const m = modalOf(screen.toJSON())!;
  await page.unmount();
  return m;
}
it('the question before a disconnect: every answer, old beside new', async () => {
  const wrong: string[] = []; const foot: Record<string, { under: number; gap: number; sight: number; n: number }> = {}; let cases = 0;
  for (const p of ['APPLE_HEALTHKIT', 'HEALTH_CONNECT', 'SAMSUNG_HEALTH', 'OURA', 'GARMIN'] as const) for (const [what, err, pending] of FAILS) for (const coachless of [false, true]) for (const s of sizes(p)) {
    const now = look(await question(DisconnectConfirmDialog, p, err, pending, s, coachless), s);
    const old = look(await question(DisconnectConfirmDialogOld, p, err, pending, s, coachless), s);
    cases++;
    const name = `${p}, ${what}, ${at(s)}`;
    const moved = old.all.filter((a, i) => (['x', 'y', 'width', 'height'] as const).some((k) => a[k] !== now.all[i][k]));
    if (moved.length || apart(old, now).length) wrong.push(`${name}: moved`);
    if (now.under > 0) wrong.push(`${name}: ${now.under} under the edge`);
    if (now.gap != null && now.gap < 11) wrong.push(`${name}: ${now.gap} over the button`);
    const f = (foot[at(s)] ??= { under: 999, gap: 999, sight: 999, n: 0 });
    f.under = Math.min(f.under, now.edge); f.gap = Math.min(f.gap, now.gap ?? 999); f.sight = Math.min(f.sight, now.lines ?? 999); f.n++;
  }
  table.push(`QUESTION cases ${cases}`);
  for (const [k, f] of Object.entries(foot)) table.push(`QUESTION FOOT ${k}: last button ends at least ${f.under.toFixed(1)} over the lower edge of the phone, answer at least ${f.gap.toFixed(1)} over the buttons, at least ${f.sight.toFixed(1)} lines in sight, ${f.n} states`);
  expect(wrong).toEqual([]);
});

it('a screen reader of an iPhone: what it stops at, before and now', async () => {
  const s = { width: 390, height: 844, fontScale: 1 };
  const rows: string[] = [];
  for (const state of [STATES[0], STATES[6], ...STATES.filter(([n, p]) => p === 'APPLE_HEALTHKIT' && ['opens', 'denied', 'bringing in', 'nothing to bring in'].includes(n))]) {
    Platform.OS = 'ios';
    const [a, b] = [stops(await sheet(ConnectProviderSheetOld, state, s)), stops(await sheet(ConnectProviderSheet, state, s))];
    rows.push(`${state[1]}, ${state[0]}: before [${a.join(' / ').slice(0, 200)}] now [${b.map((x) => x.slice(0, 40)).join(' / ')}]`);
    expect(a).toEqual(['Dismiss']);
    expect(b[0]).toBe(`Connect ${configFor(state[1]).displayName}`);
    expect(b).not.toContain('Dismiss');
    expect(b[b.length - 1]).toMatch(/^(Cancel|Close)$/);
    if (state[0] !== 'nothing to bring in') expect(b[b.length - 2]).toMatch(/^Continue connecting /);
  }
  for (const [what, err, pending] of FAILS) {
    const [a, b] = [stops(await question(DisconnectConfirmDialogOld, 'OURA', err, pending, s, false)), stops(await question(DisconnectConfirmDialog, 'OURA', err, pending, s, false))];
    rows.push(`question, ${what}: before [${a.join(' / ')}] now [${b.map((x) => x.slice(0, 40)).join(' / ')}]`);
    expect(a).toEqual(['Cancel, keep Oura connected']);
    expect(b[0]).toBe('Disconnect Oura?');
    expect(b).toContain('Cancel, keep Oura connected');
    if (!['401', '403'].includes(what)) expect(b).toContain('Disconnect Oura now');
    if (err) expect(b.length).toBeGreaterThanOrEqual(4);
  }
  table.push(...rows);
});

it('buttons are found by role in every state; a tap beside closes, a tap on any word or empty place of the sheet does not', async () => {
  setWindow({ width: 360, height: 640, fontScale: 1.3 });
  for (const state of STATES.filter(([n]) => ['opens', 'unexpected', 'denied', 'nothing to bring in', 'bringing in'].includes(n))) {
    Platform.OS = state[1] === 'HEALTH_CONNECT' || state[1] === 'SAMSUNG_HEALTH' ? 'android' : 'ios';
    state[2]?.();
    const onClose = jest.fn();
    const page = await render(<ConnectProviderSheet provider={state[1]} visible onClose={onClose} />);
    expect(green()).toBeTruthy();
    if (state[3]) await act(async () => { fireEvent.press(green()!); await new Promise((r) => setTimeout(r, 3)); });
    expect(screen.getByRole('button', { name: /^(Cancel|Close)$/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    for (const t of screen.root!.queryAll((n) => n.type === 'Text').filter((n) => { for (let q = n.parent; q; q = q.parent) if (q.props.accessibilityRole === 'button' && q.props.accessibilityLabel !== 'Dismiss') return false; return true; })) await fireEvent.press(t);
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Dismiss'));
    expect(onClose).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: /^(Cancel|Close)$/ }));
    expect(onClose).toHaveBeenCalledTimes(2);
    await page.unmount();
  }
  for (const pending of [false, true]) {
    const onCancel = jest.fn(); const onConfirm = jest.fn();
    const page = await render(<DisconnectConfirmDialog provider="OURA" name="Oura" visible pending={pending} errorText="x y" canRetry onCancel={onCancel} onConfirm={onConfirm} />);
    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Cancel, keep Oura connected', 'Disconnect Oura now']);
    await fireEvent.press(screen.getByRole('header')); await fireEvent.press(screen.getByRole('alert'));
    expect(onCancel).not.toHaveBeenCalled();
    await fireEvent.press(screen.getAllByLabelText('Cancel, keep Oura connected')[0]);
    expect(onCancel).toHaveBeenCalledTimes(pending ? 0 : 1);
    await fireEvent.press(screen.getByRole('button', { name: 'Disconnect Oura now' }));
    expect(onConfirm).toHaveBeenCalledTimes(pending ? 0 : 1);
    await page.unmount();
  }
});
