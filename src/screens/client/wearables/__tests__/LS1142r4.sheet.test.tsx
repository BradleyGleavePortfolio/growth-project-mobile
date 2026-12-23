// @ts-nocheck
/** Attack tests of the LS seat, round 4 of growth-project-mobile#1142: both sheets beside 73b05f3a, on the phone's own engine. */
import React from 'react';
import { Dimensions, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockStart = jest.fn();
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useStartOauth: () => ({ mutateAsync: (p: unknown) => mockStart(p), isPending: false }),
  useInvalidateWearableConnections: () => jest.fn(),
}));
const mockAsk = jest.fn();
jest.mock('../../../../services/health/onDeviceConnect', () => ({
  connectOnDeviceProvider: (...a: unknown[]) => mockAsk(...a),
  openHealthConnectPermissions: async () => false,
  openHealthConnectStore: async () => false,
}));
jest.mock('../../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../../lib/consultation/report', () => ({ reportUnexpected: jest.fn() }));
jest.mock('../../../../config/healthConnect', () => ({ ...jest.requireActual('../../../../config/healthConnect'), isHealthConnectProviderDisabled: () => false }));
const mockImport = jest.fn();
jest.mock('../../../../services/health/onDeviceSync', () => ({
  ...jest.requireActual('../../../../services/health/onDeviceSync'),
  beginOnDeviceConnect: async () => ({ userId: 'u', assertCurrent: async () => undefined, throwIfStopped: () => undefined, cancel: () => undefined }),
  connectOnDevice: (...a: unknown[]) => mockImport(...a),
}));

import NewSheet from '../ConnectProviderSheet';
import OldSheet from '../LS1142OldConnectProviderSheet';
import NewAsk from '../DisconnectConfirmDialog';
import OldAsk from '../LS1142OldDisconnectConfirmDialog';
import { disconnectFailureMessage } from '../disconnectCopy';
import { configFor, type WearableProvider } from '../../../../api/wearablesConnectionsApi';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

jest.setTimeout(1500000);
const log = (s: string) => process.stdout.write(`LSR4 ${s}\n`);
const http = (status: number, code?: string) => Object.assign(new Error('x'), { isAxiosError: true, response: { status, data: code ? { code } : {}, headers: {} } });
const net = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
const brought = (postedCount: number, complete: boolean) => () => { mockAsk.mockResolvedValue('granted'); mockImport.mockResolvedValue({ kind: 'imported', source: 'X', connectionId: 'c1', postedCount, complete }); };
const broke = (e: unknown) => () => { mockAsk.mockResolvedValue('granted'); mockImport.mockRejectedValue(e); };
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const label = (p: Part) => String(p.props.accessibilityLabel ?? '');
const ends = (p: Placed) => p.y + p.height;
const press = async (n = 1) => { for (let i = 0; i < n; i++) await act(async () => { fireEvent.press(screen.getAllByLabelText(/^(Continue|Open|Get|Update|Try|Log)/).slice(-1)[0]); await new Promise((r) => setTimeout(r, 3)); }); };

type State = [string, WearableProvider, (() => void) | null, number?];
const cloud = (p: WearableProvider): State[] => [
  ['opens', p, null], ['no signal', p, () => mockStart.mockRejectedValue(net())], ['401', p, () => mockStart.mockRejectedValue(http(401))],
  ['403', p, () => mockStart.mockRejectedValue(http(403))], ['429', p, () => mockStart.mockRejectedValue(http(429))],
  ['500', p, () => mockStart.mockRejectedValue(http(500))], ['503 off', p, () => mockStart.mockRejectedValue(http(503, 'wearables_cloud_disabled'))],
  ['window', p, () => mockStart.mockRejectedValue(new Error('no window'))],
];
const device = (p: WearableProvider): State[] => [
  ['opens', p, null], ['bringing in', p, () => { mockAsk.mockResolvedValue('granted'); mockImport.mockReturnValue(new Promise(() => undefined)); }],
  ...(['denied', 'unavailable', 'update_required', 'unsupported', 'error', 'disabled'] as const).map((o): State => [o, p, () => mockAsk.mockResolvedValue(o)]),
  ...(p === 'APPLE_HEALTHKIT' ? [] : [['denied, then settings do not open', p, () => mockAsk.mockResolvedValue('denied'), 2] as State, ['unavailable, then store does not open', p, () => mockAsk.mockResolvedValue('unavailable'), 2] as State]),
  ['nothing to bring in', p, brought(0, true)], ['part is in', p, brought(3, false)], ['import no signal', p, broke(net())],
  ['import 401', p, broke(http(401))], ['import 403', p, broke(http(403))], ['import 429', p, broke(http(429))], ['import 500', p, broke(http(500))],
];
const STATES = [...cloud('OURA'), ...cloud('GARMIN'), ...device('APPLE_HEALTHKIT'), ...device('HEALTH_CONNECT'), ...device('SAMSUNG_HEALTH')];
const isAndroid = (p: WearableProvider) => p === 'HEALTH_CONNECT' || p === 'SAMSUNG_HEALTH';
const refless = (s: string) => s.replace(/reference [A-Za-z0-9-]+/gi, 'reference X');

async function draw(Sheet: typeof NewSheet, [, provider, answer, presses = 1]: State, width: number, height: number, fontScale: number) {
  Platform.OS = isAndroid(provider) ? 'android' : 'ios';
  const size = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  answer?.();
  const page = await render(<Sheet provider={provider} visible onClose={jest.fn()} />);
  if (answer) await press(presses);
  const all = onPhone((screen.toJSON() as unknown as Part).children as Part[], size);
  await page.unmount();
  const buttons = all.filter((a) => a.part.props.accessibilityRole === 'button' && label(a.part) !== 'Dismiss');
  const alert = all.find((a) => a.part.props.accessibilityRole === 'alert');
  const boxes = all.filter((a) => /ScrollView/.test(a.part.type));
  const texts = all.filter((a) => a.part.type === 'Text');
  const painted = all.filter((a) => a.part.type === 'Text' || a.part.props.accessibilityRole === 'button' || a.part.type === 'Spinner' || (a.part.props.style && JSON.stringify(a.part.props.style).includes('backgroundColor')));
  return { all, buttons, alert, box: alert && boxes[1], words: boxes[0], texts, painted };
}
const os = Platform.OS;
afterEach(() => { Platform.OS = os; });

const SIZES: Array<[number, number, number[]]> = [
  [320, 568, [1, 1.3, 2]], [360, 592, [1, 1.3, 2]], [360, 640, [1, 1.15, 1.3, 1.5, 2]], [360, 800, [1, 1.3, 2]], [375, 667, [1, 1.3, 1.5, 2, 2.64, 3.14]], [390, 844, [1, 1.3, 1.5, 2, 2.64, 3.14]], [430, 932, [1, 2, 3.14]],
];

it('the connect sheet: every state on seven phones, this head beside 73b05f3a', async () => {
  const wrong: string[] = []; let cases = 0, tight = 0, oldTight = 0, scrolled = 0; let least = [999, ''] as [number, string], lines = [999, ''] as [number, string];
  const foot: Record<string, [number, string]> = {}; const sees: Record<string, number[]> = {};
  for (const st of STATES) for (const [w, h, scales] of SIZES) for (const f of scales) {
    if (isAndroid(st[1]) && f > 2) continue;
    if (st[1] === "APPLE_HEALTHKIT" && w === 360) continue;
    cases++;
    const at = `${st[1]} ${st[0]} ${w}x${h} ${f * 100}`;
    const n = await draw(NewSheet, st, w, h, f); const o = await draw(OldSheet, st, w, h, f);
    if (n.texts.map((t) => refless(said(t.part))).join('|') !== o.texts.map((t) => refless(said(t.part))).join('|')) wrong.push(`${at}: words differ`);
    n.buttons.forEach((b, i) => { if (Math.abs(b.y - o.buttons[i].y) > 0.34 || Math.abs(b.height - o.buttons[i].height) > 0.34) wrong.push(`${at}: button ${i} moved ${o.buttons[i].y} -> ${b.y}`); });
    if (Math.abs(n.words.height - o.words.height) > 0.34 || Math.abs(n.words.y - o.words.y) > 0.34) wrong.push(`${at}: the words moved`);
    if (f === 1) {
      if (n.painted.length !== o.painted.length) wrong.push(`${at}: ${o.painted.length} painted, now ${n.painted.length}`);
      n.painted.forEach((p, i) => { const q = o.painted[i]; if ([p.x - q.x, p.y - q.y, p.width - q.width, p.height - q.height].some((d) => Math.abs(d) > 0.34) && refless(said(p.part)) === said(p.part)) wrong.push(`${at}: a painted part moved ${JSON.stringify([q.x, q.y, q.width, q.height])} -> ${JSON.stringify([p.x, p.y, p.width, p.height])}`); });
    }
    const sheet = n.all.find((a) => (a.part.props.style as { maxHeight?: string } | undefined)?.maxHeight === '92%')!;
    const room = Math.min(h, ends(sheet)) - Math.max(...n.buttons.map(ends));
    const key = `${w}x${h} at ${Math.round(f * 100)}`; if (!foot[key] || room < foot[key][0]) foot[key] = [Math.round(room * 10) / 10, `${st[1]} ${st[0]}`];
    if (n.alert) {
      const gap = n.buttons[0].y - Math.min(ends(n.alert), ends(n.box!)); const was = o.buttons[0].y - Math.min(ends(o.alert!), ends(o.box!));
      if (gap < 11.3) { tight++; wrong.push(`${at}: gap ${gap}`); } if (was < 11.3) oldTight++;
      if (n.alert.height > n.box!.height + 1) { scrolled++; const seen = n.box!.height / (22 * f); if (seen < lines[0]) lines = [seen, at]; const k = `${w}x${h} at ${Math.round(f * 100)}`; if (!sees[k] || seen < sees[k][0]) sees[k] = [Math.round(seen * 100) / 100, Math.round(n.box!.height)]; }
      if ((n.alert.height > n.box!.height + 0.34) !== (o.alert!.height + 12 > o.box!.height + 0.34)) wrong.push(`${at}: scrolls now ${n.alert.height}/${n.box!.height}, before ${o.alert!.height}/${o.box!.height}`);
      if (n.box!.height < least[0]) least = [n.box!.height, at];
    }
  }
  log(`sheet cases ${cases}; gap under 11.3 now ${tight}, before ${oldTight}; answers that scroll ${scrolled}; least lines ${lines.join(' ')}; least box ${least.join(' ')}`);
  for (const [k, v] of Object.entries(sees)) log(`sheet sees | ${k} | ${v.join(' lines | ')} pt`);
  for (const [k, v] of Object.entries(foot)) log(`sheet foot | ${k} | ${v.join(' | ')}`);
  wrong.slice(0, 40).forEach((x) => log(`sheet WRONG ${x}`));
  expect(wrong).toEqual([]);
});

it('the question before a disconnect: this head beside 73b05f3a', async () => {
  const wrong: string[] = []; let cases = 0; const foot: Record<string, [number, string]> = {};
  const TRIES: Array<[string, unknown]> = [['asks', null], ['no signal', net()], ['401', http(401)], ['403', http(403)], ['429', http(429)], ['500', http(500)]];
  for (const provider of ['OURA', 'GARMIN', 'APPLE_HEALTHKIT', 'HEALTH_CONNECT', 'SAMSUNG_HEALTH'] as const) for (const [name, err] of TRIES) for (const pending of [false, true]) for (const coachless of [false, true]) for (const [w, h, scales] of SIZES) for (const f of scales) {
    if (w === 430 || (f > 1 && (coachless || pending) && f !== 2)) continue;
    cases++;
    const size = { width: w, height: h, scale: 3, fontScale: f };
    Dimensions.set({ window: size, screen: size });
    const { displayName } = configFor(provider);
    const failure = err ? disconnectFailureMessage(err, displayName) : null;
    const both: Placed[][] = [];
    for (const Ask of [NewAsk, OldAsk]) {
      const page = await render(<Ask provider={provider} name={displayName} visible pending={pending} coachless={coachless} errorText={failure ? refless(failure.text) : null} canRetry={failure?.kind !== 'none'} onCancel={jest.fn()} onConfirm={jest.fn()} />);
      both.push(onPhone((screen.toJSON() as unknown as Part).children as Part[], size)); await page.unmount();
    }
    const [n, o] = both; const at = `${provider} ${name} ${w}x${h} ${f * 100} ${pending} ${coachless}`;
    if (n.length !== o.length || n.some((p, i) => p.x !== o[i].x || p.y !== o[i].y || p.width !== o[i].width || p.height !== o[i].height || said(p.part) !== said(o[i].part))) wrong.push(`${at}: moved`);
    const card = n.find((a) => a.part.props.accessibilityViewIsModal && a.part.type !== 'Modal')!;
    const room = Math.min(h, ends(card)) - Math.max(...n.filter((a) => /^disconnect-c/.test(String(a.part.props.testID))).map(ends));
    const key = `${w}x${h} at ${Math.round(f * 100)}`; if (!foot[key] || room < foot[key][0]) foot[key] = [Math.round(room * 10) / 10, `${provider} ${name}`];
  }
  log(`question cases ${cases}`);
  for (const [k, v] of Object.entries(foot)) log(`question foot | ${k} | ${v.join(' | ')}`);
  wrong.slice(0, 20).forEach((x) => log(`question WRONG ${x}`));
  expect(wrong).toEqual([]);
});

/** What an iPhone's reader stops at: it does not go inside a part that is one stop, and skips what is hidden from it. */
function stops(p: Part | string, out: string[] = []): string[] {
  if (typeof p === 'string') return out;
  const { accessible, accessibilityElementsHidden, accessibilityLabel, accessibilityRole } = p.props as Record<string, unknown>;
  if (accessibilityElementsHidden) return out;
  if (accessible === true || (p.type === 'Text' && accessible !== false)) { out.push(`${accessibilityRole ?? ''}:${accessibilityLabel ?? said(p)}`); return out; }
  (p.children ?? []).forEach((c) => stops(c, out));
  return out;
}
it('a screen reader gets to every button of every state, in the order of the page, and to nothing twice', async () => {
  const wrong: string[] = [];
  const size = { width: 390, height: 844, scale: 3, fontScale: 1 }; Dimensions.set({ window: size, screen: size });
  for (const st of STATES) {
    Platform.OS = isAndroid(st[1]) ? 'android' : 'ios';
    const seen: string[][] = [];
    for (const Sheet of [NewSheet, OldSheet]) {
      st[2]?.();
      const page = await render(<Sheet provider={st[1]} visible onClose={jest.fn()} />);
      if (st[2]) await press(st[3]);
      seen.push(stops(screen.toJSON() as unknown as Part).map(refless));
      if (Sheet === NewSheet) {
        const roles = screen.getAllByRole('button').map((b) => String(b.props.accessibilityLabel));
        const inStops = seen[0].filter((s) => s.startsWith('button:')).map((s) => s.slice(7));
        if (JSON.stringify(roles) !== JSON.stringify(inStops)) wrong.push(`${st[1]} ${st[0]}: by role ${roles} stops ${inStops}`);
        if (!roles.some((r) => /^(Cancel|Close)$/.test(r))) wrong.push(`${st[1]} ${st[0]}: no way out`);
        if (new Set(seen[0]).size !== seen[0].length) wrong.push(`${st[1]} ${st[0]}: twice ${seen[0]}`);
      }
      await page.unmount();
    }
    log(`stops ${st[1]} ${st[0]} | now ${seen[0].map((s) => s.slice(0, 40)).join(' > ')} | before ${seen[1].join(' > ')}`);
  }
  expect(wrong).toEqual([]);
});

it('ways out of the connect sheet: beside it, Back of the phone, Cancel; a tap on the sheet, its words, its grip or its answer does not', async () => {
  const size = { width: 390, height: 844, scale: 3, fontScale: 1 }; Dimensions.set({ window: size, screen: size });
  const onClose = jest.fn();
  mockStart.mockRejectedValue(http(500));
  await render(<NewSheet provider="OURA" visible onClose={onClose} />);
  await press();
  const tree = screen.toJSON() as unknown as Part;
  expect(tree.type).toBe('Modal');
  for (const t of screen.getAllByText(/./).filter((x) => !/^(Continue|Cancel|Close)$/.test(said(x as unknown as Part)))) await fireEvent.press(t);
  await fireEvent.press(screen.getByRole('alert'));
  expect(onClose).not.toHaveBeenCalled();
  await fireEvent(screen.getByRole('alert'), 'requestClose');
  const backs = onClose.mock.calls.length; expect(backs).toBe(1);
  await fireEvent.press(screen.getByLabelText('Dismiss')); expect(onClose).toHaveBeenCalledTimes(2);
  await fireEvent.press(screen.getByRole('button', { name: 'Cancel' })); expect(onClose).toHaveBeenCalledTimes(3);
});

it('ways out of the question: beside it, Back of the phone, Cancel; while it works a tap beside it does nothing', async () => {
  const [onCancel, onConfirm] = [jest.fn(), jest.fn()];
  const q = (pending: boolean) => <NewAsk provider="OURA" name="Oura" visible pending={pending} errorText="No." canRetry onCancel={onCancel} onConfirm={onConfirm} />;
  const page = await render(q(false));
  expect(stops(screen.toJSON() as unknown as Part)).toHaveLength(5);
  log(`stops question ${stops(screen.toJSON() as unknown as Part).join(' > ')}`);
  for (const t of [screen.getByRole('header'), screen.getByRole('alert')]) await fireEvent.press(t);
  expect(onCancel).not.toHaveBeenCalled();
  await fireEvent(screen.getByRole('alert'), 'requestClose'); expect(onCancel).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getAllByLabelText('Cancel, keep Oura connected')[0]); expect(onCancel).toHaveBeenCalledTimes(2);
  await fireEvent.press(screen.getByRole('button', { name: 'Cancel, keep Oura connected' })); expect(onCancel).toHaveBeenCalledTimes(3);
  await fireEvent.press(screen.getByRole('button', { name: 'Disconnect Oura now' })); expect(onConfirm).toHaveBeenCalledTimes(1);
  await page.rerender(q(true));
  await fireEvent.press(screen.getAllByLabelText('Cancel, keep Oura connected')[0]);
  await fireEvent.press(screen.getByRole('button', { name: 'Disconnect Oura now' }));
  expect(onCancel).toHaveBeenCalledTimes(3); expect(onConfirm).toHaveBeenCalledTimes(1);
});
