/**
 * ProgressScreen — "The full picture" (REDO-PROGRESS-133, reference
 * design-targets/mobile/progress-details/luxury.jpg).
 *
 * A magazine spread, not a dashboard: serif title and "Since" overline, the
 * Body numbers between hairlines with the one forest action (Log weight)
 * inline, the weight trend with text period tabs, recent weigh-ins, today's
 * food, and the report as a quiet link at the foot. No boxes, no FAB.
 * The trend is ProgressChartCard (ED.4) ONLY when
 * romanFirstPaymentBodyweightPolish is ON (audit R5 P2); otherwise, as in the
 * shipped build, the calm static WeightTrendChart, which never mounts ED.4.
 */

import React, {
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
  RefreshControl,
  Keyboard,
  Platform,
  Pressable,
  InputAccessoryView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { weightApi, logApi } from '../../services/api';
import { useMacroTargets } from '../../hooks/useMacroTargets';
import { useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import { track } from '../../lib/analytics';
import { AnalyticsEvents } from '../../analytics/events';
import type { ShareCardMilestone } from '../share/ShareCardScreen';
import ShareSheet, { type ShareCardContent } from '../../components/share/ShareSheet';
import { runCard } from '../../components/share/shareCards';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useClientNeedsCoach } from '../../components/coachless/JoinCoachState';

import { radius, typography, type SemanticTokens } from '../../theme/tokens';
import { WeightLog } from '../../types';
import { getTodayString, bucketDateLocal } from '../../utils/date';
import { parseWeightLogRow, weightHistoryRows } from './progress/weightHistory';
import { saveWeighInOffline, settleWeighInsHeld, useSentWeighInKeys, useWeighInsOnPhone, WEIGH_IN_SAVED_OFFLINE } from './progress/offlineWeighIn';
import { isEffectivelyOnline, useNetworkStatus } from '../../hooks/useNetworkStatus';

export { parseWeightLogRow, weightHistoryRows };
import FadeInView from '../../components/FadeInView';
import { useTheme, ThemeColors } from '../../theme/ThemeProvider';
import { errorMessage } from '../../types/common';
import { logger } from '../../utils/logger';
import CoachErrorState from '../../components/community/coach/CoachErrorState';
import ProgressChartCard from './progress/ProgressChartCard';
import PeriodTabs from '../../components/progress/PeriodTabs';
import WeightTrendChart from '../../components/progress/WeightTrendChart';
import {
  formatChange,
  formatSince,
  formatWeight,
  periodSummary,
  type Period,
} from '../../components/progress/progressFormat';
import { notKnownInEntries } from '../../utils/log/notKnown';
import TodayFood, { type TodayState, type TodayTotals } from '../../components/progress/TodayFood';
import WeighInRows from '../../components/progress/WeighInRows';
import BodyNumbers, { type BodyNumberCell } from '../../components/progress/BodyNumbers';
import QuietBar from '../../ui/progress/QuietBar';
import { Headline, Lede, PrimaryButton, QuietOverline, QuietRow, QuietSection, Screen } from '../../ui';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { featureFlags } from '../../config/featureFlags';
import ProgressV2 from './progress/ProgressV2';
// §2.7 Streak milestone — Roman marks 3 / 7 / 30-day logging streaks in his
// voice, beside his face (RomanStreakCard co-locates <RomanAvatar />). Gated
// behind featureFlags.romanChat (default OFF), the dedicated Roman flag.
import RomanStreakCard from '../../components/roman/RomanStreakCard';
import type { RomanStreakTier } from '../../lib/roman/copy';

// "All" asks for every weigh-in (the server has no cap), not the last year.
const ALL_DAYS = 3650;

/**
 * §2.7 streak-milestone tier selector. The spec surface is a 3/7/30-day
 * MILESTONE, not a permanent threshold bucket: Roman speaks ONLY on the exact
 * milestone day. Day 8 through 29 returns null (never claims "Seven days"), and
 * day 31+ returns null (never claims "Thirty days") — the 30-day celebration
 * (composed, no exclamation) fires on day 30 only. Every non-milestone
 * day renders nothing rather than invent a celebratory line. Exported so the
 * behaviour is unit-tested directly (host-wiring test) without rendering the
 * full chart-heavy screen.
 */
export function streakMilestoneTier(loggingStreak: number): RomanStreakTier | null {
  if (loggingStreak === 30) return 30;
  if (loggingStreak === 7) return 7;
  if (loggingStreak === 3) return 3;
  return null;
}

/** Server bounds for weight_lbs (backend weight DTO); checked before sending. */
const WEIGHT_MIN_LBS = 40;
const WEIGHT_MAX_LBS = 1500;
const WEIGHT_KEYBOARD_ACCESSORY_ID = 'progress-log-weight-keyboard';
const LOG_DATE_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LOG_DATE_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * U9 (FW-BODY-128): "2026-10-07" -> "Wed 7 Oct". The value is a calendar day,
 * so it is read as local Y-M-D (no UTC shift). Anything else passes through.
 */
export function formatLogDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return date;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (isNaN(d.getTime())) return date;
  return `${LOG_DATE_WEEKDAYS[d.getDay()]} ${d.getDate()} ${LOG_DATE_MONTHS[d.getMonth()]}`;
}

type ProgressProps = { onSaved?: () => void; logWeightAt?: number };

/** C8 v2 (clientProgressV2): the Style C page in progress/ProgressV2.tsx; off, this screen as it was. */
export default function ProgressScreen(props: ProgressProps) {
  return featureFlags.clientProgressV2 ? <ProgressV2 {...props} /> : <LegacyProgressScreen {...props} />;
}

function LegacyProgressScreen({ onSaved, logWeightAt }: ProgressProps) {
  const { colors, semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(colors, sc), [colors, sc]);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const currentUser = useCurrentUser();
  const userId = currentUser?.id ?? null;
  // m#651: Roman needs a coach, so a coachless client never gets his streak card.
  const romanLocked = useClientNeedsCoach();

  // Server-authoritative macro targets (AsyncStorage used only as cache).
  const macroTargets = useMacroTargets();
  // REFINE-972 (LO C1): null until a good read, so this phone's weigh-ins never stand alone as the client's history.
  const [weightRead, setWeightLogs] = useState<WeightLog[] | null>(null);
  const [period, setPeriod] = useState<Period>('30D');
  const [showLogModal, setShowLogModal] = useState(false);
  // TIMELINE: Log weight on the Timeline's empty state opens this sheet.
  useEffect(() => {
    if (logWeightAt) setShowLogModal(true);
  }, [logWeightAt]);
  const [newWeight, setNewWeight] = useState('');
  const [newNotes, setNewNotes] = useState('');
  // B1 (FW-BODY-128): Save is disabled while the POST is in flight so a
  // second tap cannot create a duplicate entry.
  const [savingWeight, setSavingWeight] = useState(false);
  const savingWeightRef = useRef(false);
  const [todayMacros, setTodayMacros] = useState<TodayTotals>({ calories: 0, protein: 0, carbs: 0, fat: 0 });
  // U3 (WEIGH-KB-128): until today's read lands (or if it fails) no number is claimed.
  const [todayState, setTodayState] = useState<TodayState>('loading');
  // U12 (WEIGH-KB-128): the first weigh-in ever, not the period's first.
  // OFFLINE-WATER-WEIGHT-M: every weigh-in read (the run below); First, Weight and the run count it with this phone's.
  const [runRead, setRunRead] = useState<WeightLog[] | null>(null);
  // U2: the history response carries the profile height for BMI.
  const [heightCm, setHeightCm] = useState<number | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  // SHARE-A (featureFlags.shareSheetV2): the card the share sheet is open on, over this screen.
  const [shareCard, setShareCard] = useState<ShareCardContent | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // ED.4 (audit R3 P3): the chart-error retry calls loadData directly, but
  // `refreshing` only reflects pull-to-refresh — so the retry button stayed
  // enabled and could be spammed. Track the direct retry separately and disable
  // the button while it is in flight.
  const [chartRetrying, setChartRetrying] = useState(false);
  // Synchronous re-entrancy latch: state updates are async, so two taps in the
  // SAME tick both observe `chartRetrying === false` and could each start a
  // loadData(). This ref flips synchronously before the state set, so a
  // same-tick second tap early-returns and only one loadData() runs.
  const chartRetryingRef = useRef(false);
  // ED.4 (audit R2 P2): a weight-history fetch failure used to fall through to
  // the benign "log your weight" empty copy, hiding the error from the client.
  // Track it so the chart slot can render an honest Roman-tone retry state.
  const [weightHistoryError, setWeightHistoryError] = useState(false);

  const loadData = useCallback(async () => {
    if (!userId) return;

    const periodDays: Record<Period, number> = { '7D': 7, '30D': 30, '90D': 90, All: ALL_DAYS };
    const days = periodDays[period];
    const toLogs = (body: unknown): WeightLog[] =>
      weightHistoryRows(body)
        .map((row) => parseWeightLogRow(row, userId))
        .filter((x): x is WeightLog => x !== null)
        .sort((a, b) => a.date.localeCompare(b.date));

    try {
      const res = await weightApi.getHistory(days);
      // The fetch succeeded — clear any prior error so the chart (or honest
      // empty copy) renders instead of the retry state.
      setWeightHistoryError(false);
      // Boundary parse: each untyped server row is validated/normalised into a
      // WeightLog via parseWeightLogRow; rows missing an id or numeric weight
      // are dropped rather than force-cast through a double assertion (R69).
      const logs = toLogs(res.data);
      setWeightLogs(logs);
      void settleWeighInsHeld(logs);
      const h = (res.data as { height_cm?: unknown } | null)?.height_cm;
      setHeightCm(typeof h === 'number' && h > 0 ? h : null);

      // U12: Start, Change, goal progress and "Since" read every weigh-in
      // ("All" already has them), and so does the run below.
      const runLogs = period === 'All' ? logs : toLogs((await weightApi.getHistory(ALL_DAYS)).data);
      setRunRead(runLogs);
    } catch (err) {
      // The weight-history load failed. Record it so the chart slot renders an
      // honest retry state instead of the benign "log your weight" empty copy
      // (audit R2 P2). Never swallow — log via the shared logger (Law #36).
      setWeightHistoryError(true);
      logger.error('progress', 'weight history load failed', {
        reason: errorMessage(err, 'weight history load failed'),
      });
    } finally {
      setHistoryLoaded(true);
    }

    // Load today's macros from API
    try {
      const today = getTodayString();
      const dailyRes = await logApi.getDaily(today);
      const data = dailyRes.data;
      setTodayMacros({
        calories: data.total_calories || 0,
        protein: data.total_protein_g || 0,
        carbs: data.total_carbs_g || 0,
        fat: data.total_fat_g || 0,
        notKnown: notKnownInEntries(data.entries),
      });
      setTodayState('ready');
    } catch (err) {
      // Read-only: say it did not load instead of showing zeros as fact.
      setTodayState('error');
      logger.error('progress', 'today food load failed', {
        reason: errorMessage(err, 'today food load failed'),
      });
    }
  }, [userId, period]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // OFFLINE-WATER-WEIGHT-M (191-S5): this phone's weigh-ins count once, joined by key; a sent one is read back once
  // the history holds it (G2, G6).
  const weightLogs = useWeighInsOnPhone(weightRead, userId ?? undefined) ?? [];
  const runLogs = useWeighInsOnPhone(runRead, userId ?? undefined);
  const firstLog = runLogs?.[0] ?? null;
  const lastLog = runLogs?.[runLogs.length - 1] ?? null;
  const sentWeighIns = useSentWeighInKeys();
  useEffect(() => {
    if (sentWeighIns) void loadData();
  }, [sentWeighIns, loadData]);
  // Calculate logging streak — bucket every comparison day in the user's
  // local timezone so a Sydney user who logs at 09:00 local doesn't see
  // the streak reset because UTC is still on yesterday's date.
  const loggingStreak = useMemo(() => {
    if (!runLogs) return 0;
    let streak = 0;
    const now = new Date();
    for (let i = 0; i < 60; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = bucketDateLocal(d);
      if (runLogs.some((l) => l.date === dateStr)) {
        streak++;
      } else if (i > 0) {
        break;
      }
    }
    return streak;
  }, [runLogs]);
  const online = isEffectivelyOnline(useNetworkStatus());

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  // Chart-error retry: mark the retry in flight BEFORE the call so the button
  // disables, and clear it once the call settles (success or failure) so a
  // genuine re-retry stays possible. loadData never rejects (it handles its own
  // errors and sets weightHistoryError), but the finally keeps the latch honest
  // even if that changes.
  const onChartRetry = useCallback(async () => {
    // Synchronous guard FIRST so a same-tick double-tap cannot start two loads.
    if (chartRetryingRef.current) return;
    chartRetryingRef.current = true;
    setChartRetrying(true);
    try {
      await loadData();
    } finally {
      chartRetryingRef.current = false;
      setChartRetrying(false);
    }
  }, [loadData]);

  const closeLogModal = () => {
    Keyboard.dismiss();
    setShowLogModal(false);
  };

  const handleLogWeight = async () => {
    if (savingWeightRef.current) return;
    const w = parseFloat(newWeight.replace(',', '.'));
    if (isNaN(w)) {
      Alert.alert('Weight not saved', 'Enter your weight as a number.');
      return;
    }
    // U6 (FW-BODY-128): the server rejects values outside 40-1,500 lb with a
    // raw "Bad Request"; say the real range before sending.
    if (w < WEIGHT_MIN_LBS || w > WEIGHT_MAX_LBS) {
      Alert.alert('Weight not saved', 'Enter a weight between 40 and 1,500 lb.');
      return;
    }
    Keyboard.dismiss();
    savingWeightRef.current = true;
    setSavingWeight(true);
    if (!online && userId) {
      // OFFLINE-WATER-WEIGHT-M (G6): no signal, so the weigh-in waits on this phone and sends itself later.
      try {
        await saveWeighInOffline(userId, { weight_lbs: w, date: getTodayString(), notes: newNotes || undefined });
      } catch (err) {
        console.error('ProgressScreen: weight queue failed', err);
        Alert.alert("Couldn't log weight", 'Please try again.');
        return;
      } finally {
        savingWeightRef.current = false;
        setSavingWeight(false);
      }
      Alert.alert(...WEIGH_IN_SAVED_OFFLINE);
      setNewWeight('');
      setNewNotes('');
      setShowLogModal(false);
      onSaved?.();
      return;
    }
    try {
      await weightApi.log({
        weight_lbs: w,
        date: getTodayString(),
        notes: newNotes || undefined,
      });
    } catch (err) {
      // Destructive write: surface failure so the user can retry before
      // dismissing the modal.
      console.error('ProgressScreen: weight log failed', err);
      Alert.alert("Couldn't log weight", errorMessage(err, 'Please try again.'));
      return;
    } finally {
      savingWeightRef.current = false;
      setSavingWeight(false);
    }
    setNewWeight('');
    setNewNotes('');
    setShowLogModal(false);
    loadData();
    onSaved?.();
  };

  // U12 (WEIGH-KB-128): Start, Weight and Change come from every weigh-in,
  // so switching the period never moves the starting point.
  const latestWeight = lastLog ? lastLog.weight : null;
  const startWeight = firstLog ? firstLog.weight : null;
  // U1 (FW-BODY-128): the consultation saves the goal on the profile
  // (target_weight_lbs); the macro-target cache never carried it.
  const goalWeight =
    currentUser?.profile?.target_weight_lbs || macroTargets?.goalWeight || null;
  const change = latestWeight && startWeight ? latestWeight - startWeight : null;
  const runCount = loggingStreak === 60 ? '60+' : String(loggingStreak);
  const runLabel = `${runCount} days in a row with a weigh-in`;
  const since = firstLog ? formatSince(firstLog.date) : null;

  // BMI (U2): server height first (height_cm on the history response), then
  // the cached macro-target height in inches. Monochrome, and no category
  // word (C8 found 3, eating-disorder safety: index-v2 item 6).
  let bmi: number | null = null;
  const heightM = heightCm ? heightCm / 100 : macroTargets?.height ? macroTargets.height * 0.0254 : null;
  if (latestWeight && heightM) {
    bmi = latestWeight * 0.453592 / (heightM * heightM); // lbs to kg / m^2
  }
  const tdee = macroTargets?.tdee ? Math.round(macroTargets.tdee) : null;

  // Body row: only values that exist; em dashes while the first read runs.
  const bodyCells: BodyNumberCell[] = [];
  if (!historyLoaded || weightHistoryError) {
    bodyCells.push({ key: 'weight', label: 'Weight', value: '\u2014', unit: 'lb' });
  } else if (latestWeight !== null) {
    bodyCells.push({ key: 'weight', label: 'Weight', value: formatWeight(latestWeight), unit: 'lb' });
    if (startWeight !== null) bodyCells.push({ key: 'start', label: 'Start', value: formatWeight(startWeight), unit: 'lb' });
  }
  if (goalWeight) bodyCells.push({ key: 'goal', label: 'Goal', value: formatWeight(goalWeight), unit: 'lb' });
  if (change !== null && historyLoaded && !weightHistoryError) {
    bodyCells.push({ key: 'change', label: 'Change', value: formatChange(change), unit: 'lb', testID: 'progress-weight-change' });
  }
  const noWeighIns = historyLoaded && !weightHistoryError && latestWeight === null;
  const goalPct =
    latestWeight && goalWeight && startWeight && startWeight !== goalWeight
      ? Math.round(Math.min(Math.max(((startWeight - latestWeight) / (startWeight - goalWeight)) * 100, 0), 100))
      : null;

  // Chart data for ProgressChartCard — x is the *epoch milliseconds* of the log
  // day (parsed as midnight local); the card derives its own ordering and
  // axis from this {x, y} series. See audit P0-6.
  const chartData = useMemo(
    () =>
      weightLogs.map((log) => ({
        x: new Date(`${log.date}T00:00:00`).getTime(),
        y: log.weight,
      })),
    [weightLogs],
  );

  // The line under the chart reads the period's own first and last entry.
  const summary =
    weightLogs.length >= 2
      ? periodSummary(weightLogs[0].weight, weightLogs[weightLogs.length - 1].weight, period, since)
      : null;

  // ED.4 flag gate (audit R5 P2): the ProgressChartCard animated surface only
  // mounts when romanFirstPaymentBodyweightPolish is ON. When OFF the screen
  // keeps the legacy static chart/empty state and never mounts the ED.4 card.
  const ed4ChartEnabled = featureFlags.romanFirstPaymentBodyweightPolish;

  // §2.7 Streak milestone tier from the real loggingStreak. See
  // streakMilestoneTier below: Roman speaks ONLY on the exact milestone day.
  const streakTier: RomanStreakTier | null = streakMilestoneTier(loggingStreak);
  const streakFirstName = (currentUser?.firstName ?? '').trim() || 'there';

  return (
    <>
      <Screen
        edges={[]}
        testID="progress-screen"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Under the native back header (MoreStack): no extra top padding. */}
        <Headline level="h1">The full picture</Headline>
        {since ? <QuietOverline style={styles.since}>{since}</QuietOverline> : null}
        {/* A run is two or more days; one day would read "1 days in a row". */}
        {loggingStreak >= 2 && (
          <View style={styles.runRow}>
            <Text style={styles.runText}>{runLabel}</Text>
            {/* Phase 11: Share streak card when streak >= 3 days */}
            {loggingStreak >= 3 && (
              <HapticPressable
                intent="light"
                style={styles.inlineLink}
                onPress={() => {
                  track(AnalyticsEvents.REFERRAL_SHARE_INITIATED, { source: 'progress_screen' });
                  // The run ends on the latest weigh-in (today, or yesterday when today has none yet).
                  if (featureFlags.shareSheetV2 && lastLog) {
                    setShareCard(runCard(loggingStreak, lastLog.date, runCount));
                    return;
                  }
                  const milestone: ShareCardMilestone = {
                    variant: 'streak',
                    value: runCount,
                    label: 'days in a row with a weigh-in',
                  };
                  navigation.navigate('ShareCard', { milestone } as never);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Share ${runLabel}`}
              >
                <Text style={styles.linkText}>Share</Text>
              </HapticPressable>
            )}
          </View>
        )}

        {/* §2.7 Roman streak milestone — voiced beside his face. HIDE-UNTIL-LIVE
            (P1-B-02): `streakTier` is derived from a CLIENT-SIDE recomputed
            logging count (see the loggingStreak fetch/count above), which is
            not an authoritative backend milestone event — a bounded history
            window, local date bucketing, or a stale cache could surface a
            "Thirty days" line that the server cannot vouch for. The card is
            therefore additionally gated behind featureFlags.romanStreakBackendLive
            (default OFF) and stays hidden until the backend exposes an
            authoritative streak-milestone event.
            Follow-up (roman-streak-backend): when the backend exposes an
            authoritative milestone event (event id, date, tier) per
            AI_BUTLER_ROMAN_IDENTITY_SPEC §2.7, drive `streakTier` from that
            event instead of the local count and flip
            romanStreakBackendLive on. Until then, the card is hidden. */}
        {featureFlags.romanChat && featureFlags.romanStreakBackendLive && !romanLocked && streakTier !== null && (
          <FadeInView>
            <View style={styles.romanStreakWrap}>
              <RomanStreakCard
                tier={streakTier}
                firstName={streakFirstName}
                mode={streakTier === 3 ? 'default' : 'celebration'}
                testID="roman-streak-card"
              />
            </View>
          </FadeInView>
        )}

        {/* Body: the numbers, the goal, and the one forest action inline (the
            FAB is gone; doctrine 6, DESIGN-QA-128 row 17). */}
        <QuietSection title="Body" style={styles.firstSection}>
          {noWeighIns ? (
            <Lede style={styles.lede}>No weigh-ins yet. The first one sets the starting point.</Lede>
          ) : null}
          <BodyNumbers cells={bodyCells} />
          {goalPct !== null && goalWeight && startWeight ? (
            <View style={styles.goal}>
              <QuietBar
                label={`From ${formatWeight(startWeight)} to ${formatWeight(goalWeight)} lb`}
                value={`${goalPct}% of the way`}
                current={goalPct}
                target={100}
              />
            </View>
          ) : null}
          {bmi !== null || tdee !== null ? (
            <View style={styles.measures}>
              {bmi !== null && <QuietRow label="BMI" value={bmi.toFixed(1)} />}
              {tdee !== null && <QuietRow label="Daily energy need" value={`${tdee.toLocaleString('en-US')} kcal`} />}
            </View>
          ) : null}
          <PrimaryButton
            label="Log weight"
            onPress={() => setShowLogModal(true)}
            testID="progress-log-weight"
            style={styles.logButton}
          />
        </QuietSection>

        {/* Weight trend — ED.4: ProgressChartCard (draw-in animation, haptic
            scrubber, auto-PR flag + Roman commentary) when its flag is on;
            chartData is already the {x: epoch ms, y: weight} shape it expects. */}
        <QuietSection>
          <QuietOverline>Weight trend</QuietOverline>
          {noWeighIns ? null : <PeriodTabs value={period} onChange={setPeriod} />}
          {weightHistoryError ? (
            // Honest load-failure state (audit R2 P2): a fetch error must NOT be
            // dressed up as the benign empty copy. CoachErrorState co-mounts
            // Roman's neutral face, an honest one-sentence line in his register
            // (no contractions, no exclamation), and a retry action. No face
            // for a client with no coach (139-15).
            <CoachErrorState
              message="The weight chart did not load. Pull down to try again."
              onRetry={onChartRetry}
              retrying={chartRetrying}
              testID="progress-weight-chart-error"
              roman={!romanLocked}
            />
          ) : chartData.length >= 2 ? (
            <View>
              {ed4ChartEnabled ? (
                // ED.4 surface (flag ON): the animated ProgressChartCard.
                <ProgressChartCard
                  data={chartData}
                  liftName="Weight"
                  height={180}
                  testID="progress-weight-chart"
                  // Bodyweight is a trend, not a performance record — a rising
                  // weight is not a "personal best" (audit R3 P2). PR detection
                  // / commentary stays OFF here; the path is intact for a
                  // future real lift series.
                  enablePRDetection={false}
                />
              ) : (
                // Static surface (flag OFF, audit R5 P2; the shipped build): a
                // calm line, no draw-in, no scrubber, no ED.4 card mount.
                <WeightTrendChart data={chartData} testID="progress-weight-chart-legacy" />
              )}
              {summary ? (
                <View style={styles.summary}>
                  <Text style={styles.summaryHeadline}>{summary.headline}</Text>
                  <Text style={styles.summaryDetail}>{summary.detail}</Text>
                </View>
              ) : null}
            </View>
          ) : historyLoaded ? (
            <Lede size="small" style={styles.trendNote}>
              {noWeighIns
                ? 'The trend appears after two weigh-ins.'
                : weightLogs.length === 0
                  ? 'No weigh-ins in this period.'
                  : 'One weigh-in in this period. The line appears after the second.'}
            </Lede>
          ) : null}
        </QuietSection>

        {/* Recent weigh-ins, read-only rows like "Recent check-ins". */}
        {weightLogs.length > 0 && (
          <QuietSection title="Recent weigh-ins">
            <WeighInRows
              rows={weightLogs
                .slice()
                .reverse()
                .slice(0, 10)
                .map((log) => ({ id: log.id, day: formatLogDate(log.date), weight: log.weight, notes: log.notes }))}
            />
          </QuietSection>
        )}

        {/* Today's food, against the targets that exist (U3). */}
        <QuietSection title="Today's food">
          <TodayFood
            state={todayState}
            totals={todayMacros}
            targets={{
              calories: macroTargets?.calories,
              protein: macroTargets?.protein,
              carbs: macroTargets?.carbs,
              fat: macroTargets?.fat,
            }}
          />
        </QuietSection>

        {/* Round 3: Report stands beside Progress in every stack that holds it. The
            single quiet link at the foot, as in the reference. */}
        {/* TIMELINE (#TIMELINE-DOOR op 1): the Timeline's door, at the foot. */}
        {featureFlags.clientTimelineV2 ? (
          <QuietRow label="Timeline" detail="Weigh-ins and wins, newest first." onPress={() => navigation.navigate('Timeline')} accessibilityHint="Opens your timeline" style={styles.reportRow} testID="progress-timeline" />
        ) : null}
        <QuietRow label="View progress report" onPress={() => navigation.navigate('Report')} style={styles.reportRow} />
      </Screen>
      {featureFlags.shareSheetV2 ? <ShareSheet card={shareCard} onClose={() => setShareCard(null)} /> : null}

      {/* Weight Log Modal. B1 (FW-BODY-128): the sheet rides above the
          iPhone number pad (KeyboardAvoidingView), tapping outside the fields
          or "Done" dismisses the pad, and Save is disabled while saving. */}
      <Modal
        visible={showLogModal}
        transparent
        animationType="slide"
        onRequestClose={closeLogModal}
      >
        <KeyboardAvoidingView
          style={styles.modalAvoider}
          testID="log-weight-keyboard-avoider"
        >
          <Pressable
            style={styles.modalOverlay}
            onPress={Keyboard.dismiss}
            accessible={false}
            testID="log-weight-backdrop"
          >
            <Pressable
              style={styles.modalSheet}
              onPress={Keyboard.dismiss}
              accessible={false}
              testID="log-weight-sheet"
            >
              <View style={styles.modalHeader}>
                <Headline level="h2">Log weight</Headline>
                <TouchableOpacity
                  onPress={closeLogModal}
                  style={styles.modalClose}
                  accessibilityLabel="Close log weight modal"
                  accessibilityRole="button"
                >
                  <Ionicons name="close" size={24} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
              <TextInput
                style={styles.input}
                placeholder="Weight (lbs)"
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
                value={newWeight}
                onChangeText={setNewWeight}
                autoFocus
                inputAccessoryViewID={WEIGHT_KEYBOARD_ACCESSORY_ID}
                returnKeyType="done"
                onSubmitEditing={Keyboard.dismiss}
                accessibilityLabel="Enter weight in pounds"
                testID="log-weight-input"
              />
              <TextInput
                style={[styles.input, styles.inputGap]}
                placeholder="Notes (optional)"
                placeholderTextColor={colors.textMuted}
                value={newNotes}
                onChangeText={setNewNotes}
                maxLength={500}
                returnKeyType="done"
                onSubmitEditing={Keyboard.dismiss}
                accessibilityLabel="Enter optional notes"
              />
              <PrimaryButton
                // The doctrine parity test presses this by its label; a
                // shorter visible "Save" waits on a PrimaryButton
                // accessibilityLabel prop (NEED in ops/reports/REDO-PROGRESS-133.md).
                label={savingWeight ? 'Saving' : 'Save'}
                accessibilityLabel={savingWeight ? 'Saving' : 'Save weight log entry'}
                onPress={() => {
                  void handleLogWeight();
                }}
                disabled={!newWeight.trim()}
                loading={savingWeight}
                testID="log-weight-save"
                style={styles.saveBtn}
              />
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
        {Platform.OS === 'ios' ? (
          <InputAccessoryView nativeID={WEIGHT_KEYBOARD_ACCESSORY_ID}>
            <View style={styles.keyboardBar}>
              <TouchableOpacity
                onPress={Keyboard.dismiss}
                style={styles.keyboardDone}
                accessibilityLabel="Done"
                accessibilityRole="button"
                testID="log-weight-keyboard-done"
              >
                <Text style={styles.keyboardDoneText}>Done</Text>
              </TouchableOpacity>
            </View>
          </InputAccessoryView>
        ) : null}
      </Modal>
    </>
  );
}

const makeStyles = (colors: ThemeColors, sc: SemanticTokens) =>
  StyleSheet.create({
  since: {
    marginTop: 8,
    marginBottom: 0,
  },
  runRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 16,
    marginTop: 12,
  },
  runText: {
    ...typography.bodySmall,
    color: colors.textMuted,
  },
  inlineLink: {
    minHeight: 44,
    justifyContent: 'center',
  },
  linkText: {
    ...typography.bodyMd,
    fontSize: 15,
    color: colors.primary,
  },
  romanStreakWrap: {
    marginTop: 16,
  },
  firstSection: {
    marginTop: 24,
  },
  lede: {
    marginTop: 8,
  },
  goal: {
    marginTop: 24,
  },
  measures: {
    marginTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: sc.border,
  },
  logButton: {
    marginTop: 24,
  },
  summary: {
    marginTop: 20,
  },
  summaryHeadline: {
    fontFamily: 'CormorantGaramond_400Regular',
    fontWeight: '400',
    fontSize: 28,
    lineHeight: 36,
    fontVariant: ['lining-nums', 'tabular-nums'],
    color: colors.textPrimary,
  },
  summaryDetail: {
    ...typography.bodySmall,
    color: colors.textMuted,
  },
  trendNote: {
    marginTop: 16,
  },
  reportRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: sc.border,
  },
  modalAvoider: {
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: sc.overlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: sc.bgSurface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 40,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalClose: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  input: {
    ...typography.body,
    backgroundColor: sc.bgPrimary,
    borderRadius: radius.input,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: colors.textPrimary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: sc.border,
  },
  inputGap: {
    marginTop: 12,
  },
  saveBtn: {
    marginTop: 24,
  },
  keyboardBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    backgroundColor: sc.bgSurface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: sc.border,
    paddingHorizontal: 16,
  },
  keyboardDone: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyboardDoneText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 16,
    fontWeight: '500',
    color: colors.primary,
  },
  });
