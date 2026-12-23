/** LO round 4: a client connects a watch and disconnects it again, on the real page with the real sheets, old beside new. */
import React from 'react';
import { Dimensions, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

type Conn = Record<string, unknown>;
const mockStore: { list: Conn[]; hear: Set<() => void>; fail: unknown; hold: boolean } = { list: [], hear: new Set(), fail: null, hold: false };
const mockSent = jest.fn();
jest.mock('../../../../hooks/useWearableConnections', () => {
  const R = jest.requireActual('react');
  const use = () => { const [, set] = R.useState(0); R.useEffect(() => { const f = () => set((n: number) => n + 1); mockStore.hear.add(f); return () => { mockStore.hear.delete(f); }; }, []); };
  const tell = () => mockStore.hear.forEach((f) => f());
  return {
    useWearableConnections: () => { use(); return { data: mockStore.list, isLoading: false, isError: false, isRefetching: false, refetch: jest.fn() }; },
    useLocalOnDeviceAuthorization: () => ({ data: undefined }),
    useStartOauth: () => ({ mutateAsync: jest.fn(), isPending: false }),
    useInvalidateWearableConnections: () => tell,
    useDisconnectProvider: () => {
      const [pending, setPending] = R.useState(false);
      return { isPending: pending, variables: pending ? 'APPLE_HEALTHKIT' : undefined, mutate: (_p: string, o: { onSuccess: () => void; onError: (e: unknown) => void }) => {
        mockSent(); setPending(true);
        setTimeout(() => { setPending(false); if (mockStore.fail) o.onError(mockStore.fail); else { mockStore.list = []; o.onSuccess(); tell(); } }, 20);
      } };
    },
  };
});
jest.mock('../../../../hooks/useConnectableCloudProviders', () => ({ useConnectableCloudProviders: () => new Set<string>() }));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
const mockAsk = jest.fn();
jest.mock('../../../../services/health/onDeviceConnect', () => ({ connectOnDeviceProvider: (...a: unknown[]) => mockAsk(...a), openHealthConnectPermissions: async () => true, openHealthConnectStore: async () => true }));
jest.mock('../../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../../lib/consultation/report', () => ({ reportUnexpected: jest.fn() }));
let mockDone: (v: unknown) => void = () => undefined;
jest.mock('../../../../services/health/onDeviceSync', () => ({
  ...jest.requireActual('../../../../services/health/onDeviceSync'),
  beginOnDeviceConnect: async () => ({ userId: 'u', assertCurrent: async () => undefined, throwIfStopped: () => undefined, cancel: () => undefined }),
  connectOnDevice: () => new Promise((r) => { mockDone = r; }),
}));

import ConnectionsScreen from '../ConnectionsScreen';
import ConnectionsScreenOld from '../ConnectionsScreenOld';
import { ends, look, modalOf, painted, said, setWindow, type Seen, type Size } from './lo1142r4Tools';

jest.setTimeout(600000);
const os = Platform.OS; const back = Dimensions.get('window');
beforeEach(() => { Platform.OS = 'ios'; mockStore.list = []; mockStore.fail = null; });
afterEach(() => { Platform.OS = os; setWindow(back as Size); });
const wait = (ms = 4) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const press = async (name: string | RegExp) => { await act(async () => { fireEvent.press(screen.getByRole('button', { name })); }); await wait(); };
/** Every host part: its kind, words, style and what a reader is told. */
const plain = (n: unknown): unknown => {
  if (n == null || typeof n === 'string') return n;
  if (Array.isArray(n)) return n.map(plain);
  const { type, props, children } = n as { type: string; props: Record<string, unknown>; children: unknown[] | null };
  return { type, style: StyleSheet.flatten(props.style as object), label: props.accessibilityLabel, role: props.accessibilityRole, state: props.accessibilityState, id: props.testID, d: props.d, fill: props.fill, children: (children ?? []).map(plain) };
};
type Step = { name: string; page: string; seen: Seen | null };

async function walk(Page: React.ComponentType, s: Size, old: boolean): Promise<Step[]> {
  setWindow(s);
  const steps: Step[] = [];
  const page = await render(<Page />);
  const note = (name: string) => {
    const m = modalOf(screen.toJSON());
    // The page without the parts this step changed on purpose: the closed elements and the room of the answer.
    const clean = JSON.stringify(plain(screen.toJSON()));
    steps.push({ name, page: clean, seen: m ? look(m, s) : null });
  };
  // At 73b05f3a the test library does not find these by role either: the outer part swallows nothing there, so both are pressed the same way.
  note('the page, nothing connected');
  await press('Connect Apple Health'); note('the connect sheet');
  mockAsk.mockResolvedValueOnce('denied');
  await press(/^Continue connecting/); note('not allowed the first time');
  mockAsk.mockResolvedValueOnce('granted');
  await press(/^Continue connecting/); note('bringing in');
  await act(async () => { mockStore.list = [{ id: 'c1', user_id: 'u', provider: 'APPLE_HEALTHKIT', status: 'connected', last_synced_at: null, updated_at: '2026-12-22T00:00:00Z', created_at: '2026-12-22T00:00:00Z', scopes: [] }]; mockDone({ kind: 'imported', source: 'X', connectionId: 'c1', postedCount: 12, complete: true }); });
  await wait(); note('connected, the sheet is gone');
  expect(modalOf(screen.toJSON())).toBeNull();
  await press('Disconnect Apple Health'); note('the question');
  await act(async () => { fireEvent.press(screen.getAllByLabelText('Cancel, keep Apple Health connected')[0]); }); await wait();
  note('a tap beside it: still connected'); expect(modalOf(screen.toJSON())).toBeNull();
  await press('Disconnect Apple Health');
  mockStore.fail = Object.assign(new Error('Network Error'), { isAxiosError: true });
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Disconnect Apple Health now' })); }); note('it works');
  await wait(40); note('no signal');
  mockStore.fail = null;
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Disconnect Apple Health now' })); });
  await wait(40); note('disconnected');
  expect(modalOf(screen.toJSON())).toBeNull();
  expect(screen.getByRole('button', { name: 'Connect Apple Health' })).toBeTruthy();
  await page.unmount();
  mockStore.list = [];
  void old;
  return steps;
}

it('the walk is the same, step by step, at normal and large text; every button and answer in sight', async () => {
  const wrong: string[] = []; const rows: string[] = [];
  for (const s of [{ width: 390, height: 844, fontScale: 1 }, { width: 360, height: 640, fontScale: 1 }, { width: 375, height: 667, fontScale: 1.3 }, { width: 360, height: 640, fontScale: 2 }, { width: 390, height: 844, fontScale: 2 }, { width: 320, height: 568, fontScale: 2 }]) {
    const now = await walk(ConnectionsScreen, s, false);
    const old = await walk(ConnectionsScreenOld, s, true);
    now.forEach((n, i) => {
      const o = old[i]; const at = `${s.width}x${s.height} at ${s.fontScale * 100}, ${n.name}`;
      const strip = (t: string) => t.replace(/"maxHeight":[\d.]+,?/g, '').replace(/,?"marginBottom":12/g, '');
      if (!!n.seen !== !!o.seen) { wrong.push(`${at}: one has a sheet, the other not`); return; }
      if (!n.seen) { if (n.page !== o.page) wrong.push(`${at}: the page is not the same`); return; }
      if (strip(n.page) !== strip(o.page)) wrong.push(`${at}: something besides the room of the answer changed`);
      n.seen.all.forEach((p, k) => { const q = o.seen!.all[k]; if (painted(p) && (p.x !== q.x || p.y !== q.y || p.width !== q.width || p.height !== q.height)) wrong.push(`${at}: ${p.part.type} ${said(p.part).slice(0, 20)} moved`); });
      if (n.seen.under > 0) wrong.push(`${at}: a button is under the edge`);
      if (n.seen.gap != null && n.seen.gap < 11) wrong.push(`${at}: ${n.seen.gap}`);
      rows.push(`${at}: ${n.seen.buttons.length} buttons, the last ends ${(s.height - Math.max(...n.seen.buttons.map(ends))).toFixed(1)} over the lower edge${n.seen.gap != null ? `, answer ${n.seen.sight!.toFixed(0)} pt in sight, ${n.seen.gap.toFixed(1)} over the button (was ${o.seen!.gap!.toFixed(1)})` : ''}`);
    });
  }
  console.log(`LO1142 WALK\n${rows.join('\n')}`);
  expect(wrong).toEqual([]);
});

it('a double tap: Continue asks once and Disconnect sends once; opened again after a close in the middle nothing old stands there', async () => {
  setWindow({ width: 390, height: 844, fontScale: 1 });
  await render(<ConnectionsScreen />);
  await press('Connect Apple Health');
  mockAsk.mockReset(); mockAsk.mockReturnValue(new Promise(() => undefined));
  const go = () => screen.getByRole('button', { name: /^Continue connecting/ });
  // Not awaited: the page's own handler ends only with the answer.
  const tap = async (b: ReturnType<typeof go>) => { await act(async () => { void fireEvent.press(b); await new Promise((r) => setTimeout(r, 5)); }); };
  await tap(go()); await tap(go());
  expect(mockAsk).toHaveBeenCalledTimes(1);
  expect(go()).toBeDisabled();
  await press('Cancel');
  expect(modalOf(screen.toJSON())).toBeNull();
  await press('Connect Apple Health');
  expect(go()).toBeEnabled();
  expect(screen.queryByRole('alert')).toBeNull();
  await press('Cancel');
  const row = { id: 'c1', user_id: 'u', provider: 'APPLE_HEALTHKIT', status: 'connected', last_synced_at: null, updated_at: '2026-12-22T00:00:00Z', created_at: '2026-12-22T00:00:00Z', scopes: [] };
  await act(async () => { mockStore.list = [row]; mockStore.hear.forEach((f) => f()); });
  await press('Disconnect Apple Health');
  mockSent.mockClear();
  const no = () => screen.queryByRole('button', { name: 'Disconnect Apple Health now' });
  await tap(no()!); if (no()) await tap(no()!);
  await wait(60);
  expect(mockSent).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Connect Apple Health' })).toBeTruthy();
}, 60000);
