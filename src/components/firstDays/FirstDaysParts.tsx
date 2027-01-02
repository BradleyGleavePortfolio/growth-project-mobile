/** THIRTY-DAYS: what the client's pages and the coach's share: the green top, the 30 dots, a counted line, the averages and the scans. */
import React from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { FirstDays, FirstDaysWeek, Scan } from '../../api/firstDaysApi';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, layout, radius, spacing, typography } from '../../theme/tokens';
import { TextLink, useScreenInsets } from '../../ui';
import { HapticService } from '../../ui/haptics/haptics.service';
import { usePullToRefresh } from '../../ui/layout/StyleCPage';
import { formatDate } from '../../utils/date';
import { useStatusBarBand } from '../StatusBarBand';
import { changeWords, columns, fourOf, goalName, kept, leftOut, sameGoal, scanNumber, weekName, type Told } from './firstDaysWords';

const SEMI = { fontFamily: 'Inter_600SemiBold', fontWeight: '600' as const };
const LINING = { fontVariant: ['lining-nums' as const] };

/** `coach`: the deep green of the coach's pages; without it Home's. `beside`: small words next to the title. */
export function FirstDaysTop({ eyebrow, title, beside, line, coach = false, onBack, children }: {
  eyebrow?: string; title: string; beside?: string; line?: string | null; coach?: boolean; onBack: () => void; children?: React.ReactNode;
}) {
  const sc = useTheme().semanticColors;
  const ground = coach ? sc.surface.masthead : sc.surface.forestBand;
  const top = useScreenInsets().top + layout.statusBarGap;
  useStatusBarBand(ground);
  const words = { color: sc.textOnMastheadMuted };
  return (
    <View style={[s.top, { backgroundColor: ground, paddingTop: top }]}>
      <View style={[s.pull, { backgroundColor: ground }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no" />
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} hitSlop={8} style={({ pressed }) => [s.back, pressed && s.pressed]} testID="first-days-back">
        <Ionicons name="chevron-back" size={24} color={sc.textOnAccent} />
      </Pressable>
      {eyebrow ? <Text maxFontSizeMultiplier={1.4} style={[typography.eyebrow, coach ? { color: sc.data.leaf } : words]}>{eyebrow}</Text> : null}
      <View style={s.titleRow}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[coach || !beside && !children ? typography.h1 : typography.display, LINING, s.title, { color: sc.textOnAccent }]}>{title}</Text>
        {beside ? <Text maxFontSizeMultiplier={1.4} style={[typography.body, words]}>{beside}</Text> : null}
      </View>
      {line ? <Text style={[typography.bodySmall, words]}>{line}</Text> : null}
      {children}
    </View>
  );
}

const ROW = 15;
/** One dot for each day: full when it is over, a gold ring for today. */
export function ThirtyDots({ day, of, done }: Pick<FirstDays, 'day' | 'of' | 'done'>) {
  const sc = useTheme().semanticColors;
  const dot = (n: number) => {
    const over = done || n < day;
    const ring = { borderColor: n === day ? sc.data.peak : sc.data.plannedOnDark };
    return <View key={n} testID={`day-dot-${over ? 'over' : n === day ? 'today' : 'ahead'}`} style={[s.dot, over ? { backgroundColor: sc.data.leaf } : [s.ring, n === day && s.today, ring]]} />;
  };
  const rows = Array.from({ length: Math.ceil(of / ROW) }, (_, r) => Array.from({ length: Math.min(ROW, of - r * ROW) }, (__, i) => dot(r * ROW + i + 1)));
  return (
    <>
      <View style={s.dots} accessible accessibilityRole="image" accessibilityLabel={done ? `All ${of} days are over` : `Today is day ${day} of ${of}`} testID="thirty-dots">
        {rows.map((row, i) => <View key={i} style={s.dotRow}>{row}</View>)}
      </View>
      {done ? null : <Text style={[typography.bodySmall, { color: sc.textOnMastheadMuted }]}>A full dot is a day gone by. The gold ring is today.</Text>}
    </>
  );
}

/** One thing that is counted: its name, what there is to say and do, and the number at the right. */
export function CountedLine({ title, told, first = false, children, testID }: { title: string; told: Told; /** Of the page: no line over it. */ first?: boolean; children?: React.ReactNode; testID: string }) {
  const sc = useTheme().semanticColors;
  return (
    <View style={[s.part, { borderTopColor: sc.border }, first && s.first]} testID={testID}>
      <View style={s.line}>
        <View style={s.grow} accessible accessibilityLabel={[title, told.value, told.line].filter(Boolean).join(', ')}>
          <Text style={[typography.bodyMd, SEMI, { color: sc.textPrimary }]}>{title}</Text>
          {told.line ? <Text style={[typography.body, { color: sc.textPrimary }]}>{kept(told.line)}</Text> : null}
        </View>
        {told.value ? <Text importantForAccessibility="no" accessibilityElementsHidden maxFontSizeMultiplier={1.5} style={[typography.h2, LINING, s.value, { color: sc.textPrimary }]}>{told.value}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** A part of the page under a hairline, with its name. */
export function Part({ title, children, testID }: { title: string; children: React.ReactNode; testID: string }) {
  const sc = useTheme().semanticColors;
  return (
    <View style={[s.part, { borderTopColor: sc.border }]} testID={testID}>
      <Text accessibilityRole="header" style={[typography.bodyMd, SEMI, { color: sc.textPrimary }]}>{title}</Text>
      {children}
    </View>
  );
}

/** A part that opens a page. */
export function OpenPart({ title, line, onPress, testID }: { title: string; line: string; onPress: () => void; testID: string }) {
  const sc = useTheme().semanticColors;
  return (
    <Pressable onPress={() => { void HapticService.selection(); onPress(); }} accessibilityRole="button" accessibilityLabel={`${title}. ${line}`} testID={testID}
      style={({ pressed }) => [s.part, s.line, { borderTopColor: sc.border }, pressed && s.pressed]}>
      <View style={s.grow}>
        <Text style={[typography.bodyMd, SEMI, { color: sc.textPrimary }]}>{title}</Text>
        <Text style={[typography.body, { color: sc.textPrimary }]}>{line}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={sc.textMuted} />
    </Pressable>
  );
}

export const Quiet = ({ children }: { children: string }) => <Text style={[typography.bodySmall, { color: colors.graphite }]}>{children}</Text>;
/** A link whose first letter stands under the words over it. */
export const Under = ({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) => <TextLink label={label} tone="accent" align="start" style={s.link} onPress={onPress} testID={testID} />;

/** The four averages of one week, each beside its goal. */
export function FourNumbers({ week }: { week: FirstDaysWeek }) {
  const ink = { color: useTheme().semanticColors.textPrimary };
  const left = leftOut([week]);
  return (
    <>
      <View style={s.four}>
        {fourOf(week).map(({ label, is, goal }) => (
          <View key={label} style={s.one} accessible accessibilityLabel={[label, is, goal].filter(Boolean).join(', ')}>
            <Text style={[typography.bodySmall, SEMI, ink]}>{label}</Text>
            <Text style={[typography.bodySmall, ink]}>{goal ? kept(`${is} (${goal})`) : is}</Text>
          </View>
        ))}
      </View>
      {left ? <Quiet>{left}</Quiet> : null}
    </>
  );
}

const KEYS = { two: ['calories', 'protein_g'], four: ['calories', 'protein_g', 'carbs_g', 'fat_g'] } as const;
const HEADS = { calories: 'Calories', protein_g: 'Protein', carbs_g: 'Carbs', fat_g: 'Fat' } as const;

/** The client's table: a line for each week, calories and protein, then the goal. */
export function WeekTable({ page, head = 'Average a day' }: { page: FirstDays; head?: string }) {
  const sc = useTheme().semanticColors;
  const ink = { color: sc.textPrimary };
  const left = leftOut(page.weeks);
  const row = (name: string, cells: string[], look: 'head' | 'week' | 'goal') => (
    <View key={name} accessible accessibilityLabel={look === 'head' ? name : `${name}, ${cells.length === 2 ? `${cells[0]} calories, ${cells[1]} of protein` : cells[0]}`}
      style={[s.row, { borderBottomColor: sc.border }, look === 'goal' && [s.goal, { backgroundColor: colors.cream }]]}>
      <Text style={[typography.bodySmall, s.grow, ink, look === 'goal' && SEMI]}>{name}</Text>
      {cells.map((cell, i) => <Text key={i} style={[typography.bodySmall, cells.length === 2 && s.cell, s.right, ink, look === 'goal' && SEMI]}>{cell}</Text>)}
    </View>
  );
  return (
    <View testID="first-days-weeks">
      {row(head, KEYS.two.map((k) => HEADS[k]), 'head')}
      {page.weeks.filter((w) => w.days).map((w) => row(weekName(w, true), w.food?.average ? columns(w.food.average, KEYS.two, true) : ['No food added'], 'week'))}
      {page.goal ? row(goalName(page, 'Your goal'), columns(page.goal, KEYS.two, true), 'goal') : null}
      {left ? <Quiet>{left}</Quiet> : null}
    </View>
  );
}

/** The coach's table: the four averages of each week under its own workouts and days of food, below the goal. */
export function CoachTable({ page, lines }: { page: FirstDays; lines: (w: FirstDaysWeek) => string }) {
  const sc = useTheme().semanticColors;
  const ink = { color: sc.textPrimary };
  const left = leftOut(page.weeks);
  const four = (cells: string[], style?: object) => (
    <View style={s.columns} accessible accessibilityLabel={KEYS.four.map((k, i) => `${HEADS[k]} ${cells[i]}`).join(', ')}>
      {cells.map((cell, i) => <Text key={i} style={[typography.bodySmall, s.column, i > 0 && s.right, ink, style]}>{cell}</Text>)}
    </View>
  );
  const block = (name: string, line: string | null, children: React.ReactNode) => (
    <View key={name} style={[s.block, { borderBottomColor: sc.border }]}>
      <Text style={[typography.bodySmall, ink]}><Text style={SEMI}>{name}</Text>{line ? `   ${line}` : ''}</Text>
      {children}
    </View>
  );
  return (
    <View testID="first-days-weeks">
      <View style={[s.block, { borderBottomColor: sc.border }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{four(KEYS.four.map((k) => HEADS[k]))}</View>
      {page.goal ? block(goalName(page, 'Goal'), null, four(columns(page.goal, KEYS.four))) : null}
      {page.weeks.map((w) => block(weekName(w), lines(w), <>
        {w.food?.average ? four(columns(w.food.average, KEYS.four)) : null}
        {w.goal && page.goal && !sameGoal(w.goal, page.goal) ? <><Quiet>Goal that week</Quiet>{four(columns(w.goal, KEYS.four), { color: colors.graphite })}</> : null}
      </>))}
      {left ? <Quiet>{left}</Quiet> : null}
    </View>
  );
}

/** Both scans side by side, and the difference in plain words: no better, no worse. `onChange`: a tap on a day changes that scan. */
export function ScanTable({ scans, onChange }: { scans: NonNullable<FirstDays['scans']>; onChange?: (which: Scan) => void }) {
  const sc = useTheme().semanticColors;
  const { width, fontScale } = useWindowDimensions();
  const over = width / fontScale < 320; // the name of a line goes over its numbers, which then share the whole width
  const at = [over ? s.third : s.cell, over ? [s.third, s.right] : [s.cell, s.right], over ? [s.third, s.right] : [s.cell, s.change, s.right]];
  const ink = { color: sc.textPrimary };
  const { first, second } = scans;
  if (!first || !second) return null;
  const head = (which: Scan, day: string) => {
    const word = <Text style={[typography.bodySmall, ink, onChange && s.tapped]}>{formatDate(day, 'short')}</Text>;
    const place = [at[which === 'first' ? 0 : 1], over && which === 'first' ? null : s.end];
    return onChange ? (
      <Pressable style={[place, s.dayTap]} onPress={() => onChange(which)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Change the scan of ${formatDate(day, 'long')}`} testID={`scan-change-${which}`}>{word}</Pressable>
    ) : <View style={place}>{word}</View>;
  };
  const row = (name: string, a: number | null, b: number | null, last = false) => (a === null && b === null ? null : (
    <View key={name} style={[s.block, { borderBottomColor: sc.border }, last && s.last]} accessible
      accessibilityLabel={`${name}: ${a === null ? 'not on the first sheet' : scanNumber(a)}, then ${b === null ? 'not on the second sheet' : scanNumber(b)}${a !== null && b !== null ? `, ${changeWords(a, b)}` : ''}`}>
      {over ? <Text style={[typography.bodySmall, ink]}>{name}</Text> : null}
      <View style={s.scan}>
        {over ? null : <Text style={[typography.bodySmall, s.grow, ink]}>{name}</Text>}
        {[a, b].map((n, i) => <Text key={i} maxFontSizeMultiplier={1.5} style={[typography.h3, LINING, at[i], !over && s.right, ink]}>{n === null ? '-' : scanNumber(n)}</Text>)}
        <Text style={[typography.bodySmall, at[2], ink]}>{a !== null && b !== null ? changeWords(a, b) : ''}</Text>
      </View>
    </View>
  ));
  return (
    <View testID="first-days-scans">
      <View style={[s.scan, s.scanHead, { borderBottomColor: sc.border }]}>
        {over ? null : <View style={s.grow} />}
        {head('first', first.day)}
        {head('second', second.day)}
        <Text style={[typography.bodySmall, at[2], ink]}>Change</Text>
      </View>
      {row('Body fat, %', first.body_fat_pct, second.body_fat_pct, first.lean_mass_lb === null && second.lean_mass_lb === null)}
      {row('Lean mass, lb', first.lean_mass_lb, second.lean_mass_lb, true)}
    </View>
  );
}

/** The pull of these pages, in the color of the green it is pulled from. */
export function usePull(refetch: () => Promise<unknown>) {
  const sc = useTheme().semanticColors;
  const { pulling, onRefresh } = usePullToRefresh(refetch);
  return <RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={sc.textOnAccent} colors={[sc.accent]} />;
}

const s = StyleSheet.create({
  top: { marginHorizontal: -layout.gutter, paddingHorizontal: layout.gutter, paddingBottom: 20, gap: 6, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  pull: { position: 'absolute', left: 0, right: 0, bottom: '100%', height: 1000 },
  back: { width: layout.touchMin, height: layout.touchMin, marginLeft: -7, justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.md },
  title: { flexShrink: 1 },
  dots: { gap: 10, paddingVertical: 8, maxWidth: 420 },
  dotRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dot: { width: 13, height: 13, borderRadius: 7 },
  ring: { borderWidth: 1 },
  today: { borderWidth: 2, transform: [{ scale: 1.15 }] },
  part: { paddingVertical: 16, borderTopWidth: StyleSheet.hairlineWidth, gap: 2 },
  first: { borderTopWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1, minWidth: 0 },
  value: { fontSize: 26, lineHeight: 33, letterSpacing: 0.3 },
  link: { marginLeft: -4 },
  four: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, columnGap: spacing.md, marginTop: 8 },
  one: { flexGrow: 1, flexBasis: '44%', minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: layout.touchMin, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  goal: { borderBottomWidth: 0, marginHorizontal: -8, paddingHorizontal: 8, marginBottom: spacing.sm, borderRadius: 8 },
  cell: { minWidth: 72 },
  right: { textAlign: 'right' },
  columns: { flexDirection: 'row' },
  column: { flex: 1 },
  block: { paddingVertical: 10, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  scan: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  last: { borderBottomWidth: 0, paddingBottom: 0 },
  scanHead: { minHeight: layout.touchMin, borderBottomWidth: StyleSheet.hairlineWidth },
  third: { flex: 1, minWidth: 0 },
  end: { alignItems: 'flex-end' },
  dayTap: { minHeight: layout.touchMin, justifyContent: 'center' },
  tapped: { textDecorationLine: 'underline' },
  change: { minWidth: 78 },
});
