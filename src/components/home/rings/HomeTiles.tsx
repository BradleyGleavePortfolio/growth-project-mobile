/**
 * HomeTiles — the rings Home tile grid (UI-1), two columns with 12 pt gaps. Each
 * tile opens the screen that already exists for it; the water chip adds one
 * glass (8 oz, or 250 ml in metric, the Food log's first amount) with a haptic
 * for saved or not saved. Every tile read refreshes on pull and on open (focus,
 * foreground). Carbs first, Sleep after Water (RINGS-TODAY-M; protein has its ring); the next session or
 * logging run and Edit tiles follow in the first update.
 * FIRST-WEEK-M (#CABO-E27): a tile with nothing in it yet says what a tap does, and "Start fast" is in outline, so that
 * nothing here calls louder than the day's workout.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Polyline } from 'react-native-svg';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { openFood } from '../../../navigation/openFood';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useSettings } from '../../../hooks/useSettings';
import { useHabitLogs, useHabits } from '../../../hooks/useApi';
import { useWearableSamples } from '../../../hooks/useWearableSamples';
import { usePhysicianOk } from '../../../hooks/usePhysicianOk';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { useClientStore } from '../../../store/clientStore';
import { getTodayString } from '../../../utils/date';
import type { NotKnown } from '../../../utils/log/notKnown';
import { PROVIDER_CONFIG } from '../../../api/wearablesConnectionsApi';
import { STARTER_GOALS } from '../../../screens/client/wearables/starterGoals';
import { seriesPoints } from '../../../screens/client/wearables/seriesSummary';
import { settleWeighInsHeld, useSentWeighInKeys } from '../../../screens/client/progress/offlineWeighIn';
import { unitOf } from '../../../screens/client/progress/progressV2';
import { useOneWeightAtHome } from '../../../screens/client/progress/weightReads';
import { isEffectivelyOnline, useNetworkStatus } from '../../../hooks/useNetworkStatus';
import { PHYSICIAN_LINE } from '../../workout/PhysicianStart';
import HomeTile from './HomeTile';
import { carbsTile, checkInTile, fastingTile, habitsTile, sleepTile, stepsTile, TILE_PROMPT, waterTile, weightTile } from './homeTiles';
import { useLatestFast } from './useLatestFast';
import { guidePhone, useWatchGuide } from '../../../screens/client/wearables/guide/guideState';
import { sleepLeads } from '../../../screens/client/wearables/guide/useGuide';

export interface HomeTilesProps {
  day: { ready: boolean; carbs?: number; fat?: number; carbsTarget?: number; fatTarget?: number; notKnown?: NotKnown | null; simple: boolean; waterOz: number; /** The day was read without its water. */ waterUnread?: boolean };
  /** Last night, read on Home (Health and today's check-in). */
  sleep: ReturnType<typeof sleepTile>;
  /** Today's check-in; null with none today, undefined until it is read. */
  checkIn: unknown;
  refreshing: boolean;
  /** #RINGS-CONNECT: the client's connections list none connected (noHealthSource, read once on Home). */
  noSource: boolean;
  /** WATCH-GUIDE-M: the days of the last week with a night from Health, newest first; undefined until Health answered. */
  nights?: readonly string[];
  /** REFINE-3-4: whether a fast runs whose hours are not over yet, told on every change. */
  onFasting?: (runs: boolean) => void;
}

const WATER_NOT_SAVED = ' oz of water was not saved. Check the connection, then add it again.';

export default function HomeTiles({ day, sleep, checkIn, refreshing, noSource, nights, onFasting }: HomeTilesProps) {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const currentUser = useCurrentUser();
  const { settings, loaded } = useSettings();
  const { logWater } = useClientStore();
  // OFFLINE-WATER-WEIGHT-M: food's send decision, the call site's network state (LogScreen).
  const online = isEffectivelyOnline(useNetworkStatus());
  const today = getTodayString();
  const habits = useHabits();
  const habitLogs = useHabitLogs(today);
  // One window per local day (as the Sleep tile's), so the query key is stable and refresh refetches it.
  const range = useMemo(() => {
    const [y, m, d] = today.split('-').map(Number) as [number, number, number];
    return { from: new Date(y, m - 1, d - 7).toISOString(), to: new Date(y, m - 1, d + 1).toISOString() };
  }, [today]);
  const fitness = useWearableSamples(
    { bucket: 'HEALTH_FITNESS', from: range.from, to: range.to, granularity: 'day', preferredOnly: true },
    { enabled: !!currentUser },
  );
  // ONE-NEWEST-WEIGHT-M: the one line of Progress, with the phone's own weigh-ins and the weights of a scale or tracker.
  const weekWeights = fitness.data && (fitness.data.series.find((s) => s.metric === 'BODY_WEIGHT_KG')?.samples ?? []);
  const { line, whole, typed, askTyped, again: refetchWeight } = useOneWeightAtHome(currentUser?.id, weekWeights);
  // Pull to refresh on Home, and each open of Home, refetches every tile read (useQuery's refetch functions are stable).
  const { refetch: refetchHabits } = habits;
  const { refetch: refetchHabitLogs } = habitLogs;
  const { refetch: refetchFitness } = fitness;
  const { rows: fasts, refetch: refetchFasts } = useLatestFast(currentUser?.id);
  const refetchAll = useCallback((pulled = false) => {
    void Promise.all([refetchWeight(pulled), refetchHabits(), refetchHabitLogs(), refetchFitness(), refetchFasts()]);
  }, [refetchWeight, refetchHabits, refetchHabitLogs, refetchFitness, refetchFasts]);
  // One read per pull, keyed on the pull alone (as useRefreshOnOpen holds the latest refetchAll): a read that redraws
  // the grid (the Fasting tile's) never starts another while the pull is shown.
  const latestRefetchAll = useRef(refetchAll);
  latestRefetchAll.current = refetchAll;
  useEffect(() => {
    if (refreshing) latestRefetchAll.current(true);
  }, [refreshing]);
  useRefreshOnOpen(() => refetchAll());

  const metric = settings.unit === 'kg';
  const carbs = carbsTile({ ready: day.ready, carbs: day.carbs, fat: day.fat, target: day.carbsTarget, fatTarget: day.fatTarget, notKnown: day.notKnown });
  const water = waterTile({ ready: day.ready && !day.waterUnread && loaded, oz: day.waterOz, goalOz: settings.waterGoalOz, metric });
  // OFFLINE-WATER-WEIGHT-M (G2): a weigh-in this phone sent is read back.
  const sentWeighIns = useSentWeighInKeys();
  useEffect(() => {
    if (sentWeighIns) void askTyped();
  }, [sentWeighIns, askTyped]);
  useEffect(() => {
    if (typed) void settleWeighInsHeld(typed);
  }, [typed]);
  const weightUnit = unitOf(currentUser?.profile?.weight_unit);
  const body = useMemo(() => weightTile(line, weightUnit, today, whole), [line, weightUnit, today, whole]);
  const habitView = habitsTile(habits.data, habitLogs.data, today);
  const checkedIn = checkInTile(checkIn);
  const stepsSeries = fitness.data?.series.find((s) => s.metric === 'STEPS');
  // Day buckets are calendar days in UTC (as the Health screen reads them).
  const todaySteps = seriesPoints(stepsSeries).filter((p) => new Date(p.x).toISOString().slice(0, 10) === today).pop();
  const steps = stepsTile({
    today: todaySteps ? Math.round(todaySteps.y) : null,
    // The Sleep tile's rule: "Connect" only once Health answered with no steps today and no source is connected.
    connected: !noSource || !fitness.isSuccess,
    goal: STARTER_GOALS.STEPS,
    source: stepsSeries?.provider_used ? PROVIDER_CONFIG[stepsSeries.provider_used]?.displayName ?? null : null,
  });

  // The Fasting tile against the clock now; while it moves (a running fast, an open window) it redraws when it changes.
  const [clock, setClock] = useState(0);
  const fasting = fastingTile(fasts, Date.now());
  const fastRuns = fasting.progress !== null && fasting.progress < 1; // only a running fast has a bar
  useEffect(() => { onFasting?.(fastRuns); }, [onFasting, fastRuns]);
  useEffect(() => {
    if (fasting.next === null) return undefined;
    const t = setTimeout(() => setClock((n) => n + 1), fasting.next);
    return () => clearTimeout(t);
  }, [fasting.next, clock]);

  const glass = metric ? 250 : 8;
  // Until today's water is known the chip reads as off (and is off), so it is never a dead tap.
  const waterReady = !!water.value && water.value !== '—';
  const addWater = async () => {
    if (!currentUser) return;
    const oz = metric ? glass / 29.5735 : glass;
    // OFFLINE-WATER-WEIGHT-M: no signal queues the glass; with one, main's call as it was.
    await (online ? logWater(currentUser.id, '', oz) : logWater(currentUser.id, '', oz, false));
    if (useClientStore.getState().loadError?.endsWith(WATER_NOT_SAVED)) void HapticService.error();
    else void HapticService.success();
  };

  // FAST-OK (#CABO-E86): Home's own answer (all pages share one). While the physician's OK is missing its line stands where the
  // "Start fast" pill was; the tile opens Fast as ever.
  const fastWaits = usePhysicianOk().waits && fasting.prompt;
  // WATCH-GUIDE-M: "Connect" asks for the watch first; where this phone has nothing to connect, Connected devices says so.
  const { guide } = useWatchGuide();
  const connect = () => navigation.navigate(guidePhone() ? 'WatchGuide' : 'Connections');
  // Someone the guide connected is led on by the Sleep tile: to tonight, to the first night, or to where the nights stopped.
  const lead = !noSource && nights && guide?.at === 'connected' && guide.watch !== 'phone' ? sleepLeads(nights, today, guide.on) : null;
  const openSleep = () => {
    if (noSource && sleep.source !== 'health') connect();
    else if (lead === 'quiet') navigation.navigate('WatchQuiet');
    else if (lead) navigation.navigate('WatchGuide', { page: 'result', watch: guide?.watch });
    else navigation.navigate('Health', { bucket: 'recovery' });
  };
  // LEFT-CLIENT (#CABO-E70): with neither of the two there, one tile asks for both, as both open the same page. With a number
  // for one of them the other asks alone.
  const askBoth = sleep.source === 'none' && steps.value === 'Connect';
  const tiles = [
    // The lighter start (simple macro mode) shows calories and protein only, in their rings.
    ...(day.simple ? [] : [<HomeTile key="carbs" label="Carbs" view={carbs} testID="home-tile-carbs" onPress={() => openFood(navigation)} />]),
    <HomeTile key="water" label="Water" view={water} testID="home-tile-water" onPress={() => openFood(navigation)}
      accessory={
        <Pressable testID="home-tile-water-add" onPress={() => void addWater()} disabled={!waterReady}
          accessibilityRole="button" accessibilityLabel={`Add ${glass} ${metric ? 'milliliters' : 'ounces'} of water`}
          style={({ pressed }) => [styles.chip, { borderColor: sc.border, backgroundColor: sc.bgSurface, opacity: !waterReady ? 0.4 : pressed ? 0.7 : 1 }]}>
          <Ionicons name="add" size={16} color={sc.textPrimary} />
          <Text style={[styles.chipText, { color: sc.textPrimary }]}>{metric ? `${glass} ml` : `${glass} oz`}</Text>
        </Pressable>
      } />,
    // #RINGS-CONNECT: Connections only when the client's connections list none connected and Health has no number for last
    // night; every other state opens Recovery. Both sit in the Home stack, so Back lands on Home.
    askBoth ? <HomeTile key="connect" label="Sleep and steps" view={steps} testID="home-tile-connect" prompt onPress={connect} />
    : <HomeTile key="sleep" label="Sleep" view={lead === 'first' && !sleep.sub ? { ...sleep, sub: 'Your first night' } : sleep} testID="home-tile-sleep" prompt={sleep.source === 'none'}
      onPress={openSleep} />,
    // "Log weight" opens the sheet it names (ClientNavigator, progressPage).
    <HomeTile key="weight" label="Weight" view={body} testID="home-tile-weight" prompt={body.value === TILE_PROMPT.weight}
      onPress={() => (body.value === TILE_PROMPT.weight ? navigation.navigate('Progress', { logWeightAt: Date.now() }) : navigation.navigate('Progress'))}>
      {body.points.length > 1 ? <Sparkline points={body.points} color={sc.accent} /> : null}
    </HomeTile>,
    // OR-1211-1 R1: a "Start fast" pill, built like the water chip, opens Fast; no write. With no fast (W1) and, by
    // #ALM-E107, after the last fast once no eating window is open (W5); W5 keeps its value's own look (prompt restyles a value).
    <HomeTile key="fasting" label="Fasting" view={fastWaits ? { ...fasting, sub: [fasting.sub, PHYSICIAN_LINE].filter(Boolean).join(' ') } : fasting} testID="home-tile-fasting" prompt={fasting.prompt && !fasting.value}
      onPress={() => navigation.navigate('Fast')}
      accessory={fasting.prompt && !fastWaits ? (
        <Pressable testID="home-tile-fasting-start"
          onPress={() => { void HapticService.selection(); navigation.navigate('Fast'); }}
          accessibilityRole="button" accessibilityLabel="Start a fast"
          style={({ pressed }) => [styles.chip, { borderColor: sc.accent, backgroundColor: sc.bgSurface, opacity: pressed ? 0.7 : 1 }]}>
          <Ionicons name="play" size={16} color={sc.accentText} />
          <Text style={[styles.chipText, { color: sc.accentText }]}>Start fast</Text>
        </Pressable>
      ) : undefined} />,
    <HomeTile key="habits" label="Habits" view={habitView} testID="home-tile-habits" prompt={habitView.value === TILE_PROMPT.habits} onPress={() => navigation.navigate('Habits')} />,
    // #RINGS-CONNECT (the Sleep tile's rule): Connections only when the client's connections list none connected and
    // Health has no steps today; every other state opens Health and fitness. Both sit in the Home stack.
    ...(askBoth ? [] : [<HomeTile key="steps" label="Steps" view={steps} testID="home-tile-steps" prompt={steps.value === 'Connect'}
      onPress={() => (noSource && !todaySteps ? connect() : navigation.navigate('Health', { bucket: 'fitness' }))} />]),
    <HomeTile key="checkin" label="Check-in" view={checkedIn} testID="home-tile-checkin" prompt={checkedIn.value === TILE_PROMPT.checkIn} onPress={() => navigation.navigate('Habits', { initialTab: 'checkin' })} />,
  ];
  const pairs: React.ReactNode[][] = [];
  for (let i = 0; i < tiles.length; i += 2) pairs.push(tiles.slice(i, i + 2));
  return (
    <View style={styles.grid} testID="home-tiles">
      {pairs.map((pair, i) => <View key={i} style={styles.row}>{pair}{pair.length === 1 ? <View style={styles.spacer} /> : null}</View>)}
    </View>
  );
}

/** The 30-day weight line, scaled to the tile's width. */
function Sparkline({ points, color }: { points: number[]; color: string }) {
  const min = Math.min(...points);
  const span = Math.max(...points) - min || 1;
  const d = points.map((p, i) => `${(i / (points.length - 1)) * 100},${22 - ((p - min) / span) * 18}`).join(' ');
  return (
    <Svg testID="home-tile-weight-trend" width="100%" height={26} viewBox="0 0 100 26" preserveAspectRatio="none" style={styles.spark}>
      <Polyline points={d} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  grid: { marginTop: 20, gap: 12 },
  row: { flexDirection: 'row', gap: 12 },
  spacer: { flex: 1 },
  chip: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, minHeight: layout.touchMin, paddingHorizontal: 14,
    borderRadius: radius.chip, borderWidth: 1,
  },
  chipText: { ...typography.bodyMd, fontSize: 13, lineHeight: 18 },
  spark: { marginTop: 10 },
});
