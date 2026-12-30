/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * ONE-WEIGHT-M: what Body weight on Health promised a client before, on the page the client has now (BodyWeightPage). Each
 * describe names the file its cases come from; those files go on with the old page, which a coach still opens. The real page,
 * navigator, chart, reads and unit; only the server is a model. The phone stands in Los Angeles. The card Body of Health and sleep
 * is here too, where the case is about both.
 */
jest.mock('../../../../components/progress/WeighInRows', () => jest.requireActual('../../../../components/progress/zy02'));
import React from 'react';
import { AccessibilityInfo, AppState, Dimensions, Platform, StyleSheet, Text } from 'react-native';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';

jest.mock('../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientProgressV2: true, offlineFoodInDay: true, healthPages: true } };
});
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => ({ id: 'u1' }) }));
let mockUnit = 'lb';
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: 'c1', profile: { weight_unit: mockUnit } }) }));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'c1', name: 'Kim Vance', timezone: null }] }) }));
jest.mock('../../../../hooks/useWearableConnections', () => ({ useWearableConnections: () => ({ data: [], refetch: jest.fn() }) }));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));

import api from '../../../../services/api';
import MetricDetailScreen from '../MetricDetailScreen';
import HealthFitnessTab from '../HealthFitnessTab';
import { StatusBarBand } from '../../../../components/StatusBarBand';
import { colors, layout, lightTokens, radius } from '../../../../theme/tokens';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';

const GREEN = lightTokens.surface.masthead;
const INSETS = { top: 47, bottom: 34, left: 0, right: 0 };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// ── The server ──
type Reading = { at: number; kg: number; provider?: string };
let scale: Reading[] = [];
let typed: { id: string; date: string; weight_lbs: number }[] = [];
let asked: string[] = [];
let down = false;
let hold: Promise<void> | null = null;
api.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
  const [method, url] = [String(config.method).toUpperCase(), String(config.url)];
  const p = (config.params ?? {}) as Record<string, string>;
  const answer = (data: unknown) => ({ status: 200, data, statusText: '', headers: {}, config });
  asked.push(`${method} ${url}`);
  await hold;
  if (down || method === 'PUT') throw new AxiosError('Network Error', 'ERR_NETWORK', config, {});
  if (url.startsWith('/v1/wearables/samples')) {
    const seen = scale.filter((r) => r.at > Date.parse(p.from) && r.at < Date.parse(p.to));
    return answer({ version: 1, user_id: 'u1', bucket: p.bucket, window: { from: p.from, to: p.to }, freshness: { providers: [] },
      series: seen.length ? [{ metric: 'BODY_WEIGHT_KG', unit: 'kg', provider_used: null, sample_count: seen.length,
        samples: seen.map((r) => ({ start_at: new Date(r.at).toISOString(), end_at: new Date(r.at).toISOString(), value: r.kg, provider: r.provider ?? 'APPLE_HEALTHKIT' })) }] : [] });
  }
  if (method === 'POST') {
    const row = { id: 'new', ...JSON.parse(config.data) };
    typed.push(row);
    return answer(row);
  }
  if (url.startsWith('/weight')) return answer({ logs: typed.map((r) => ({ ...r, date: `${r.date}T00:00:00.000Z` })) });
  return answer([]);
}) as never;

// ── The phone ──
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const Before = () => <Text>Before</Text>;
const Connections = () => <Text>The devices</Text>;
let front: ((state: string) => void)[] = [];
const wait = (ms = 60) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
async function open(page: 'Metric' | 'Tab' = 'Metric') {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={cache}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: INSETS }}>
        <NavigationContainer ref={nav}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Before" component={Before} />
            <Stack.Screen name="Metric" component={MetricDetailScreen as React.ComponentType} />
            <Stack.Screen name="Tab" component={HealthFitnessTab} />
            <Stack.Screen name="Connections" component={Connections} />
          </Stack.Navigator>
        </NavigationContainer>
        <StatusBarBand />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
  await act(async () => { nav.navigate(page, page === 'Tab' ? undefined : { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' }); });
  await wait();
  return view;
}
const toFront = async () => { await act(async () => { front.forEach((f) => f('active')); }); await wait(); };
const awayAndBack = async (between: () => void) => { await act(async () => { nav.navigate('Connections'); }); between(); await act(async () => { nav.goBack(); }); await wait(); };
const pull = async () => {
  await act(async () => { screen.container.queryAll((n) => n.props.refreshControl != null).at(-1)?.props.refreshControl.props.onRefresh(); });
  await wait();
};
const press = async (name: string | RegExp, role: 'button' | 'tab' | 'radio' = 'button') => { await fireEvent.press(screen.getByRole(role, { name })); await wait(); };
const set = (at: number) => jest.setSystemTime(at);

type Host = { type?: unknown; props: Record<string, unknown>; children?: unknown[] | null; parent?: Host | null };
const flat = (n: unknown) => (StyleSheet.flatten((n as Host).props.style as never) ?? {}) as Record<string, unknown>;
/** The fill a node stands on: its own or its nearest painted ancestor's. */
const ground = (n: unknown): unknown => {
  for (let at = n as Host | null | undefined; at; at = at.parent) if (flat(at).backgroundColor) return flat(at).backgroundColor;
  return undefined;
};
const band = () => flat(screen.getByTestId('status-bar-band')).backgroundColor;
/** Every text of the page, each as it stands; one that is drawn in the chart is a `content`. */
const texts = (n: unknown = screen.container): string[] => {
  const { type, props, children } = n as Host;
  const own = (children ?? []).filter((c): c is string => typeof c === 'string');
  return [...(typeof props.content === 'string' ? [props.content] : []), ...(type === 'Text' && own.length ? [own.join('')] : []),
    ...(children ?? []).flatMap((c) => (typeof c === 'string' ? [] : texts(c)))];
};
/** What is told at once: an alert that is a live region. */
const told = () => (screen.container.queryAll((n) => n.props.accessibilityRole === 'alert' && n.props.accessibilityLiveRegion === 'polite'));
/** The dates the chart writes: "Dec 22" as a text of its own. A row's date has its weekday: "Tue, Dec 22". */
const dates = (month = 'Dec') => [...new Set(texts().filter((t) => new RegExp(`^${month} \\d+$`).test(t)))];
const rows = () => texts(screen.getByTestId('progress-weigh-ins'));
/** What the chart says of its period, and the sentence under the number: "Down 1.3 lb". */
const drawn = () => /, ((?:Down|Up) [\d.]+ lb|Steady)\./.exec(String(screen.getByLabelText(/^Weight trend /).props.accessibilityLabel))?.[1];
const said = () => /^((?:Down|Up) [\d.]+ lb|Steady) (?:in 30 days|this week)\.$/.exec(texts().find((t) => /(in 30 days|this week)\.$/.test(t)) ?? '')?.[1];

/** Seven in the morning in Los Angeles, on a day given as UTC midnight. */
const morning = (day: number) => day + 15 * HOUR;
const DEC22 = Date.UTC(2026, 11, 22);
/** The two ways a weight comes here; `days` are UTC midnights. */
const FROM: Record<string, (days: number[], kg?: (i: number) => number) => void> = {
  'from Apple Health': (days, kg = () => 82) => { scale = days.map((d, i) => ({ at: morning(d), kg: kg(i) })); },
  'typed in TGP': (days, kg = () => 82) => { typed = days.map((d, i) => ({ id: `t${i}`, date: new Date(d).toISOString().slice(0, 10), weight_lbs: kg(i) / 0.45359237 })); },
};
/** Ten mornings, the last one `ago` days before Tuesday 22 December. */
const tenDays = (ago: number) => Array.from({ length: 10 }, (_, i) => DEC22 - (9 - i + ago) * DAY);

const was = Dimensions.get('window');
const os = Platform.OS;
beforeEach(async () => {
  jest.useFakeTimers({ now: Date.UTC(2026, 9, 14, 19), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  await AsyncStorage.clear();
  [scale, typed, asked, down, hold, mockUnit, front] = [[], [], [], false, null, 'lb', []];
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, to) => { front.push(to as never); return { remove: () => { front = front.filter((f) => f !== to); } } as never; });
});
afterEach(async () => { await cleanup(); Dimensions.set({ window: was }); Platform.OS = os; jest.restoreAllMocks(); jest.useRealTimers(); });

const OCTOBER = (n: number, step = 0.1) => Array.from({ length: n }, (_, i): Reading => ({ at: morning(Date.UTC(2026, 9, 14) - (n - 1 - i) * DAY), kg: 82 - i * step }));

describe('the look of the page (healthStyleC.test.tsx)', () => {
  it.each<[string, () => void]>([
    ['loaded', () => { scale = OCTOBER(3); }],
    ['loading', () => { hold = new Promise(() => undefined); }],
    ['failed', () => { down = true; }],
    ['empty', () => undefined],
  ])('%s: the title and Back stand on the green, which reaches the very top; the band goes back on leaving', async (state, now) => {
    now();
    await open();
    expect(['progress-weight-chart', 'progress-loading', 'progress-failed', 'metric-connect'].filter((id) => screen.queryByTestId(id)))
      .toEqual([{ loaded: 'progress-weight-chart', loading: 'progress-loading', failed: 'progress-failed', empty: 'metric-connect' }[state]]);
    const title = screen.getByRole('header', { name: 'Body weight' });
    expect(ground(title)).toBe(GREEN);
    expect(flat(title)).toMatchObject({ color: lightTokens.textOnAccent, fontFamily: 'CormorantGaramond_400Regular' });
    expect(ground(screen.getByTestId('metric-detail-back'))).toBe(GREEN);
    expect(flat(screen.getByTestId('health-bar-inset', { includeHiddenElements: true }))).toMatchObject({ height: INSETS.top, backgroundColor: GREEN });
    expect(flat(screen.getByTestId('metric-masthead'))).toMatchObject({ backgroundColor: GREEN, paddingHorizontal: layout.gutter });
    // Rounded where the green ends: on the masthead, or on the chart that carries it on.
    const foot = state === 'loaded' ? 'progress-weight-chart' : 'metric-masthead';
    expect(flat(screen.getByTestId(foot))).toMatchObject({ borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet });
    // A pull shows more green over the masthead, never the page.
    expect(flat(screen.getByTestId('metric-masthead-pull', { includeHiddenElements: true }))).toMatchObject({ backgroundColor: GREEN, height: 1000 });
    expect(band()).toBe(GREEN);
    // Log weight is there in every state.
    expect(ground(screen.getByRole('button', { name: 'Log weight' }))).toBe(GREEN);
    await act(async () => { nav.goBack(); });
    expect(band()).toBe(lightTokens.bgPrimary);
  });

  it('loading is told to a screen reader too, and no number is said yet', async () => {
    let answer: () => void = () => undefined;
    hold = new Promise((r) => { answer = r; });
    scale = OCTOBER(3);
    await open();
    expect(screen.getByLabelText('Loading body weight').props.accessible).toBe(true);
    expect(texts().join(' ')).not.toMatch(/\d|No weigh-ins/);
    await act(async () => { answer(); });
    await wait();
    expect(screen.queryByLabelText('Loading body weight')).toBeNull();
    expect(rows()).toContain('Wed, Oct 14');
  });

  it('the chart is in pounds, with Week and Month over the days already read; the sentence says what the chart draws', async () => {
    scale = OCTOBER(14);
    await open();
    expect(screen.getAllByRole('tab').map((t) => t.props.accessibilityLabel)).toEqual(['Week', 'Month', 'All']);
    expect(screen.getByRole('tab', { selected: true }).props.accessibilityLabel).toBe('Month');
    const chart = () => within(screen.getByTestId('progress-weight-chart'));
    expect(flat(screen.getByTestId('progress-weight-chart')).backgroundColor).toBe(GREEN);
    // 82 kg going down by 1.3 kg: the trend, a tenth of the way each day, in pounds (180.8 to 177.9) and never in kilograms.
    expect(chart().getByText('Usual range')).toBeTruthy();
    expect(chart().getByText(/^Usual range today: 17\d\.\d to 18\d\.\d lb$/)).toBeTruthy();
    expect(chart().getByLabelText(/^Weight trend for 30 days, now 179\.\d lb, Down 1\.\d lb\./)).toBeTruthy();
    expect(said()).toBe(drawn());
    const before = asked.length;
    await press('Week', 'tab');
    expect(chart().getByLabelText(/^Weight trend this week/)).toBeTruthy();
    expect(said()).toBe(drawn());
    // The newest weigh-in stands on top of the list, and no other days were asked for.
    expect(rows().slice(0, 2)).toEqual(['Wed, Oct 14', 'Apple Health']);
    expect(screen.getByLabelText('October 14, 177.9 pounds, Apple Health').props.accessible).toBe(true); // one stop, and no button
    expect(asked.length).toBe(before);
  });

  it('the weigh-ins have the 24 pt margin, and their small words are read on the page colour', async () => {
    scale = OCTOBER(3);
    await open();
    expect(flat(screen.getByTestId('progress-recent').parent).paddingHorizontal).toBe(layout.gutter);
    expect([lightTokens.textMuted, colors.graphite]).toContain(flat(screen.getAllByText('Apple Health')[0]).color);
  });

  it('two sources: the source chips sit in a white card; one source: no empty card', async () => {
    scale = OCTOBER(2).map((r, i) => ({ ...r, provider: ['OURA', 'APPLE_HEALTHKIT'][i] }));
    const two = await open();
    expect(ground(screen.getByLabelText('Preferred data source'))).toBe(lightTokens.bgSurface);
    expect(flat(screen.getByText(/^Apple Health · auto/)).color).toBe(colors.forest);
    await two.unmount();
    scale = OCTOBER(2);
    await open();
    expect(screen.queryByTestId('metric-sources')).toBeNull();
  });

  it('a source that could not be chosen is told, and the words go when they are dismissed', async () => {
    scale = OCTOBER(2).map((r, i) => ({ ...r, provider: ['OURA', 'APPLE_HEALTHKIT'][i] }));
    await open();
    await press('Oura', 'radio');
    expect(told()).toHaveLength(1);
    expect(within(told()[0]).getByText(/^Couldn't update preferred source/)).toBeTruthy();
    await press('Dismiss');
    expect(told()).toEqual([]);
  });

  it('none: the words stand on the green, and the way to a source on the page', async () => {
    await open();
    expect(ground(screen.getByText('No weigh-ins yet. The first one sets the starting point.'))).toBe(GREEN);
    expect(ground(screen.getByTestId('metric-connect'))).not.toBe(GREEN);
    await press(/^Connect a source/);
    expect(screen.getByText('The devices')).toBeTruthy();
  });

  it('failed: it is told to a screen reader; Try again is an outlined light button in the dashed place and reads again', async () => {
    [down, scale] = [true, OCTOBER(3)];
    await open();
    expect(told()).toHaveLength(1);
    const place = told()[0];
    expect(flat(place)).toMatchObject({ borderStyle: 'dashed', borderRadius: radius.card });
    expect(within(place).getByText('The weight chart did not load. Pull down to try again.')).toBeTruthy();
    const again = within(place).getByRole('button', { name: 'Try again' });
    expect(flat(again)).toMatchObject({ borderWidth: 1, borderRadius: radius.button, minHeight: layout.touchMin });
    expect(ground(again)).toBe(GREEN);
    [down, asked] = [false, []];
    await press('Try again');
    expect(asked).toEqual(expect.arrayContaining([expect.stringMatching(/^GET \/weight\/history/), 'GET /v1/wearables/samples']));
    expect(rows()).toContain('Wed, Oct 14');
    expect(told()).toEqual([]);
  });

  it('the largest text size: a source chip never grows past its card: its words go to a second line', async () => {
    Dimensions.set({ window: { width: 320, height: 693, scale: 2, fontScale: 2 } });
    scale = OCTOBER(2).map((r, i) => ({ ...r, provider: ['OURA', 'APPLE_HEALTHKIT'][i] }));
    await open();
    expect(flat(screen.getByRole('radio', { name: 'Apple Health' })).maxWidth).toBe('100%');
    expect(flat(screen.getByText(/^Apple Health · auto/)).flexShrink).toBe(1);
  });
});

describe('Log weight beside "Since September 30", in large letters', () => {
  it.each([[320, 1], [360, 1], [360, 1.3], [393, 1], [393, 1.3], [412, 1.3], [320, 2], [360, 2], [393, 2], [412, 2], [360, 2.35]])('%i wide, text at %f: no word breaks, and the button is whole', async (width, fontScale) => {
    Dimensions.set({ window: { width, height: 800, scale: 2, fontScale } });
    set(Date.UTC(2026, 9, 14, 19));
    scale = [{ at: morning(Date.UTC(2026, 8, 30)), kg: 82 }, ...OCTOBER(2)];
    await open();
    const label = screen.getByText('Since September 30') as unknown as Host;
    const all = onPhone([label.parent as unknown as Part], { width: width - 2 * layout.gutter, height: 800, fontScale });
    const button = all.find((a) => a.part.props.accessibilityLabel === 'Log weight')!;
    const words = all.find((a) => (a.part as unknown) === label)!;
    expect(button.x + button.width).toBeLessThanOrEqual(width - 2 * layout.gutter);
    expect(words.width).toBeGreaterThanOrEqual(83.4 * fontScale); // "SEPTEMBER"
    // At the usual sizes they stand side by side, as before; in very large letters the button goes under the words.
    expect(button.y > words.y + words.height).toBe(fontScale >= 2);
  });
});

describe('where to change a weight of Apple Health (appleWeightsLine.test.tsx; the other cases are 3 of oneWeight.test.tsx)', () => {
  const words = () => texts().filter((t) => /open the Health app/.test(t));
  it('one line, once, as plain text', async () => {
    scale = OCTOBER(5);
    await open();
    expect(words()).toEqual(['These weights come from Apple Health. To change or remove one, open the Health app.']);
    const line = screen.getByText(/open the Health app/);
    expect([line.props.accessibilityRole, line.props.onPress]).toEqual([undefined, undefined]);
  });
  it('two sources: the line is of the rows that are marked', async () => {
    scale = OCTOBER(4).map((r, i) => ({ ...r, provider: i % 2 ? 'OURA' : 'APPLE_HEALTHKIT' }));
    await open();
    expect(rows().filter((t) => /^(Apple Health|Oura)$/.test(t))).toEqual(['Oura', 'Apple Health', 'Oura', 'Apple Health']);
    expect(words()).toEqual(['The weights marked Apple Health come from there. To change or remove one, open the Health app.']);
  });
  it('no weight yet: no such line', async () => {
    await open();
    expect(words()).toEqual([]);
  });
});

describe("a person in the United States reads pounds (usUnits.test.tsx)", () => {
  it('80.19513 kg is 176.8 lb in its row, in the spoken words and on a picked day', async () => {
    scale = [81.6466266, 81, 80.19513].map((kg, i) => ({ at: morning(Date.UTC(2026, 9, 12 + i)), kg }));
    await open();
    expect(screen.getByLabelText('October 14, 176.8 pounds, Apple Health')).toBeTruthy();
    expect(screen.getByLabelText('October 12, 180.0 pounds, Apple Health')).toBeTruthy();
    expect(within(screen.getByLabelText('October 14, 176.8 pounds, Apple Health')).getByText(/^176\.8/)).toBeTruthy();
    // The day before today, picked on the chart, then today.
    const chart = screen.getByRole('adjustable');
    for (const actionName of ['decrement', 'increment']) await act(async () => { fireEvent(chart, 'accessibilityAction', { nativeEvent: { actionName } }); });
    expect(within(screen.getByTestId('weight-touch-chip')).getByText(/^Oct 14, Trend 1\d\d\.\d, Weigh-in 176\.8 lb\.$/)).toBeTruthy();
    expect(texts().join(' ')).not.toMatch(/\bkg\b|kilogram/i);
  });
  it('the chart says lb in Usual range today and in its spoken words, over numbers in pounds', async () => {
    scale = OCTOBER(14, 0.2);
    await open();
    const chart = within(screen.getByTestId('progress-weight-chart'));
    expect(chart.getByText(/^Usual range today: 1\d\d\.\d to 1\d\d\.\d lb$/)).toBeTruthy();
    expect(chart.getByLabelText(/^Weight trend/).props.accessibilityLabel)
      .toMatch(/^Weight trend for 30 days, now 1\d\d\.\d lb, Down \d\.\d lb\. Usual range today: 1\d\d\.\d to 1\d\d\.\d lb\.$/);
    // The numbers at the side of the chart: 82 kg is 180.8 lb.
    const sides = texts(screen.getByTestId('progress-weight-chart')).filter((t) => /^\d{2,3}$/.test(t)).map(Number);
    expect(sides.length).toBeGreaterThan(1);
    expect(sides.every((n) => n > 165 && n < 190)).toBe(true);
  });
});

describe.each(Object.keys(FROM))('the chart ends today, by the phone; weights %s (weightChartEndsToday.test.tsx)', (how) => {
  const weigh = FROM[how];

  it.each([['noon', '2026-10-14T19:00:00Z'], ['half past six in the evening', '2026-10-15T01:30:00Z']])('October 14, %s: the scale ends on October 14', async (_name, iso) => {
    set(Date.parse(iso));
    weigh([2, 6, 9, 12, 14].map((d) => Date.UTC(2026, 9, d)), (i) => 81.2 - i * 0.4);
    await open();
    expect(rows()[0]).toBe('Wed, Oct 14');
    expect(dates('Oct')).toEqual(['Oct 2', 'Oct 14']);
  });

  it.each([
    ['noon', Date.UTC(2026, 11, 22, 20), 22],
    ['4:05 in the afternoon, when the day of the server has turned', Date.UTC(2026, 11, 23, 0, 5), 22],
    ['half past six in the evening', Date.UTC(2026, 11, 23, 2, 30), 22],
    ['one minute before midnight', Date.UTC(2026, 11, 23, 7, 59), 22],
    ['one minute after midnight', Date.UTC(2026, 11, 23, 8, 1), 23],
  ])('%s: Month and Week both end on that day', async (_name, at, today) => {
    set(at);
    expect(new Date().getDate()).toBe(today);
    weigh(tenDays(0), (i) => 83 - i * 0.1);
    await open();
    expect(dates()).toEqual(['Dec 13', `Dec ${today}`]);
    expect(said()).toBe(drawn());
    await press('Week', 'tab');
    // Seven days with today: none is lost at the start and none is added at the end; the sentence is of the same week.
    expect(dates()).toEqual([`Dec ${today - 6}`, `Dec ${today}`]);
    expect(said()).toBe(drawn());
  });

  it('two days without a weigh-in are not yet a gap in the evening; three are one at any hour of that day', async () => {
    for (const [ago, at] of [[2, Date.UTC(2026, 11, 23, 3)], [3, Date.UTC(2026, 11, 22, 20)], [3, Date.UTC(2026, 11, 23, 3)]]) {
      set(at);
      weigh(tenDays(ago));
      const page = await open();
      expect(texts().filter((t) => /^No weigh-ins since/.test(t))).toEqual(ago === 3 ? ['No weigh-ins since Dec 19. Your trend is kept where it was.'] : []);
      await page.unmount();
    }
  });

  it('left open over midnight the chart stays on the day it was read, with no false gap; read again it ends on the new day', async () => {
    set(Date.UTC(2026, 11, 23, 7, 58));
    weigh(tenDays(2));
    const page = await open();
    expect(dates()).toEqual(['Dec 11', 'Dec 22']);
    set(Date.UTC(2026, 11, 23, 8, 10));
    await press('Week', 'tab');
    await press('Month', 'tab');
    expect(dates()).toEqual(['Dec 11', 'Dec 22']);
    expect(texts().filter((t) => /^No weigh-ins since/.test(t))).toEqual([]);
    // The app comes back to the front on the new day: both are read again.
    asked = [];
    await toFront();
    expect(asked).toEqual(expect.arrayContaining([expect.stringMatching(/^GET \/weight\/history/), 'GET /v1/wearables/samples']));
    expect(dates()).toEqual(['Dec 11', 'Dec 23']);
    await page.unmount();
    await open();
    expect(dates()).toEqual(['Dec 11', 'Dec 23']);
  });

  it('Month starts on the day the chart starts, for a person who weighs in at seven every day and opens it at six', async () => {
    set(Date.UTC(2026, 11, 22, 14));
    // Today's weigh-in is not there yet; the one of 22 November is a day too old.
    weigh(Array.from({ length: 30 }, (_, i) => DEC22 - (30 - i) * DAY), (i) => 85 - i * 0.1);
    await open();
    expect(dates('Nov')[0]).toBe('Nov 23');
    expect(dates()).toContain('Dec 22');
    expect(said()).toBe(drawn());
  });

  it('one weigh-in is the starting point, with no change under it', async () => {
    set(Date.UTC(2026, 11, 22, 20));
    weigh([Date.UTC(2026, 11, 20)]);
    await open();
    expect(screen.getByLabelText('First weigh-in, 180.8 lb, Dec 20. This is your starting point.')).toBeTruthy();
    expect(said()).toBeUndefined();
  });

  it('New York, five past seven in the evening: the chart ends today', async () => {
    const Native = Intl.DateTimeFormat;
    jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(((l?: string, o?: Intl.DateTimeFormatOptions) =>
      new Native(l, { ...o, timeZone: o?.timeZone ?? 'America/New_York' })) as never);
    set(Date.UTC(2026, 11, 23, 0, 5));
    weigh(tenDays(0));
    await open();
    expect(dates()).toEqual(['Dec 13', 'Dec 22']);
  });
});

it('a reading of the evening, which the server files under the next day, is of this day: no tomorrow in the list or in the chart', async () => {
  set(Date.UTC(2026, 11, 23, 3, 30)); // half past seven in the evening on 22 December
  FROM['from Apple Health'](tenDays(1), (i) => 83 - i * 0.3);
  scale.push({ at: Date.UTC(2026, 11, 23, 3), kg: 80 });
  await open();
  expect(rows()[0]).toBe('Tue, Dec 22');
  await press('Week', 'tab');
  expect(dates()).toEqual(['Dec 16', 'Dec 22']);
  expect(said()).toBe(drawn());
  expect(texts().join(' ')).not.toMatch(/Dec 23/);
});

describe.each(['Metric', 'Tab'] as const)('a weigh-in that comes while the page is open (weighInNow.test.tsx): %s', (page) => {
  /** Left open since 7:05 on 22 December with ten mornings; at 8:05 the client steps on a scale that sends its weights by the cloud. */
  const OLD = /^178\.8/;
  const NEW = /^174\.8/;
  const AT = (hour: number, minute: number) => Date.UTC(2026, 11, 22, hour + 8, minute);
  const newest = () => texts().filter((t) => OLD.test(t) || NEW.test(t))[0];
  const weighIn = () => { set(AT(8, 10)); scale.push({ at: AT(8, 5), kg: 79.3, provider: 'WITHINGS' }); };
  beforeEach(async () => {
    set(AT(7, 5));
    FROM['from Apple Health'](Array.from({ length: 10 }, (_, i) => DEC22 - (10 - i) * DAY), (i) => 82 - i / 10);
    await open(page);
    expect(newest()).toMatch(OLD);
  });

  // The clock goes on and no timer runs: a phone stops them while the app is away.
  it.each<[string, () => Promise<void>]>([
    ['the client comes back from another page', () => awayAndBack(weighIn)],
    ['the app comes to the front', async () => { weighIn(); await toFront(); }],
    ['a pull to refresh', async () => { weighIn(); await pull(); }],
  ])('%s: it is there', async (_name, back) => {
    await back();
    expect(newest()).toMatch(NEW);
  });

  it('what it showed stays until the new answer is there, and when none comes', async () => {
    let answer: () => void = () => undefined;
    hold = new Promise((r) => { answer = r; });
    await awayAndBack(weighIn);
    expect(newest()).toMatch(OLD);
    down = true;
    await act(async () => { answer(); });
    await wait();
    expect(newest()).toMatch(OLD);
    down = false;
    await awayAndBack(() => set(AT(8, 20)));
    expect(newest()).toMatch(NEW);
  });

  it('a pull that got no answer: the next return asks again, in the same minute too', async () => {
    down = true;
    set(AT(7, 5) + 20_000);
    await pull();
    expect(newest()).toMatch(OLD);
    down = false;
    scale.push({ at: AT(7, 5) + 30_000, kg: 79.3, provider: 'WITHINGS' });
    set(AT(7, 5) + 40_000);
    await toFront();
    expect(newest()).toMatch(NEW);
  });

  it('in the same minute the app comes to the front and nothing is asked; a pull asks', async () => {
    asked = [];
    set(AT(7, 5) + 50_000);
    await toFront();
    expect(asked).toEqual([]);
    scale.push({ at: AT(7, 5) + 40_000, kg: 79.3, provider: 'WITHINGS' });
    await pull();
    expect(newest()).toMatch(NEW);
  });
});

it('back on the new day no day is called missed before it was read, and not when only one of the two reads was answered', async () => {
  set(Date.UTC(2026, 11, 22, 7, 50)); // ten to midnight on the 21st; the last weigh-in was on the 19th
  FROM['typed in TGP'](tenDays(3), (i) => 83 - i * 0.3);
  await open();
  await press('Week', 'tab');
  const week = said();
  const asRead = () => {
    expect(dates()).toEqual(['Dec 15', 'Dec 21']);
    expect(texts().filter((t) => /^No weigh-ins since/.test(t))).toEqual([]);
    expect(said()).toBe(week);
    expect(drawn()).toBe(week);
  };
  asRead();
  let answer: () => void = () => undefined;
  hold = new Promise((r) => { answer = r; });
  await awayAndBack(() => set(Date.UTC(2026, 11, 22, 8, 10)));
  asRead();
  [down, hold] = [true, null];
  await act(async () => { answer(); });
  await wait();
  asRead();
  down = false;
  await pull();
  expect(dates()).toEqual(['Dec 16', 'Dec 22']);
  expect(said()).not.toBe(week);
  expect(screen.getByText('No weigh-ins since Dec 19. Your trend is kept where it was.')).toBeTruthy();
});

it('left open over midnight and a weight is typed: the chart ends on the new day, with it', async () => {
  set(Date.UTC(2026, 11, 22, 7, 50));
  FROM['typed in TGP'](tenDays(1));
  await open();
  expect(dates()).toEqual(['Dec 12', 'Dec 21']);
  set(Date.UTC(2026, 11, 22, 8, 10));
  await press('Log weight');
  await act(async () => { fireEvent.changeText(screen.getByLabelText('Weight in pounds'), '179'); });
  await press('Save weight log entry');
  expect(dates()).toEqual(['Dec 12', 'Dec 22']);
  expect(screen.getByLabelText('December 22, 179.0 pounds')).toBeTruthy();
});

it('the card of Health and sleep and the page it opens name the same newest weight, minutes after a weigh-in', async () => {
  set(Date.UTC(2026, 11, 22, 15, 10));
  FROM['from Apple Health'](tenDays(1));
  scale.push({ at: Date.UTC(2026, 11, 22, 15, 5), kg: 79.3 });
  await open('Tab');
  expect(screen.getByText('174.8 lb')).toBeTruthy();
  await act(async () => { nav.navigate('Metric', { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' }); });
  await wait();
  expect(screen.getByLabelText('December 22, 174.8 pounds, Apple Health')).toBeTruthy();
});
