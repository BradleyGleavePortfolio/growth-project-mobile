/**
 * HEALTH-C-M (owner #ALM-E182): the Metric detail without a daily goal (Weight, Resting heart rate), Connected devices
 * with its sheet, and the Recovery tab's cards wear Style C. The look only: words, order and actions are held by the
 * older suites of these pages. Real navigator, so the status-bar band is the app's own.
 */
import React from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const mockSamples = jest.fn();
jest.mock('../../../../hooks/useWearableSamples', () => ({ useWearableSamples: (o: unknown) => mockSamples(o) }));
const mockConnections = jest.fn();
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useWearableConnections: () => mockConnections(),
  useLocalOnDeviceAuthorization: () => ({ data: undefined }),
  useDisconnectProvider: () => ({ mutate: jest.fn(), isPending: false, variables: undefined }),
  useStartOauth: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useInvalidateWearableConnections: () => jest.fn(),
}));
jest.mock('../../../../hooks/useConnectableCloudProviders', () => ({ useConnectableCloudProviders: () => new Set(['OURA', 'GARMIN']) }));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../../hooks/useWearablePreference', () => ({
  useWearablePreference: () => ({ mutate: jest.fn(), isPending: false }),
  useOptimisticPreferredProvider: () => null,
}));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));

import MetricDetailScreen from '../MetricDetailScreen';
import ConnectionsScreen from '../ConnectionsScreen';
import ConnectProviderSheet from '../ConnectProviderSheet';
import SleepRecoveryScreen from '../SleepRecoveryScreen';
import WearablesShell from '../WearablesShell';
import { featureFlags } from '../../../../config/featureFlags';
import { SleepConsistencyCard } from '../cards/SleepConsistencyCard';
import { RevolutGlowChart } from '../charts/RevolutGlowChart';
import { StatusBarBand } from '../../../../components/StatusBarBand';
import { colors, gold, layout, lightTokens, radius } from '../../../../theme/tokens';
import { testColors } from '../recoveryTestColors';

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

const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Before = () => <Text>Before</Text>;
async function open(name: 'Metric' | 'Connections' | 'Health', params?: object) {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: INSETS }}>
      <NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Before" component={Before} />
          <Stack.Screen name="Metric" component={MetricDetailScreen} />
          <Stack.Screen name="Connections" component={ConnectionsScreen} />
          <Stack.Screen name="Health" component={WearablesShell} />
        </Stack.Navigator>
      </NavigationContainer>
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

describe('Metric detail without a daily goal', () => {
  it.each([
    ['loaded', 'metric-detail', {}],
    ['loading', 'metric-detail-loading', { data: undefined, isLoading: true }],
    ['failed', 'metric-detail-error', { data: undefined, isError: true }],
    ['empty', 'metric-detail', { data: { series: [] } }],
  ])('%s: the title and Back stand on the green, which reaches the very top; the band goes back on leaving', async (_n, root, over) => {
    mockSamples.mockReturnValue(read({ data: series('BODY_WEIGHT_KG', 'kg', [81, 80]), ...over }));
    await open('Metric', WEIGHT);
    expect(screen.getByTestId(root)).toBeTruthy();
    const title = screen.getByRole('header', { name: 'Body weight' });
    expect(ground(title)).toBe(GREEN);
    expect(flat(title)).toMatchObject({ color: lightTokens.textOnAccent, fontFamily: 'CormorantGaramond_400Regular' });
    expect(ground(screen.getByTestId('metric-detail-back'))).toBe(GREEN);
    expect(flat(screen.getByTestId('health-bar-inset', { includeHiddenElements: true }))).toMatchObject({ height: INSETS.top, backgroundColor: GREEN });
    expect(flat(screen.getByTestId('metric-masthead'))).toMatchObject({
      backgroundColor: GREEN, paddingHorizontal: layout.gutter,
    });
    // Rounded where the green ends: on the masthead, or on the weight chart that carries it on.
    const foot = root === 'metric-detail' && screen.queryByTestId('metric-weight-chart') ? 'metric-weight-chart' : 'metric-masthead';
    expect(flat(screen.getByTestId(foot))).toMatchObject({ borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet });
    // A pull shows more green over the masthead, never the page.
    expect(flat(screen.getByTestId('metric-masthead-pull', { includeHiddenElements: true }))).toMatchObject({ backgroundColor: GREEN, height: 1000 });
    expect(band()).toBe(GREEN);
    await act(async () => { nav.goBack(); });
    expect(band()).toBe(lightTokens.bgPrimary);
  });

  it('heart rate: the number, its change and a leaf line stand on the green; no filled shape under the line', async () => {
    mockSamples.mockReturnValue(read({ data: series('RESTING_HEART_RATE_BPM', 'bpm', [61, 60, 59]) }));
    await open('Metric', HEART);
    const top = within(screen.getByTestId('metric-masthead'));
    const hero = all(screen.toJSON()).find((n) => /^Average, last 30 days: /.test(String(n.props.accessibilityLabel)));
    expect(flat(hero)).toMatchObject({ color: lightTokens.textOnAccent, fontSize: 44 });
    expect(flat(top.getByText(/^Down 3% from 1 Oct to 3 Oct$/)).color).toBe(lightTokens.textOnMastheadMuted);
    const chart = top.getByLabelText(/trend over the last 30 days$/);
    const paths = all(chart).filter((n) => typeof n.props.d === 'string');
    expect(paths.length).toBeGreaterThan(0);
    expect(JSON.stringify(paths.map((p) => p.props.stroke))).toContain(String(parseInt(`ff${lightTokens.data.leaf.slice(1)}`, 16)));
    expect(paths.every((p) => p.props.fill == null)).toBe(true);
    expect(flat(top.getByTestId('chart-latest-mark'))).toMatchObject({ backgroundColor: lightTokens.data.leaf, borderColor: lightTokens.textOnAccent });
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('weight: the Progress page chart in kilograms with Week and Month over the days already read, and no All', async () => {
    const today = Date.UTC(2026, 9, 14, 17);
    jest.spyOn(Date, 'now').mockReturnValue(today);
    mockSamples.mockClear();
    const values = Array.from({ length: 14 }, (_, i) => 82 - i * 0.1);
    mockSamples.mockReturnValue(read({ data: series('BODY_WEIGHT_KG', 'kg', values) }));
    await open('Metric', WEIGHT);
    expect(screen.getAllByRole('tab').map((t) => t.props.accessibilityLabel)).toEqual(['Week', 'Month']);
    expect(screen.getByRole('tab', { selected: true }).props.accessibilityLabel).toBe('Month');
    const chart = () => within(screen.getByTestId('metric-weight-chart'));
    expect(flat(screen.getByTestId('metric-weight-chart')).backgroundColor).toBe(GREEN);
    // 82 kg going down by 1.3 kg: the trend, a tenth of the way each day, in kilograms and never in pounds.
    expect(chart().getByText('Usual range')).toBeTruthy();
    expect(chart().getByText(/^Usual range today: 8[01]\.\d to 8[12]\.\d kg$/)).toBeTruthy();
    expect(screen.getByText('Down 2% from 1 Oct to 14 Oct')).toBeTruthy();
    expect(chart().getByLabelText(/^Weight trend for 30 days, now 81\.\d kg, Down 0\.\d kg\./)).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Week' }));
    expect(chart().getByLabelText(/^Weight trend this week/)).toBeTruthy();
    expect(screen.getByText('Down 1% from 8 Oct to 14 Oct')).toBeTruthy();
    // The number itself stays the latest reading, and no other days were asked for.
    expect(screen.getByLabelText('Latest reading, 14 Oct: 80.7 kg')).toBeTruthy();
    const windows = new Set(mockSamples.mock.calls.map(([o]) => JSON.stringify(o)));
    expect(windows.size).toBe(1);
    jest.restoreAllMocks();
  });

  it('recent days sit in a white card with the 24 pt margin, small words in graphite', async () => {
    await open('Metric', WEIGHT);
    const card = screen.getByTestId('metric-recent');
    expect(flat(card)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: radius.card });
    expect(flat(card.parent).paddingHorizontal).toBe(layout.gutter);
    expect(flat(within(card).getByText('Sat 3 Oct')).color).toBe(colors.graphite);
  });

  it('two sources: the source chips sit in a white card; one source: no empty card', async () => {
    mockSamples.mockReturnValue(read({ data: series('BODY_WEIGHT_KG', 'kg', [81, 80], ['APPLE_HEALTHKIT', 'OURA']) }));
    const two = await open('Metric', WEIGHT);
    expect(ground(screen.getByLabelText('Preferred data source'))).toBe(lightTokens.bgSurface);
    expect(flat(screen.getByText(/^Apple Health/)).color).toBe(colors.forest);
    await two.unmount();
    mockSamples.mockReturnValue(read({ data: series('BODY_WEIGHT_KG', 'kg', [81, 80]) }));
    await open('Metric', WEIGHT);
    expect(screen.queryByTestId('metric-sources')).toBeNull();
  });

  it('none: the words stand in the dashed place on the green, the forest button on the page', async () => {
    mockSamples.mockReturnValue(read({ data: { series: [] } }));
    await open('Metric', WEIGHT);
    const words = screen.getByText('No body weight yet');
    expect(ground(words)).toBe(GREEN);
    expect(flat(screen.getByTestId('metric-empty'))).toMatchObject({ borderStyle: 'dashed', borderRadius: radius.card });
    expect(flat(screen.getByLabelText('Connect a source'))).toMatchObject({ backgroundColor: lightTokens.accent, borderRadius: radius.button, minHeight: layout.buttonHeight });
  });

  it('failed: Try again is an outlined light button in the dashed place', async () => {
    const refetch = jest.fn(() => Promise.resolve());
    mockSamples.mockReturnValue(read({ isError: true, refetch }));
    await open('Metric', WEIGHT);
    expect(flat(screen.getByTestId('metric-detail-error-state'))).toMatchObject({ borderStyle: 'dashed' });
    const again = screen.getByTestId('metric-detail-error-state-retry');
    expect(flat(again)).toMatchObject({ borderWidth: 1, borderRadius: radius.button, minHeight: layout.touchMin });
    expect(ground(again)).toBe(GREEN);
    await fireEvent.press(again);
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('the coach side (a client in the route) wears the same page', async () => {
    await open('Metric', { ...WEIGHT, clientId: 'client-1' });
    expect(mockSamples).toHaveBeenLastCalledWith(expect.objectContaining({ clientId: 'client-1' }));
    expect(ground(screen.getByRole('header', { name: 'Body weight' }))).toBe(GREEN);
  });
});

describe('the shared chart', () => {
  const data = [3, 5, 4].map((value, i) => ({ value, label: String(i) }));
  const inks = async (props: object) => {
    const { toJSON, unmount } = await render(<RevolutGlowChart data={data} tone="warm" reduceMotion {...props} />);
    const json = JSON.stringify(toJSON());
    await unmount();
    return json;
  };
  const argb = (hex: string) => String(parseInt(`ff${hex.slice(1)}`, 16));
  it('stays forest where it is not asked for the green, and is leaf on it (line and bars)', async () => {
    for (const variant of ['line', 'bar']) {
      const light = await inks({ variant });
      expect(light).toContain(argb(colors.forest));
      expect(light).not.toContain(argb(lightTokens.data.leaf));
      const dark = await inks({ variant, onDark: true });
      expect(dark).toContain(argb(lightTokens.data.leaf));
      expect(dark).not.toContain(argb(colors.forest));
    }
  });
});

describe('Connected devices', () => {
  it.each([
    ['loaded', {}], ['loading', { data: undefined, isLoading: true }], ['failed', { data: undefined, isError: true }],
  ])('%s: the title, its line and Back stand on the green; the band goes back on leaving', async (_n, over) => {
    mockConnections.mockReturnValue(read({ data: [], ...over }));
    await open('Connections');
    expect(ground(screen.getByRole('header', { name: 'Connected devices' }))).toBe(GREEN);
    expect(flat(screen.getByText(/^Manage the apps/)).color).toBe(lightTokens.textOnMastheadMuted);
    expect(ground(screen.getByTestId('connections-top-back'))).toBe(GREEN);
    expect(band()).toBe(GREEN);
    await act(async () => { nav.goBack(); });
    expect(band()).toBe(lightTokens.bgPrimary);
  });

  it('rows sit in white cards; each row has a sage letter tile that readers skip and one outlined 44 pt button', async () => {
    await open('Connections');
    for (const id of ['connections-in-use', 'connections-available']) {
      const cards = all(screen.getByTestId(id)).filter((n) => flat(n).backgroundColor === lightTokens.bgSurface && flat(n).borderRadius === radius.card);
      expect(cards).toHaveLength(1);
    }
    for (const [name, letter, label] of [['OURA', 'O', 'Disconnect Oura'], ['GARMIN', 'G', 'Reconnect Garmin']]) {
      const line = within(screen.getByTestId(`connection-row-${name}`));
      expect(line.queryByText(letter)).toBeNull();
      const tile = line.getByText(letter, { includeHiddenElements: true });
      expect(ground(tile)).toBe(lightTokens.surface.sage);
      expect(flat(line.getByLabelText(label))).toMatchObject({
        borderWidth: 1, borderColor: lightTokens.accent, borderRadius: radius.button, minHeight: layout.touchMin,
      });
    }
  });

  it('the pull spinner is light on the green', async () => {
    await open('Connections');
    const control = screen.getByTestId('connections-scroll').props.refreshControl as { props: { tintColor: string } };
    expect(control.props.tintColor).toBe(lightTokens.textOnAccent);
  });

  it('the sheet: 24 pt top corners, the forest 54 pt button, an outlined second one', async () => {
    await render(<ConnectProviderSheet provider="OURA" visible onClose={jest.fn()} onConnected={jest.fn()} />);
    const go = flat(screen.getByLabelText('Continue connecting Oura'));
    expect(go).toMatchObject({ backgroundColor: colors.forest, borderRadius: radius.button, minHeight: layout.buttonHeight });
    expect(flat(screen.getByLabelText('Cancel'))).toMatchObject({ borderWidth: 1, borderColor: colors.forest, borderRadius: radius.button, minHeight: layout.buttonHeight });
    expect(all(screen.toJSON()).some((n) => flat(n).borderTopLeftRadius === radius.sheet && flat(n).backgroundColor === lightTokens.bgPrimary)).toBe(true);
    expect(ground(screen.getByText('O', { includeHiddenElements: true }))).toBe(lightTokens.surface.sage);
  });
});

describe('Recovery tab cards', () => {
  const night = { start_at: '2026-05-01T22:00:00Z', end_at: '2026-05-02T06:00:00Z', provider: 'OURA' };
  const one = (metric: string, value: number) => ({ metric, unit: '', provider_used: 'OURA', sample_count: 1, samples: [{ ...night, value }] });
  const tab = () => render(
    <NavigationContainer><Stack.Navigator><Stack.Screen name="Health" component={SleepRecoveryScreen as React.ComponentType} /></Stack.Navigator></NavigationContainer>,
  );

  it('are white with the 24 pt margin, Inter words in ink and graphite, and a gold edge on the sleep line', async () => {
    mockSamples.mockReturnValue(read({ data: { series: [one('SLEEP_TOTAL_MIN', 380), one('SLEEP_DEEP_MIN', 90), one('HRV_MS', 61)] } }));
    await tab();
    for (const id of ['sleep-stages-card', 'hrv-trend-card', 'sleep-consistency-card', 'phantom-calm-banner']) {
      expect(flat(screen.getByTestId(id))).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: radius.card });
    }
    expect(flat(screen.getByTestId('hrv-copy')).fontFamily).toBe('Inter_400Regular');
    expect(flat(screen.getByText('Bedtime window')).color).toBe(colors.graphite);
    expect(flat(screen.getByTestId('consistency-bedtime')).color).toBe(testColors.textPrimary);
    expect(all(screen.getByTestId('phantom-calm-banner')).some((n) => flat(n).width === 3 && flat(n).backgroundColor === gold[500])).toBe(true);
    let gutter: unknown;
    for (let at: Host | null | undefined = screen.getByTestId('hrv-trend-card'); at && !gutter; at = at.parent) gutter = flat({ props: { style: at.props.contentContainerStyle } }).paddingHorizontal;
    expect(gutter).toBe(layout.gutter);
  });

  it('the built green top of Health and sleep reaches the very top of the phone, and the band goes back on leaving', async () => {
    const flags = featureFlags as { healthPages: boolean };
    const was = flags.healthPages;
    flags.healthPages = true;
    try {
      mockSamples.mockReturnValue(read({ data: { series: [one('SLEEP_TOTAL_MIN', 380)] } }));
      await open('Health', { bucket: 'recovery' });
      expect(ground(screen.getByRole('header', { name: 'Health and sleep' }))).toBe(GREEN);
      expect(band()).toBe(GREEN);
      await act(async () => { nav.goBack(); });
      await waitFor(() => expect(band()).not.toBe(GREEN));
    } finally { flags.healthPages = was; }
  });

  it('with no data the one button is forest', async () => {
    mockSamples.mockReturnValue(read({ data: { series: [] } }));
    await tab();
    expect(flat(screen.getByTestId('sleep-recovery-empty-cta'))).toMatchObject({ backgroundColor: colors.forest, minHeight: layout.buttonHeight });
    expect(flat(screen.getByText(/^Connect a tracker to see/)).fontFamily).toBe('CormorantGaramond_500Medium');
  });

  it('the same card on the coach page keeps its own look', async () => {
    await render(<View><SleepConsistencyCard consistency={{ nights: 3, bedtimeSpreadMin: 40, wakeSpreadMin: 30 }} colors={testColors} /></View>);
    expect(flat(screen.getByTestId('sleep-consistency-card')).backgroundColor).toBe(testColors.surface);
    expect(flat(screen.getByText('Bedtime window'))).toMatchObject({ color: testColors.textSecondary, fontSize: 12 });
  });
});

/**
 * The phone's largest text (200 percent) on a 320 wide phone: inside a card 240 pt are left. A word that gets less room than
 * it needs breaks between two letters, so the pieces of a row stand one under the other. At 100 and 130 percent the
 * rows are as drawn.
 */
describe('the largest text size', () => {
  const CARD = 320 - 2 * layout.gutter - 2 * 16;
  const at = (fontScale: number) => Dimensions.set({ window: { width: 320, height: 693, scale: 2, fontScale } });
  const was = Dimensions.get('window');
  afterEach(() => { Dimensions.set({ window: was }); });
  /** The pieces that share a row, and whether they fit beside each other at their least width. */
  const beside = (piece: unknown) => {
    const line = (piece as Host).parent;
    const gap = Number(flat(line).columnGap ?? flat(line).gap ?? 0);
    const least = Number(flat(piece).minWidth ?? 0);
    return { wraps: flat(line).flexWrap === 'wrap', least, gap };
  };
  const night = { start_at: '2026-05-01T22:00:00Z', end_at: '2026-05-02T06:00:00Z', provider: 'OURA' };
  const one = (metric: string, value: number) => ({ metric, unit: '', provider_used: 'OURA', sample_count: 1, samples: [{ ...night, value }] });

  it.each([[1, true], [1.3, true], [2, false]])('Recovery at %f: two numbers of a card stand side by side: %s', async (scale, side) => {
    at(scale);
    mockSamples.mockReturnValue(read({ data: { series: [one('SLEEP_TOTAL_MIN', 380), one('RESPIRATORY_RATE_BRPM', 14.6), one('SPO2_PCT', 97)] } }));
    await render(
      <NavigationContainer><Stack.Navigator><Stack.Screen name="Health" component={SleepRecoveryScreen as React.ComponentType} /></Stack.Navigator></NavigationContainer>,
    );
    await fireEvent.press(screen.getByTestId('sleep-recovery-more-toggle'));
    for (const id of ['consistency-bedtime', 'consistency-wake', 'respiration-rate', 'respiration-spo2']) {
      const { wraps, least, gap } = beside(screen.getByTestId(id).parent);
      expect(wraps).toBe(true);
      expect(2 * least + gap <= CARD).toBe(side);
    }
  });

  it('the coach page keeps its two columns', async () => {
    at(2);
    await render(<View><SleepConsistencyCard consistency={{ nights: 3, bedtimeSpreadMin: 40, wakeSpreadMin: 30 }} colors={testColors} /></View>);
    expect(beside(screen.getByTestId('consistency-bedtime').parent)).toEqual({ wraps: false, least: 0, gap: 24 });
  });

  it.each([[1, true], [1.3, true], [2, false]])('the Starter goal row at %f: words and number side by side: %s', async (scale, side) => {
    at(scale);
    mockSamples.mockReturnValue(read({ data: series('STEPS', 'count', [6000, 4000]) }));
    await open('Metric', { metric: 'STEPS', bucket: 'HEALTH_FITNESS', clientId: 'client-1' });
    const { wraps, least, gap } = beside(screen.getByText('Starter goal').parent);
    // "5,000 steps" at 16 pt is 91 wide in Inter Medium.
    expect(wraps).toBe(true);
    expect(least + gap + 91 * scale <= CARD).toBe(side);
    expect(flat(screen.getByText('Fri 2 Oct').parent).flexWrap).toBe('wrap');
  });

  it('a source chip never grows past its card: its words go to a second line', async () => {
    mockSamples.mockReturnValue(read({ data: series('BODY_WEIGHT_KG', 'kg', [81, 80], ['APPLE_HEALTHKIT', 'OURA']) }));
    await open('Metric', WEIGHT);
    expect(flat(screen.getByRole('radio', { name: 'Apple Health' })).maxWidth).toBe('100%');
    expect(flat(screen.getByText(/^Apple Health/)).flexShrink).toBe(1);
  });

  it('a button label on two lines is centred', async () => {
    mockSamples.mockReturnValue(read({ data: { series: [] } }));
    const empty = await render(
      <NavigationContainer><Stack.Navigator><Stack.Screen name="Health" component={SleepRecoveryScreen as React.ComponentType} /></Stack.Navigator></NavigationContainer>,
    );
    expect(flat(within(screen.getByTestId('sleep-recovery-empty-cta')).getByText(/./)).textAlign).toBe('center');
    await empty.unmount();
  });
});
