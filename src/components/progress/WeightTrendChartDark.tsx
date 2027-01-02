/** C8 v2 focus/explore layer. Receives caller-authorized history, never fetches. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import TgpLineChart from '../../ui/charts/TgpLineChart';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, radius, typography } from '../../theme/tokens';
import { useReduceMotion } from '../../screens/client/wearables/components/useReduceMotion';
import { WEIGHT_DAY, weightDomain, weightPeriod, weightSegments, weightTrend, type WeightPeriod, type WeightSample } from './weightTrend';

export interface WeightTrendDarkProps {
  data: WeightSample[];
  period?: WeightPeriod;
  overview?: boolean;
  goal?: { value: number; coachName?: string };
  through?: number;
  height?: number;
  /** The client's unit. Data and goal stay pounds in; only the drawing and words convert. */
  unit?: 'lb' | 'kg';
  /** REFINE-972 (C8 C2_offline): the line under the chart, on the masthead, while a weigh-in waits on this phone. */
  phoneLine?: string;
  testID?: string;
}
const date = (x: number) => new Date(x).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const pounds = (n: number) => n.toFixed(1);

export default function WeightTrendChartDark({
  data, period = 'All', overview = false, goal: goalLbs, through = Date.now(), height = 248, unit = 'lb', phoneLine, testID,
}: WeightTrendDarkProps) {
  const { semanticColors: sc } = useTheme();
  // Smooth in pounds (2a rules), then scale every drawn value to the client's unit.
  const k = unit === 'kg' ? 0.45359237 : 1;
  const days = useMemo(() => weightPeriod(weightTrend(data, through), period).map((p) => ({
    ...p, y: p.y * k, low: p.low * k, high: p.high * k, weight: p.weight == null ? undefined : p.weight * k,
  })), [data, through, period, k]);
  const goal = goalLbs && { ...goalLbs, value: Math.round(goalLbs.value * k * 10) / 10 };
  const last = days[days.length - 1];
  const first = days[0];
  const showGoal = goal != null && (overview || period !== '7D');
  const band = !overview && !!last && last.count > 1;
  const goalLabel = showGoal ? goal.coachName
    ? `Goal ${goal.value} ${unit}, set with ${goal.coachName}` : `Your goal ${goal.value} ${unit}` : '';
  const [selectedX, setSelectedX] = useState<number | null>(null);
  const selected = days.find((p) => p.x === selectedX);
  // REFINE-972 (C8V2-S-29): today's weigh-in kept on this phone gets its callout beside the ring, unless the touch chip shows.
  const todayRing = selected ? undefined : days.find((p) => p.pending && p.weight != null && p.x === Math.floor(through / WEIGHT_DAY) * WEIGHT_DAY);
  const reduceMotion = useReduceMotion();
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    setSelectedX(null);
    opacity.setValue(reduceMotion ? 1 : 0);
    const animation = Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true });
    if (!reduceMotion) animation.start();
    return () => animation.stop();
  }, [period, reduceMotion, opacity]);
  if (!last) return <View testID={testID} />;
  const range = `Usual range today: ${pounds(last.low)} to ${pounds(last.high)} ${unit}`;
  const heading = period === '7D' ? 'Weight trend this week' : period === '30D'
    ? 'Weight trend for 30 days' : `Weight trend since ${date(data.length ? Math.min(...data.map((p) => p.x)) : first.x)}`;
  const delta = last.y - first.y;
  const change = Math.round(delta * 10) === 0 ? 'Steady' : `${delta < 0 ? 'Down' : 'Up'} ${pounds(Math.abs(delta))} ${unit}`;
  const lastReading = [...days].reverse().find((p) => p.weight != null)
    ?? weightTrend(data, through).filter((p) => p.weight != null).pop();
  const missed = last.gap && last.weight == null;
  const label = last.count === 1
    ? `First weigh-in, ${pounds(last.y)} ${unit}, ${date(lastReading?.x ?? first.x)}. This is your starting point.`
    : missed && lastReading
    ? `${heading}. Last weigh-in ${date(lastReading.x)}, trend ${pounds(last.y)} ${unit}.${showGoal ? ` ${goalLabel}.` : ''}`
    : `${heading}, now ${pounds(last.y)} ${unit}, ${change}.${band ? ` ${range}.` : ''}${showGoal ? ` ${goalLabel}.` : ''}`;
  const describe = (index: number) => {
    const p = days[index];
    return `${date(p.x)}, Trend ${pounds(p.y)}, ${p.weight == null ? 'No weigh-ins.' : `Weigh-in ${pounds(p.weight)} ${unit}${p.pending ? ', on this phone' : ''}.`}`;
  };
  const text = { color: sc.textOnMastheadMuted };
  const legend: Array<[string, string, 'line' | 'dot' | 'band' | 'dash']> = [
    ['Trend', sc.data.trend, 'line'], ['Weigh-in', sc.data.weighIn, 'dot'],
    ...(band ? [['Usual range', sc.data.range, 'band'] as [string, string, 'band']] : []),
    ...(days.some((p) => p.gap) ? [['No weigh-ins.', sc.data.trend, 'dash'] as [string, string, 'dash']] : []),
  ];
  return (
    <View style={{ backgroundColor: sc.bgPrimary }}>
    <View testID={testID} style={{ backgroundColor: sc.surface.masthead, paddingHorizontal: 24, paddingBottom: 24,
      borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet }}>
      {/* Animations off is heard after the fade began: drawn anew, for the phone keeps a stopped fade where it was. */}
      <Animated.View key={reduceMotion ? 'still' : 'fade'} style={{ opacity: reduceMotion ? 1 : opacity }}>
        <TgpLineChart key={period} data={days} height={height} accessibilityLabel={label} xFormatter={date}
          themeOverride={{ primary: sc.data.trend, textMuted: sc.textOnMastheadMuted, border: sc.surface.forestBand }}
          plot={{
            domain: weightDomain(days, period === '7D' && !overview ? 1 : 2, band, showGoal ? goal.value : undefined),
            tickStep: period === '7D' && !overview ? 1 : 2,
            describe,
            onSelect: (index) => {
              setSelectedX(index == null ? null : days[index].x);
              if (index != null) void HapticService.selection();
            },
            overlay: ({ x, y, right }) => <>
              {showGoal && <View pointerEvents="none" style={{ position: 'absolute', left: 44, right: 16, top: y(goal.value) + 4, backgroundColor: sc.surface.masthead }}>
                <Text testID="weight-goal-label" style={[styles.caption, { color: sc.data.goal }]}>{goalLabel}</Text>
              </View>}
              {selected && <View pointerEvents="none" testID="weight-touch-chip" style={[styles.chip, {
                backgroundColor: sc.textOnAccent, position: 'absolute', top: 0,
                width: Math.min(212, right - 44), left: Math.max(44, Math.min(x(selected.x) - 106, right - Math.min(212, right - 44))),
              }]}><Text style={[styles.caption, { color: colors.ink }]}>{describe(days.indexOf(selected))}</Text></View>}
              {todayRing && <View pointerEvents="none" testID="weight-today-callout" accessible={false} accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants" style={[styles.callout, { left: 44, width: Math.max(0, x(todayRing.x) - 50), top: y(todayRing.weight!) + 8 }]}>
                <View style={[styles.pill, { backgroundColor: sc.textOnAccent }]}>
                  <Text style={[styles.caption, { color: colors.ink }]}>{`${pounds(todayRing.weight!)} ${unit} today`}</Text>
                </View>
              </View>}
            </>,
            render: ({ x, y, right, bottom }) => (
              <>
                {band && <Path testID="weight-usual-band" fill={sc.data.range}
                  d={`${days.map((p, i) => `${i ? 'L' : 'M'}${x(p.x)},${y(p.high)}`).join(' ')} ${[...days].reverse().map((p) => `L${x(p.x)},${y(p.low)}`).join(' ')} Z`} />}
                {showGoal && <Line testID="weight-goal-line" x1={x(first.x)} x2={right}
                  y1={y(goal.value)} y2={y(goal.value)} stroke={sc.data.goal} strokeWidth={1.5} strokeDasharray="5 5" />}
                {weightSegments(days).map((run, i) => <Path key={i} testID={run.gap ? 'weight-gap' : 'weight-segment'}
                  d={run.points.map((p, j) => `${j ? 'L' : 'M'}${x(p.x)},${y(p.y)}`).join(' ')} fill="none"
                  stroke={sc.data.trend} strokeWidth={2.5} strokeLinecap="round" strokeDasharray={run.gap ? '4 4' : undefined} />)}
                {days.filter((p) => p.weight != null).map((p) => <Circle key={p.x} testID={p.pending ? 'weight-pending' : 'weight-reading'}
                  cx={x(p.x)} cy={y(p.weight!)} r={p.pending ? 5 : 2.5} fill={p.pending ? 'none' : sc.data.weighIn}
                  stroke={p.pending ? sc.data.pending : 'none'} strokeWidth={1.5} strokeDasharray={p.pending ? '3 2.4' : undefined} />)}
                {last.count > 1 && <Circle testID="weight-latest" cx={x(last.x)} cy={y(last.y)} r={5}
                  fill={missed ? sc.surface.masthead : sc.data.trend}
                  stroke={missed ? sc.data.trend : sc.textOnAccent} strokeWidth={1.5} />}
                {selected && <Line testID="weight-cursor" x1={x(selected.x)} x2={x(selected.x)} y1={16} y2={bottom}
                  stroke={sc.data.weighIn} strokeWidth={1} />}
              </>
            ),
          }} />
      </Animated.View>
      {phoneLine ? <View testID="weight-phone-line" style={styles.phone}>
        <Ionicons name="phone-portrait-outline" size={18} color={sc.data.pending} />
        <Text style={[typography.body, text, styles.grow]}>{phoneLine}</Text>
      </View> : null}
      {last.count === 1 ? <Text style={[styles.caption, text]}>The trend line starts at your second weigh-in.</Text> : <>
        {!overview && <View style={styles.legend}>{legend.map(([name, color, kind]) => <View key={name} style={styles.key}>
          <Svg width={20} height={12} accessible={false}>
            {kind === 'dot' ? <Circle cx={10} cy={6} r={2.5} fill={color} /> :
              <Line x1={0} x2={20} y1={6} y2={6} stroke={color} strokeWidth={kind === 'band' ? 8 : 2}
                strokeDasharray={kind === 'dash' ? '3 3' : undefined} />}
          </Svg><Text style={[styles.caption, text]}>{name}</Text>
        </View>)}</View>}
        {band && <Text style={[styles.caption, text]}>{range}</Text>}
        {missed && lastReading && <Text style={[styles.caption, text]}>No weigh-ins since {date(lastReading.x)}. Your trend is kept where it was.</Text>}
        {!overview && <Text style={[styles.caption, text]}>Touch and hold the chart to read any day.</Text>}
      </>}
    </View>
    {!overview && <Text style={[styles.caption, { color: sc.textPrimary, padding: 24 }]}>
      Each weigh-in moves your trend a tenth of the way toward it, so one high or low morning barely moves the line. The band is your usual day-to-day range.
    </Text>}
    </View>
  );
}
const styles = StyleSheet.create({
  caption: { ...typography.body, fontSize: 13, lineHeight: 20, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: { borderRadius: radius.button, padding: 10, marginBottom: 12 },
  callout: { position: 'absolute', alignItems: 'flex-end' },
  pill: { borderRadius: radius.button, paddingHorizontal: 10, paddingVertical: 2 },
  phone: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 8 },
  grow: { flex: 1 },
});
