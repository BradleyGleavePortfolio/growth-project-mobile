/**
 * HEALTH-C-M (owner #ALM-E182): the Metric detail without a daily goal (Weight, Resting heart rate), Connected devices
 * with its sheet, and the Recovery tab's cards wear Style C. The look only: words, order and actions are held by the
 * older suites of these pages. Real navigator, so the status-bar band is the app's own.
 */
import React from 'react';
import { Dimensions, Platform, StyleSheet, Text, View } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const mockSamples = jest.fn();
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1' }) }));
jest.mock('../../../../hooks/useWearableSamples', () => ({ ...jest.requireActual('../../../../hooks/useWearableSamples'), useWearableSamples: (o: unknown) => mockSamples(o) }));
const mockConnections = jest.fn();
const mockLocal = jest.fn();
const mockDisconnect = jest.fn();
const mockStart = jest.fn();
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useWearableConnections: () => mockConnections(),
  useLocalOnDeviceAuthorization: () => ({ data: mockLocal() }),
  useDisconnectProvider: () => ({ mutate: jest.fn(), isPending: false, variables: undefined, ...mockDisconnect() }),
  useStartOauth: () => ({ mutateAsync: (p: unknown) => mockStart(p), isPending: false }),
  useInvalidateWearableConnections: () => jest.fn(),
}));
jest.mock('../../../../hooks/useConnectableCloudProviders', () => ({ useConnectableCloudProviders: () => new Set(['OURA', 'GARMIN']) }));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../../hooks/useWearablePreference', () => ({
  useWearablePreference: () => ({ mutate: jest.fn(), isPending: false }),
  useOptimisticPreferredProvider: () => null,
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
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));

import MetricDetailScreen from '../MetricDetailScreen';
import ConnectionsScreen from '../ConnectionsScreen';
import ConnectProviderSheet from '../ConnectProviderSheet';
import SleepRecoveryScreen from '../SleepRecoveryScreen';
import WearablesShell from '../WearablesShell';
import { featureFlags } from '../../../../config/featureFlags';
import { SleepConsistencyCard } from '../cards/SleepConsistencyCard';
import { RespirationCard } from '../cards/RespirationCard';
import { RECOVERY_PALETTE } from '../recoveryTheme';
import { RevolutGlowChart } from '../charts/RevolutGlowChart';
import { StatusBarBand } from '../../../../components/StatusBarBand';
import { colors, gold, layout, lightTokens, radius, semantic } from '../../../../theme/tokens';
import { testColors } from '../recoveryTestColors';
import { onPhone, type Part } from '../../../../testSupport/zzPhoneNew';

const GREEN = lightTokens.surface.masthead;
const INSETS = { top: 47, bottom: 34, left: 0, right: 0 };
type Host = { type?: unknown; props: Record<string, unknown>; children?: unknown[] | null; parent?: Host | null };
const flat = (n: unknown) => (StyleSheet.flatten((n as Host).props.style as never) ?? {}) as Record<string, unknown>;
const all = (n: unknown, out: Host[] = []): Host[] => {
  if (Array.isArray(n)) n.forEach((c) => all(c, out));
  else if (n != null && typeof n === 'object') { out.push(n as Host); all((n as Host).children, out); }
  return out;
};
/** The fill a node stands on: its own or its nearest painted ancestor's. */
const ground = (n: unknown): unknown => {
  for (let at = n as Host | null | undefined; at; at = at.parent) if (flat(at).backgroundColor) return flat(at).backgroundColor;
  return undefined;
};

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: unknown, b: unknown) => {
  const [x, y] = [light(String(a)), light(String(b))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** The boxes a node stands in, nearest first. */
const around = (n: unknown) => {
  const out: Host[] = [];
  for (let at = (n as Host).parent; at; at = at.parent) out.push(at);
  return out;
};
const scrollerOf = (n: unknown) => around(n).find((h) => /ScrollView/.test(String(h.type)));
const words = (n: unknown): string => (typeof n === 'string' ? n : ((n as Host)?.children ?? []).map(words).join(''));

const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Before = () => <Text>Before</Text>;
async function open(name: 'Metric' | 'Connections' | 'Health', params?: object) {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: INSETS }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Before" component={Before} />
          <Stack.Screen name="Metric" component={MetricDetailScreen} />
          <Stack.Screen name="Connections" component={ConnectionsScreen} />
          <Stack.Screen name="Health" component={WearablesShell} />
        </Stack.Navigator>
      </NavigationContainer></QueryClientProvider>
      <StatusBarBand />
    </SafeAreaProvider>,
  );
  await act(async () => { nav.navigate(name, params); });
  return view;
}
const WEIGHT = { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' };
const HEART = { metric: 'RESTING_HEART_RATE_BPM', bucket: 'SLEEP_RECOVERY' };
const DAY = 86400000;
const series = (metric: string, unit: string, values: number[], providers = ['APPLE_HEALTHKIT']) => ({
  series: [{
    metric, unit, provider_used: providers[0], sample_count: values.length,
    samples: values.map((value, i) => {
      const at = new Date(Date.UTC(2026, 9, 1) + i * DAY).toISOString();
      return { provider: providers[i % providers.length], value, start_at: at, end_at: at };
    }),
  }],
});
const read = (over: object) => ({ data: undefined, isLoading: false, isError: false, error: null, isRefetching: false, refetch: jest.fn(() => Promise.resolve()), ...over });
const row = (provider: string, status: string) => ({
  id: provider, provider, status, last_synced_at: new Date().toISOString(), updated_at: '2026-05-31T09:00:00.000Z',
});
const band = () => flat(screen.getByTestId('status-bar-band')).backgroundColor;

beforeEach(() => {
  mockSamples.mockReturnValue(read({ data: series('BODY_WEIGHT_KG', 'kg', [81, 80.6, 80.2]) }));
  mockConnections.mockReturnValue(read({ data: [row('OURA', 'connected'), row('GARMIN', 'expired')] }));
});


import DisconnectConfirmDialog from '../DisconnectConfirmDialog';
import { disconnectFailureMessage } from '../disconnectCopy';
import { configFor, type WearableProvider } from '../../../../api/wearablesConnectionsApi';
import { gzipSync } from 'zlib';
jest.setTimeout(900000);
const http = (status: number) => Object.assign(new Error('x'), { isAxiosError: true, response: { status, data: {}, headers: {} } });
const offline = () => mockStart.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }));
const brought = (postedCount: number, complete: boolean) => () => { mockAsk.mockResolvedValue('granted'); mockImport.mockResolvedValue({ kind: 'imported', source: 'X', connectionId: 'c1', postedCount, complete }); };
const broke = () => { mockAsk.mockResolvedValue('granted'); mockImport.mockRejectedValue(http(500)); };

const CASES: Array<[string, WearableProvider, (() => void) | null]> = [
  ['Oura, as it opens', 'OURA', null],
  ['Oura, no signal', 'OURA', offline],
  ['Oura, an unexpected problem', 'OURA', () => mockStart.mockRejectedValue(http(500))],
  ['Garmin, an unexpected problem', 'GARMIN', () => mockStart.mockRejectedValue(http(500))],
  ['Apple Health, as it opens', 'APPLE_HEALTHKIT', null],
  ['Apple Health, bringing in', 'APPLE_HEALTHKIT', () => { mockAsk.mockResolvedValue('granted'); mockImport.mockReturnValue(new Promise(() => undefined)); }],
  ['Apple Health, not allowed', 'APPLE_HEALTHKIT', () => mockAsk.mockResolvedValue('denied')],
  ['Apple Health, the permission screen did not open', 'APPLE_HEALTHKIT', () => mockAsk.mockResolvedValue('error')],
  ['Apple Health, connected and nothing to bring in', 'APPLE_HEALTHKIT', brought(0, true)],
  ['Apple Health, part is in', 'APPLE_HEALTHKIT', brought(3, false)],
  ['Apple Health, an unexpected problem', 'APPLE_HEALTHKIT', broke],
  ['Health Connect, not allowed', 'HEALTH_CONNECT', () => mockAsk.mockResolvedValue('denied')],
  ['Health Connect, an unexpected problem', 'HEALTH_CONNECT', broke],
  ['Health Connect, connected and nothing to bring in', 'HEALTH_CONNECT', brought(0, true)],
  ['Samsung Health, not installed', 'SAMSUNG_HEALTH', () => mockAsk.mockResolvedValue('unavailable')],
  ['Samsung Health, connected and nothing to bring in', 'SAMSUNG_HEALTH', brought(0, true)],
];


type Shot = [string, () => Promise<{ unmount: () => unknown }>];
const night = { start_at: '2026-12-20T22:00:00Z', end_at: '2026-12-21T06:00:00Z', provider: 'OURA' };
const one = (metric: string, value: number) => ({ metric, unit: '', provider_used: 'OURA', sample_count: 1, samples: [{ ...night, value }] });
const NOW = Date.UTC(2026, 11, 22, 20);
/** `n` mornings, the last one today. */
const days = (metric: string, unit: string, n: number, value: (i: number) => number, providers = ['APPLE_HEALTHKIT']) => ({ series: [{
  metric, unit, provider_used: providers[0], sample_count: n,
  samples: Array.from({ length: n }, (_, i) => { const at = new Date(Date.UTC(2026, 11, 22, 15) - (n - 1 - i) * DAY).toISOString(); return { provider: providers[i % providers.length], value: value(i), start_at: at, end_at: at }; }),
}] });
const W = (n: number, p?: string[]) => days('BODY_WEIGHT_KG', 'kg', n, (i) => 85 - i * 0.1, p);
const H = (n: number) => days('RESTING_HEART_RATE_BPM', 'bpm', n, (i) => 61 - (i % 4));
const flags = featureFlags as { healthPages: boolean };
const metric = (params: object, over: object, press?: string) => async () => {
  mockSamples.mockReturnValue(read(over));
  const v = await open('Metric', params);
  if (press) await fireEvent.press(screen.getByRole('tab', { name: press }));
  return v;
};
const recovery = (over: object, more = false) => async () => {
  mockSamples.mockReturnValue(read(over));
  const v = await open('Health', { bucket: 'recovery' });
  if (more) await fireEvent.press(screen.getByTestId('sleep-recovery-more-toggle'));
  return v;
};
const conn = (over: object) => async () => { mockConnections.mockReturnValue(read(over)); return open('Connections'); };
const STEPS = { metric: 'STEPS', bucket: 'HEALTH_FITNESS' };
const WORK = { metric: 'WORKOUT_DURATION_MIN', bucket: 'HEALTH_FITNESS' };
const ENERGY = { metric: 'ACTIVE_ENERGY_KCAL', bucket: 'HEALTH_FITNESS' };
const full = { series: [one('SLEEP_TOTAL_MIN', 380), one('SLEEP_DEEP_MIN', 90), one('HRV_MS', 61), one('RESPIRATORY_RATE_BRPM', 14.6), one('SPO2_PCT', 97)] };
const S = (n: number) => days('STEPS', 'count', n, (i) => 4000 + i * 200);
const PAGES: Shot[] = [
  ['Weight, month, 14 days', metric(WEIGHT, { data: W(14) })],
  ['Weight, month, 30 days', metric(WEIGHT, { data: W(30) })],
  ['Weight, week, 14 days', metric(WEIGHT, { data: W(14) }, 'Week')],
  ['Weight, one entry', metric(WEIGHT, { data: W(1) })],
  ['Weight, one entry, week', metric(WEIGHT, { data: W(1) }, 'Week')],
  ['Weight, none', metric(WEIGHT, { data: { series: [] } })],
  ['Weight, loading', metric(WEIGHT, { isLoading: true })],
  ['Weight, failed', metric(WEIGHT, { isError: true })],
  ['Weight, two sources', metric(WEIGHT, { data: W(10, ['APPLE_HEALTHKIT', 'OURA']) })],
  ['Weight, a coach looks', metric({ ...WEIGHT, clientId: 'c1' }, { data: W(14) })],
  ['Heart rate, 30 days', metric(HEART, { data: H(30) })],
  ['Heart rate, one', metric(HEART, { data: H(1) })],
  ['Heart rate, none', metric(HEART, { data: { series: [] } })],
  ['Heart rate, loading', metric(HEART, { isLoading: true })],
  ['Heart rate, failed', metric(HEART, { isError: true })],
  ['Steps, 14 days', metric(STEPS, { data: S(14) })],
  ['Steps, none', metric(STEPS, { data: { series: [] } })],
  ['Steps, loading', metric(STEPS, { isLoading: true })],
  ['Steps, failed', metric(STEPS, { isError: true })],
  ['Steps, a coach looks', metric({ ...STEPS, clientId: 'c1' }, { data: S(14) })],
  ['Workout time, 14 days', metric(WORK, { data: days('WORKOUT_DURATION_MIN', 'min', 14, (i) => 20 + i) })],
  ['Workout time, none', metric(WORK, { data: { series: [] } })],
  ['Active energy, a coach looks', metric({ ...ENERGY, clientId: 'c1' }, { data: days('ACTIVE_ENERGY_KCAL', 'kcal', 14, (i) => 300 + i * 9) })],
  ['Devices, one connected and one expired', conn({ data: [row('OURA', 'connected'), row('GARMIN', 'expired')] })],
  ['Devices, none', conn({ data: [] })],
  ['Devices, loading', conn({ isLoading: true })],
  ['Devices, failed', conn({ isError: true })],
  ['Recovery, data', recovery({ data: full })],
  ['Recovery, more', recovery({ data: full }, true)],
  ['Recovery, a low night', recovery({ data: { series: [one('SLEEP_TOTAL_MIN', 380), one('SPO2_PCT', 88), one('RESPIRATORY_RATE_BRPM', 14.6)] } }, true)],
  ['Recovery, none', recovery({ data: { series: [] } })],
  ['Recovery, loading', recovery({ isLoading: true })],
  ['Recovery, failed', recovery({ isError: true })],
];
const SHEET: Shot[] = ([...CASES, ['Garmin, as it opens', 'GARMIN', null], ['Health Connect, as it opens', 'HEALTH_CONNECT', null], ['Samsung Health, as it opens', 'SAMSUNG_HEALTH', null]] as typeof CASES).map(([name, provider, answer]) => [`Sheet, ${name}`, async () => {
  Platform.OS = provider === 'HEALTH_CONNECT' || provider === 'SAMSUNG_HEALTH' ? 'android' : 'ios';
  mockStart.mockReset();
  answer?.();
  const v = await render(<ConnectProviderSheet provider={provider} visible onClose={jest.fn()} />);
  if (answer) await act(async () => { fireEvent.press(screen.getByLabelText(/^Continue connecting /)); await new Promise((r) => setTimeout(r, 5)); });
  return v;
}]);
const lost = (status?: number) => Object.assign(new Error('x'), { isAxiosError: true, ...(status ? { response: { status, data: {}, headers: {} } } : {}) });
const ASK: Shot[] = (['APPLE_HEALTHKIT', 'SAMSUNG_HEALTH', 'OURA'] as WearableProvider[]).flatMap((p) => ([['asks', null, false], ['works', null, true], ['no signal', lost(), false], ['an unexpected problem', lost(500), false], ['the session has ended', lost(401), false]] as const).map(([name, err, pending]) => [`Question, ${p}, ${name}`, () => {
  const { displayName } = configFor(p);
  const failure = err ? disconnectFailureMessage(err, displayName) : null;
  return render(<DisconnectConfirmDialog provider={p} name={displayName} visible pending={pending} errorText={failure?.text ?? null} canRetry={failure?.kind !== 'none'} onCancel={jest.fn()} onConfirm={jest.fn()} />);
}] as Shot));

const os = Platform.OS;
const SKIP = /^(accessib|importantFor|testID|on[A-Z]|children|style$|collapsable|focusable|hitSlop|contentContainerStyle|screenReader|aria|role$|refreshControl)/;
const LAY = /^(flex|justify|align|position$|left$|right$|top$|bottom$|(min|max)?(W|w)idth$|(min|max)?(H|h)eight$|overflow|display|aspect|gap$|rowGap|columnGap|margin|padding)/;
it.each([...PAGES, ...SHEET, ...ASK].map(([name, draw]) => [name, draw] as const))('dump %s', async (name, draw) => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  jest.spyOn(Math, 'random').mockReturnValue(0.42);
  flags.healthPages = true;
  for (const [width, height] of [[390, 844], [360, 640]]) {
    Platform.OS = os;
    const size = { width, height, scale: 3, fontScale: 1 };
    Dimensions.set({ window: size, screen: size });
    const v = await draw();
    const top = screen.toJSON() as unknown as Part | Part[];
    const tree = (Array.isArray(top) ? top : top.type === 'Modal' || !top.children ? [top] : top.children) as Part[];
    const facts = (p: Part) => {
      const s = (StyleSheet.flatten(p.props.style as never) ?? {}) as Record<string, unknown>;
      const inner = p.props.contentContainerStyle ? { inner: StyleSheet.flatten(p.props.contentContainerStyle as never) } : {};
      const own = Object.fromEntries(Object.entries(p.props).filter(([k, x]) => !SKIP.test(k) && typeof x !== 'function').sort());
      return { s, own: { ...own, ...inner } };
    };
    // Every part with all of its style, in the order of the tree: two equal lists are laid out and painted alike.
    const raw: unknown[] = [];
    const list = (n: Part | string, depth: number) => {
      if (typeof n === 'string') { raw.push([depth, n]); return; }
      if (!n.type) { (n.children ?? []).forEach((c) => list(c, depth)); return; }
      const { s, own } = facts(n);
      raw.push([depth, n.type, Object.fromEntries(Object.entries(s).sort()), own]);
      (n.children ?? []).forEach((c) => list(c, depth + 1));
    };
    tree.forEach((n) => list(n, 0));
    // The engine places what it knows: the page of the navigator stands on the whole phone, any other unknown part is a plain box.
    const FULL = { position: 'absolute', left: 0, top: 0, width, height };
    const plain = (n: Part | string): Part | string => {
      if (typeof n === 'string') return n;
      let kids = (n.children ?? []) as Array<Part | string>;
      if (/^RNSScreenStack$/.test(n.type)) kids = kids.slice(-1);
      kids = kids.filter((c) => typeof c === 'string' || !/HeaderConfig/.test(c.type)).map(plain);
      if (/^RNS(?!VG)/.test(n.type)) return { type: 'View', props: { style: FULL }, children: kids } as Part;
      const known = !n.type || /^(View|Image|Text|Modal|RCTRefreshControl|RNCSafeArea(View|Provider)|RNSVG\w+|(ViewManagerAdapter_Expo)?LinearGradient)$|ScrollView|TextInput|ActivityIndicator|Switch$/.test(n.type);
      return { ...n, type: known ? n.type : 'View', children: kids } as Part;
    };
    let at: unknown[];
    try {
      at = onPhone(tree.map(plain) as Part[], { ...size, insets: INSETS } as never).map((p) => {
        const { s, own } = facts(p.part);
        const paint = Object.fromEntries(Object.entries(s).filter(([k]) => !LAY.test(k)).sort());
        return [p.part.type, p.x, p.y, p.width, p.height, p.part.type === 'Text' ? words(p.part) : '', paint, own];
      });
    } catch (e) { at = [['STOP', String(e)]]; }
    const lines = { raw, at };
    await v.unmount();
    const seen = new WeakSet();
    const text = JSON.stringify(lines, (_k, x) => { if (typeof x === 'object' && x) { if (seen.has(x)) return 'again'; seen.add(x); } return typeof x === 'bigint' ? String(x) : x; });
    process.stdout.write(`\nDUMP|${name}|${width}x${height}|${gzipSync(Buffer.from(text)).toString('base64')}\n`);
  }
  flags.healthPages = false;
  jest.restoreAllMocks();
  jest.useRealTimers();
  Platform.OS = os;
});
