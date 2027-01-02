/**
 * C8 v2 PR 2b, the Progress page behind `clientProgressV2` (planning/MOCKUP3/C8/index-v2.md): weight on the
 * deep forest masthead (Log weight, the trend in the client's unit, one sentence or the saved moment, Week /
 * Month / All, the 2a chart with its usual-range band), then Strength and Training. Pounds on the wire. Up and
 * down share words and colour; no red, no BMI, no streak.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View, useWindowDimensions, type TextStyle } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { readUserCacheSync } from '../../../lib/userCache';
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import { workoutApi } from '../../../services/api';
import { workoutBuilderApi } from '../../../api/workoutBuilderApi';
import { useCoachlessClient } from '../../../hooks/useCoachlessClient';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, radius, schemeCard, typography } from '../../../theme/tokens';
import { QuietRow, Screen } from '../../../ui';
import { ForestStatusBar } from '../../../components/StatusBarBand';
import { PeakStar, SegmentedRing } from '../../../ui/charts/StyleCMarks';
import { formatWeight } from '../../../components/progress/progressFormat';
import type { WorkoutWeek } from '../../coach/client-detail/thisWeek';
import { featureFlags } from '../../../config/featureFlags';
import { getTodayString } from '../../../utils/date';
import { timeText } from '../../../utils/workout/exerciseUnit';
import { WeighIns, WeightChart, WeightSheet, WeightTop, loadFailed, useWeightLine } from './WeightLine';
import * as P from './progressV2';

const short = (day: string) => new Date(P.dayX(day)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export default function ProgressV2({ onSaved, logWeightAt }: { onSaved?: () => void; logWeightAt?: number }) {
  const { semanticColors: sc } = useTheme();
  const { fontScale } = useWindowDimensions();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const coachless = useCoachlessClient();
  const [sessions, setSessions] = useState<P.Session[]>([]);
  const [plan, setPlan] = useState<WorkoutWeek | null>(null);
  const training = useCallback(() => Promise.all([
    workoutApi.getAll(P.SESSIONS).then((res) => setSessions(Array.isArray(res.data) ? res.data : []), loadFailed('workouts')),
    coachless ? null : workoutBuilderApi.listMyAssignments().then((rows) => setPlan(P.trainingWeek(rows, getTodayString())), loadFailed('assignments')),
  ]), [coachless]);
  const w = useWeightLine({ onSaved, also: training });
  const { open, coachName, has, since, today, unit } = w;
  useEffect(() => { if (logWeightAt) open(null); }, [logWeightAt, open]);

  const light = { color: sc.textOnAccent };
  const muted = { color: sc.textOnMastheadMuted };
  const ink = { color: sc.textPrimary };
  const best = P.latestBest(sessions, today);
  const counts = P.weeklyWorkouts(sessions, today);
  const trains = plan || counts.some((c) => c > 0);
  const tile = [s.tile, fontScale <= 1.15 && s.grow];
  return (
    <>
      <ForestStatusBar />
      <Screen edges={[]} testID="progress-screen" contentStyle={s.page} refreshControl={<RefreshControl refreshing={w.refreshing}
        onRefresh={w.retry} tintColor={sc.textMuted} />}>
        <View style={[s.mast, { backgroundColor: sc.surface.masthead }, !has && s.mastEnd]} testID="progress-masthead">
          <View style={s.row}>
            {coachName ? <MonogramBadge personId={readUserCacheSync()?.coach_id} name={coachName} tile={s.avatar}><View style={[s.avatar, { backgroundColor: sc.textOnAccent }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Text style={s.initial}>{coachName.charAt(0).toUpperCase()}</Text></View></MonogramBadge> : null}
            <View style={s.flex}>
              {since ? <Text style={[typography.eyebrow, muted]}>{since}</Text> : null}
              <Text style={[typography.h1, light]} accessibilityRole="header">Your progress</Text>
            </View>
          </View>
          <WeightTop w={w} label="Weight" />
        </View>
        <WeightChart w={w} />

        <View style={[s.gutter, !has && s.gutterTop]}>
          {best || trains ? (
            <View style={[s.row, s.top, fontScale > 1.15 && s.stack]}>
              {best ? (
                <View style={[tile, { backgroundColor: sc.surface.masthead }]} testID="progress-strength">
                  <Text style={[typography.eyebrow, muted]}>Strength</Text>
                  {best.isNew ? <View style={s.row}><PeakStar onDark /><Text style={[typography.bodyMd, { color: sc.data.peak }]}>New best</Text></View> : null}
                  <Text style={[s.mid, light]}>{formatWeight(P.toUnit(best.weight, unit))}
                    <Text style={[typography.bodyMd, light]}>{` ${unit} \u00d7 ${best.timed ? timeText(best.reps, '\u00a0') : best.reps}`}</Text></Text>
                  <Text style={[typography.bodySmall, muted]}>{`${best.name}, ${short(best.date)}`}</Text>
                </View>
              ) : null}
              {trains ? (
                <View style={[tile, schemeCard]} testID="progress-training">
                  <Text style={[typography.eyebrow, { color: sc.textMuted }]}>Training</Text>
                  {plan ? (
                    <View style={[s.row, s.wrap]} accessible accessibilityLabel={`${plan.done} of ${plan.total} done, this week`}>
                      <SegmentedRing segments={plan.segments} size={64} label={`${plan.done} of ${plan.total} done`}>
                        <Text style={[typography.bodyMd, ink]}>{`${plan.done}/${plan.total}`}</Text>
                      </SegmentedRing>
                      <View style={s.ringText}>
                        <Text style={[typography.bodyMd, ink]}>{`${plan.done} of ${plan.total} done`}</Text>
                        <Text style={[typography.bodySmall, { color: sc.textMuted }]}>This week</Text>
                      </View>
                    </View>
                  ) : (
                    <>
                      <Text style={[s.mid, ink]}>{counts[7]}</Text>
                      <Text style={[typography.bodySmall, ink]}>{counts[7] === 1 ? 'workout this week' : 'workouts this week'}</Text>
                      <View style={[s.row, s.bars]} accessible accessibilityRole="image" accessibilityLabel={`Workouts in the last 8 weeks: ${counts.join(', ')}`}>
                        {counts.map((c, i) => <View key={`week-${i}`} style={{ width: 10, height: 2 + (34 * c) / Math.max(1, ...counts),
                          backgroundColor: i === 7 ? sc.data.forest : sc.data.moss }} />)}
                      </View>
                      <Text style={[typography.bodySmall, { color: sc.textMuted }]}>Last 8 weeks</Text>
                    </>
                  )}
                </View>
              ) : null}
            </View>
          ) : null}
          <WeighIns w={w} />
          {featureFlags.clientTimelineV2 ? (
            <QuietRow label="Timeline" detail="Weigh-ins and wins, newest first." onPress={() => navigation.navigate('Timeline')} accessibilityHint="Opens your timeline" testID="progress-timeline" />
          ) : null}
          <QuietRow label="View progress report" onPress={() => navigation.navigate('Report')} testID="progress-report" />
        </View>
      </Screen>
      <WeightSheet w={w} />
    </>
  );
}

const serif: TextStyle = { fontFamily: 'CormorantGaramond_400Regular', fontWeight: '400', fontVariant: ['lining-nums', 'tabular-nums'] };
const s = StyleSheet.create({
  page: { paddingHorizontal: 0 },
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  top: { alignItems: 'flex-start' },
  stack: { flexDirection: 'column', alignItems: 'stretch' },
  mast: { paddingHorizontal: 24, paddingTop: 12, gap: 16 },
  mastEnd: { paddingBottom: 24, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  avatar: { width: 44, height: 44, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  initial: { ...serif, fontSize: 24, lineHeight: 30, color: colors.ink },
  mid: { ...serif, fontSize: 30, lineHeight: 38 },
  gutter: { paddingHorizontal: 24, gap: 24 },
  gutterTop: { paddingTop: 24 },
  tile: { alignSelf: 'stretch', borderRadius: radius.card, padding: 16, gap: 8 },
  grow: { flex: 1 },
  bars: { alignItems: 'flex-end', gap: 6, height: 40 },
  wrap: { flexWrap: 'wrap' },
  ringText: { flexBasis: 50, flexGrow: 1, gap: 2 },
});
