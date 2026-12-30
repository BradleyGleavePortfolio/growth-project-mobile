/**
 * ONE-WEIGHT-M: the client's weight as a page shows it, once for Progress (ProgressV2, where these parts come from) and once for Body
 * weight on Health: Log weight, the trend in the client's unit, one sentence or the saved moment, Week / Month / All, the chart, the
 * recent weigh-ins, the sheet and the dark line. Both pages hold the same line (oneWeight.ts), so they say the same number.
 *
 *   const w = useWeightLine({ onSaved });
 *   <the green top><WeightTop w={w} label="Weight" /></the green top><WeightChart w={w} /><WeighIns w={w} /> ... <WeightSheet w={w} />
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { QueryClientContext } from '@tanstack/react-query';
import { configFor } from '../../../api/wearablesConnectionsApi';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useCoachlessClient } from '../../../hooks/useCoachlessClient';
import { useMyCoaches } from '../../../hooks/useCalendar';
import { useComeBack } from '../../../hooks/useComeBack';
import { isEffectivelyOnline, useNetworkStatus } from '../../../hooks/useNetworkStatus';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, motion, radius, typography } from '../../../theme/tokens';
import { useReduceMotion } from '../wearables/components/useReduceMotion';
import { Headline, TextLink } from '../../../ui';
import PeriodTabs from '../../../components/progress/PeriodTabs';
import WeightTrendChartDark from '../../../components/progress/WeightTrendChartDark';
import WeighInRows from '../../../components/progress/WeighInRows';
import type { WeightPeriod } from '../../../components/progress/weightTrend';
import { featureFlags } from '../../../config/featureFlags';
import { bucketDateLocal, getTodayString } from '../../../utils/date';
import { errorMessage } from '../../../types/common';
import { logger } from '../../../utils/logger';
import type { WeightLog } from '../../../types';
import { parseWeightLogRow } from './weightHistory';
import { settleWeighInsHeld, useSentWeighInKeys, useWeighInsOnPhone } from './offlineWeighIn';
import LogWeightSheetV2 from './LogWeightSheetV2';
import { useWeighInChanges } from './useWeighInChanges';
import { removalsFirst } from './removalFirst';
import { oneWeight, type DeviceReading } from './oneWeight';
import { deviceWeightsKey, weighInsKey } from '../../../lib/weightKeys';
import { askAgain, readWeighIns, useDeviceWeights } from './weightReads';
import { SpaceToast } from '../../../components/community/space-chat/SpaceToast';
import * as P from './progressV2';
import { firstNameOrNull } from '../../../utils/userName';

const ROWS = 10;
const OLDER = 30;
/** The longest month in the letters of `label`: with less room than that, Log weight goes under it. */
const WORD = 130;
const NONE: readonly DeviceReading[] = [];
const clock = (at: Date) => at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s+/g, ' ').toLowerCase();
export const loadFailed = (what: string) => (err: unknown) => logger.error('progress', `${what} load failed`, { reason: errorMessage(err, what) });

/** `also`: what else the page reads whenever the weigh-ins are read again; the same function each time. */
export function useWeightLine({ onSaved, also }: { onSaved?: () => void; also?: () => unknown } = {}) {
  const user = useCurrentUser();
  const coachless = useCoachlessClient();
  const coaches = useMyCoaches(!!user?.id && !coachless).data;
  const coach = coaches?.find((c) => c.coach_id === user?.coach_id) ?? coaches?.[0];
  // null: no coach, so no sharing words. undefined: not read yet ("Your coach").
  // CLIENT-NAME-M: a coach saved under an email address has no name (userName.ts), as not read yet: "your coach".
  const coachName = coachless ? null : firstNameOrNull(coach?.name) ?? undefined;
  // REFINE-972 (C8 C2_offline): with no signal the page says so on the masthead (the sheet's own network read).
  const network = useNetworkStatus();
  const offline = featureFlags.offlineFoodInDay && !isEffectivelyOnline(network);
  const phoneLine = coachName === null ? 'On this phone. Sends when you are back online.'
    : `On this phone. Goes to ${coachName ?? 'your coach'} when you are back online.`;
  const unit = P.unitOf(user?.profile?.weight_unit);
  const today = getTodayString();
  // The line ends on the day it was read: left open over midnight, the page calls no day missed that was never read.
  const [readOn, setReadOn] = useState(today);
  const [read, setLogs] = useState<WeightLog[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [period, setPeriod] = useState<WeightPeriod>('30D');
  const [sheet, setSheet] = useState(false);
  // WEIGH-IN-FIX-M: the weigh-in the sheet changes; it stays while the sheet slides away. None: Log weight.
  const [chosen, setChosen] = useState<WeightLog | null>(null);
  const [saved, setSaved] = useState<{ lbs: number; at: Date; move: number | null; log: WeightLog | null } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [readAt, setReadAt] = useState<Date | null>(null);
  const open = useCallback((log: WeightLog | null) => { setChosen(log); setSheet(true); }, []);

  const userId = user?.id;
  const cache = useContext(QueryClientContext);
  /** True when the weigh-ins were answered. */
  const load = useCallback(async () => {
    if (!userId) return false;
    const key = weighInsKey(userId);
    // What this phone kept of the last answer stands until the new one is there, and without a signal it stays.
    const kept = cache?.getQueryState<WeightLog[]>(key);
    if (kept?.data) {
      setLogs((now) => now ?? kept.data ?? null);
      setReadAt((at) => at ?? new Date(kept.dataUpdatedAt));
    }
    const [answered] = await Promise.all([
      readWeighIns(userId).then((rows) => {
        setLogs(rows);
        setFailed(false);
        setReadAt(new Date());
        cache?.setQueryData(key, rows);
        void settleWeighInsHeld(rows);
        return true;
      }, (err: unknown) => { setFailed(true); loadFailed('weight history')(err); return false; }),
      also?.(),
    ]);
    return answered;
  }, [userId, cache, also]);
  // A removal that another page holds back goes out first (WEIGH-IN-FIX-M).
  useEffect(() => { void removalsFirst().then(load); }, [load]);
  const device = useDeviceWeights(userId);
  const { refetch } = device;
  const reread = useCallback(async () => {
    const [answered, devices] = await Promise.all([load(), cache && refetch()]);
    if (answered && !devices?.isError) setReadOn(getTodayString());
  }, [load, cache, refetch]);
  const { isFocused } = useNavigation<NavigationProp<ParamListBase>>();
  useComeBack(useMemo(() => ({ isFocused }), [isFocused]), () => {
    if (getTodayString() !== readOn) void reread();
    else void askAgain(cache, [deviceWeightsKey(userId)]);
  }, { foreground: true });
  const { isGone, change, remove, line } = useWeighInChanges(useCallback((next) => {
    setLogs((rows) => rows && next(rows));
    if (userId) cache?.setQueryData<WeightLog[]>(weighInsKey(userId), (rows) => rows && next(rows));
  }, [cache, userId]), reread);
  // OFFLINE-WATER-WEIGHT-M: this phone's weigh-ins (waiting, and sent until a read holds their key) count once.
  const typed = useWeighInsOnPhone(read, userId);
  const readings = device.data ?? NONE;
  // Half a line has another trend number: nothing is said before the devices have answered too, or did not at the first try. Reading
  // again after that takes nothing away: each new read counts its tries from zero.
  const lost = !device.data && (device.failureCount > 0 || device.errorUpdateCount > 0);
  const logs = typed && (lost || !device.isLoading) ? oneWeight(typed.filter((l) => !isGone(l)), readings) : null;
  // OFFLINE-WATER-WEIGHT-M (G2): a weigh-in this phone sent is read back once the history holds it.
  const sentKeys = useSentWeighInKeys();
  useEffect(() => { if (sentKeys) void load(); }, [sentKeys, load]);

  const logged = (lbs: number, queued?: boolean, row?: unknown) => {
    setReadOn(today);
    if (queued) {
      // OFFLINE-WATER-WEIGHT-M: no saved moment for a weigh-in the coach cannot see yet. REFINE-972 (index-v2.md:232):
      // with offlineFoodInDay on the page draws it (the ring, its callout, the line under the chart) and says the line.
      // FIX-972R2 (B2): an earlier online weigh-in's saved moment ends here (coached and coachless), so the page never
      // says the coach sees a weigh-in while this one waits on the phone, and "Updated" shows again when offline.
      setSaved(null);
      setSheet(false);
      if (featureFlags.offlineFoodInDay) AccessibilityInfo.announceForAccessibility(phoneLine);
      onSaved?.();
      return;
    }
    const earlier = (logs ?? []).filter((l) => l.date !== today);
    const before = P.trendNow(earlier, today);
    const after = P.trendNow([...earlier, { id: '', userId: '', coachId: '', date: today, weight: lbs, unit: 'lbs', createdAt: '' }], today);
    setSaved({ lbs, at: new Date(), move: before == null || after == null ? null : after - before, log: parseWeightLogRow(row, userId ?? '') });
    setSheet(false);
    AccessibilityInfo.announceForAccessibility('Weigh-in saved');
    void load();
    onSaved?.();
  };
  const has = !!logs?.length;
  return {
    user, coachless, coachName, offline, phoneLine, unit, today, readOn, period, setPeriod, sheet, setSheet, chosen, open, refreshing, readAt, saved, setSaved,
    logs, readings, has, lost, isGone, change, remove, line, logged,
    failed: !has && (failed || lost),
    since: logs?.[0] ? `Since ${P.monthDay(logs[0].date)}` : null,
    num: (lbs: number) => P.one(P.toUnit(lbs, unit)),
    retry: () => { setRefreshing(true); void reread().then(() => setRefreshing(false)); },
  };
}
type Weight = ReturnType<typeof useWeightLine>;

/** What stands on the green, over the chart. `label` names the row of Log weight. */
export function WeightTop({ w, label }: { w: Weight; label: string }) {
  const { semanticColors: sc } = useTheme();
  const { logs, has, saved, unit, coachName, num } = w;
  const { fontScale } = useWindowDimensions();
  // The saved moment (index-v2 section 7): a 300 ms decelerating fade, 150 ms with Reduce Motion.
  const reduce = useReduceMotion();
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!saved) return;
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: reduce ? 150 : 300, easing: Easing.bezier(...motion.easing.decel), useNativeDriver: true }).start();
  }, [saved, reduce, fade]);
  const light = { color: sc.textOnAccent };
  const muted = { color: sc.textOnMastheadMuted };
  const trend = logs && has ? P.trendNow(logs, w.readOn) : null;
  const sentence = logs && has ? P.trendSentence(logs, w.period, unit, w.readOn) : null;
  // The saved moment ends with its weigh-in: a removed one is spoken of no more, and Undo brings both back.
  const moment = saved && !(saved.log && w.isGone(saved.log)) ? saved : null;
  const ofSaved = moment?.log && (logs?.find((l) => l.id === moment.log?.id) ?? moment.log);
  const readDay = w.readAt && bucketDateLocal(w.readAt);
  return (
    <View style={s.top}>
      {w.offline ? (
        <View testID="progress-offline-card" role="status" accessibilityLiveRegion="polite" style={[s.row, s.start, s.card]}>
          <Ionicons name="cloud-offline-outline" size={20} color={colors.warningInk} style={s.glyph} />
          <Text style={[typography.body, s.flex, { color: colors.charcoal }]}>No connection. Weigh-ins are kept on this phone and send when you are back online.</Text>
        </View>
      ) : null}
      <View style={[s.row, s.apart, s.wrap]}>
        <Text style={[typography.eyebrow, s.flex, { minWidth: WORD * fontScale }, muted]}>{label}</Text>
        <Pressable onPress={() => w.open(null)} accessibilityRole="button" accessibilityLabel="Log weight" testID="progress-log-weight"
          style={[s.row, s.chip, { borderColor: sc.textOnMastheadMuted }]}>
          <Ionicons name="add" size={20} color={sc.textOnAccent} />
          <Text style={[typography.bodyMd, light]}>Log weight</Text>
        </Pressable>
      </View>
      {w.failed ? (
        <View style={[s.fail, { borderColor: sc.textOnMastheadMuted }]} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="progress-failed">
          <Text style={[typography.body, light, s.center]}>The weight chart did not load. Pull down to try again.</Text>
          <Pressable onPress={w.retry} disabled={w.refreshing} accessibilityRole="button" accessibilityLabel="Try again" testID="progress-retry"
            style={[s.row, s.chip, { borderColor: sc.textOnMastheadMuted }]}>
            <Ionicons name="refresh" size={18} color={sc.textOnAccent} />
            <Text style={[typography.bodyMd, light]}>Try again</Text>
          </Pressable>
        </View>
      ) : logs && !has ? <Text style={[typography.body, light]}>No weigh-ins yet. The first one sets the starting point.</Text> : null}
      {trend != null ? (
        <View style={[s.row, s.base]}>
          <Text style={[s.big, light]} maxFontSizeMultiplier={1.3}>{num(trend)}</Text>
          <Text style={[typography.body, muted]}>{unit} trend</Text>
        </View>
      ) : null}
      {moment ? (
        <Animated.View style={[s.row, s.start, { opacity: fade }]} testID="progress-saved" accessibilityLiveRegion="polite">
          <View style={[s.disc, { backgroundColor: sc.data.trend }]}><Ionicons name="checkmark" size={20} color={colors.ink} /></View>
          <View style={s.flex}>
            <View style={[s.row, s.apart, s.wrap, s.close]}>
              <Text style={[typography.bodyMd, light]}>Weigh-in saved</Text>
              {ofSaved ? <TextLink label="Change" tone="onForest" align="start" style={s.link} onPress={() => w.open(ofSaved)} testID="progress-saved-change" /> : null}
            </View>
            <Text style={[typography.body, muted]}>{`${num(moment.lbs)} ${unit} at ${clock(moment.at)}.${w.coachless ? '' : ` ${coachName ?? 'Your coach'} sees it.`}`}</Text>
            {moment.move != null ? <Text style={[typography.body, light]}>{P.trendMove(moment.move, unit)}</Text> : null}
          </View>
        </Animated.View>
      ) : w.offline && w.readAt && readDay && sentence ? (
        <Text style={[typography.body, muted]} testID="progress-updated">{`Updated ${readDay === w.today ? clock(w.readAt) : P.monthDay(readDay)}`}</Text>
      ) : sentence ? <Text style={[typography.body, muted]}>{sentence}</Text> : null}
      {has ? <PeriodTabs variant="dark" value={w.period} onChange={(p) => { if (p !== '90D') w.setPeriod(p); }} /> : null}
    </View>
  );
}

export function WeightChart({ w }: { w: Weight }) {
  const goal = w.user?.profile?.target_weight_lbs;
  return w.logs && w.has ? <WeightTrendChartDark data={P.samplesOf(w.logs)} period={w.period} through={P.dayX(w.readOn)} unit={w.unit}
    goal={goal ? { value: goal } : undefined} phoneLine={w.logs.some((l) => l.pending) ? w.phoneLine : undefined} testID="progress-weight-chart" /> : null;
}

/** The recent weigh-ins, newest first, each one stop for a screen reader. One from a device names it and is no button: it is changed where it comes from. */
export function WeighIns({ w }: { w: Weight }) {
  const { semanticColors: sc } = useTheme();
  const { logs, unit, today, num } = w;
  const [shown, setShown] = useState(ROWS);
  if (!w.has && (logs || w.failed)) return null;
  const rows = logs?.slice(-shown).reverse() ?? [];
  const apple = rows.filter((l) => l.source === 'APPLE_HEALTHKIT').length;
  const small = [typography.bodySmall, { color: sc.textMuted }];
  return (
    <View style={s.list} testID="progress-recent">
      <Headline level="h2">Recent weigh-ins</Headline>
      {logs ? <WeighInRows unit={unit} rows={rows.map((l) => ({
        id: l.id, day: P.rowDay(l.date, today), weight: num(l.weight), notes: l.source ? configFor(l.source).displayName : l.notes,
        spoken: [P.dayYear(l.date, today), `${num(l.weight)} ${unit === 'kg' ? 'kilograms' : 'pounds'}`, l.source ? configFor(l.source).displayName : l.notes].filter(Boolean).join(', '),
        // One that is on this phone alone has no id of the server yet: it can be looked at.
        onPress: l.source || l.id === l.clientUuid ? undefined : () => w.open(l),
      }))} /> : (
        <View style={s.list} accessible accessibilityLabel="Loading body weight" testID="progress-loading">
          {[0, 1].map((i) => (
            <View key={i} style={[s.row, s.apart, s.waits, { borderBottomColor: sc.border }]}>
              <View style={[s.bar, { backgroundColor: sc.border }]} /><View style={[s.bar, s.barShort, { backgroundColor: sc.border }]} />
            </View>
          ))}
        </View>
      )}
      {logs && logs.length > shown ? <TextLink label="Show older" tone="accent" underline={false} onPress={() => setShown((n) => n + OLDER)} testID="progress-show-older" /> : null}
      {/* HEALTH-WEIGHT-GONE-M: TGP only reads Apple Health; the change made there follows here (weightList.ts). */}
      {Platform.OS === 'ios' && apple ? (
        <Text style={small}>{`${apple === rows.length ? 'These weights come from Apple Health.' : 'The weights marked Apple Health come from there.'} To change or remove one, open the Health app.`}</Text>
      ) : null}
      {w.lost && !w.offline ? <Text style={small}>Weights from a connected device may be missing here. Pull down to try again.</Text> : null}
    </View>
  );
}

/** The sheet of Log weight and Change weigh-in, and the dark line with Undo. After the page's Screen. */
export function WeightSheet({ w }: { w: Weight }) {
  const { fontScale } = useWindowDimensions();
  return (
    <>
      <LogWeightSheetV2 visible={w.sheet} unit={w.unit} today={w.today} lastLog={w.logs?.[w.logs.length - 1] ?? null} coachName={w.coachName}
        onClose={() => w.setSheet(false)} onSaved={w.logged} userId={w.user?.id} change={w.chosen} onRemove={w.remove}
        onChange={async (log, data) => {
          const not = await w.change(log, data);
          if (!not) w.setSaved((now) => (now?.log?.id === log.id ? null : now));
          return not;
        }} />
      {w.line ? (
        <View style={s.line} pointerEvents="box-none"><SpaceToast {...w.line} key={w.line.key} stack={!!w.line.action && fontScale > 1.3} testID="weigh-in-line" /></View>
      ) : null}
    </>
  );
}

const s = StyleSheet.create({
  top: { gap: 16 },
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  apart: { justifyContent: 'space-between' },
  base: { alignItems: 'baseline', flexWrap: 'wrap' },
  start: { alignItems: 'flex-start' },
  fail: { alignItems: 'center', gap: 16, padding: 24, borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.card },
  card: { padding: 16, borderWidth: 1, borderRadius: radius.card, backgroundColor: colors.warningBg, borderColor: colors.warningInk },
  glyph: { marginTop: 2 },
  center: { textAlign: 'center' },
  chip: { gap: 6, minHeight: 44, paddingHorizontal: 14, borderWidth: 1, borderRadius: radius.button },
  big: { fontFamily: 'CormorantGaramond_400Regular', fontWeight: '400', fontVariant: ['lining-nums', 'tabular-nums'], fontSize: 64, lineHeight: 80 },
  disc: { width: 32, height: 32, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  close: { rowGap: 0 },
  link: { minHeight: 28 }, // 44 to the finger, with the link's own 8 on each side
  list: { gap: 6 },
  waits: { minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  bar: { width: 96, height: 12, borderRadius: 6 },
  barShort: { width: 56 },
  line: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  wrap: { flexWrap: 'wrap' },
});
