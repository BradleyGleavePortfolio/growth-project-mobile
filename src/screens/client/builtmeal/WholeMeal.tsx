/** BOWL-PAGES: the look at the whole meal: each step with what was picked and its calories, and the day with this meal in it. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import { MixDrawing, PartDrawing, PlateDrawing, StartDrawing, Tray } from '../../../components/builtMeal/MealDrawing';
import { movesOn, picksOf, startOf, startTotal, startWords, stepsOf, totalOf } from '../../../lib/builtMeal/rules';
import type { BuiltMeal, Menu } from '../../../lib/builtMeal/types';
import { dayLeft } from '../../../utils/log/foodTimeline';
import { useTheme } from '../../../theme/ThemeProvider';
import { gold, layout, radius, typography, withAlpha } from '../../../theme/tokens';
import { HUGE, LARGE, type } from './frame';
import { Source, Toggle } from './steps';
import { asPicked, leftWords, num, numberless, startHasKcal, stepKcal, stepWords } from './words';

export interface Day { today: boolean; target: { kcal: number; protein_g: number }; eaten: { kcal: number; protein_g: number }; meals: { label: string; kcal: number }[] }

/** What the day says once this meal is logged (dayLeft); `left` is below 0 where it passes the target. */
export function leftWith(day: Day, meal: { kcal: number; protein_g: number }): { left: number; protein: number } {
  const fuel = (x: { kcal: number; protein_g: number }) => ({ calories: x.kcal, protein: x.protein_g });
  const after = dayLeft(fuel(day.target), fuel(day.eaten), fuel(meal));
  return after ? { left: after.over ? -after.kcal : after.kcal, protein: after.protein } : { left: 0, protein: 0 };
}

const ART = 58;

export default function WholeMeal({ menu, meal, was, day, usual, scale, onOpen }: {
  menu: Menu; meal: BuiltMeal; /** The meal this page was opened with: what is different now is marked. */ was?: BuiltMeal; day: Day | null; scale: number; onOpen: (key: string) => void;
  /** `same`: this meal is the usual already. `kcal`: of the usual there is. No `onToggle`: it is said, without a switch. */
  usual?: { kcal?: number; same: boolean; on: boolean; onToggle?: () => void };
}) {
  const sc = useTheme().semanticColors;
  const [ink, muted] = [{ color: sc.textPrimary }, { color: sc.textMuted }];
  const start = startOf(menu, meal);
  const steps = start ? stepsOf(menu, meal) : stepsOf(menu, { start: menu.start.choices[0].key });
  const kcal = totalOf(menu, meal).kcal;
  // A length has no calories of its own: it is said with its bread.
  const joined = !!start && !startHasKcal(menu, start) && movesOn(steps[0]);
  const usualLabel = usual?.same ? `Your usual at ${menu.name}` : 'Make this your usual';
  const beside = usual?.kcal !== undefined && !usual.same ? usualWords(kcal, usual.kcal) : '';

  const line = (key: string, label: string, art: React.ReactNode, said: string, n: string | null, more: { list?: string; changed?: boolean; notes?: string[] } = {}) => (
    <HapticPressable key={key} onPress={() => onOpen(key)} disableAnimation accessibilityRole="button" testID={`built-line-${key}`}
      accessibilityLabel={[label, said, more.list?.replace(/\.$/, ''), more.changed ? 'changed' : '', n === null ? '' : `${n} kcal`, ...(more.notes ?? [])].filter(Boolean).join(', ')} accessibilityHint="Opens this step"
      style={[s.line, { borderBottomColor: sc.border }, (more.list || more.notes?.length) ? s.top : null]}>
      {scale >= HUGE ? null : art}
      <View style={s.grow}>
        <View style={s.head}>
          <Text style={[type.over, s.shrink, muted]}>{label}</Text>
          <View style={s.kcal}>{n === null ? null : <Text style={[type.kcal, s.n, ink]}>{n}<Text style={[type.small, muted]}> kcal</Text></Text>}<Ionicons name="chevron-forward" size={17} color={sc.textMuted} /></View>
        </View>
        <View style={s.said}>
          <Text maxFontSizeMultiplier={HUGE} style={[type.name, s.shrink, ink]}>{said}</Text>
          {more.changed ? <Text style={[type.small, s.tag, { color: gold[800], backgroundColor: gold[100] }]}>Changed</Text> : null}
        </View>
        {more.list ? <Text style={[type.meta, muted]}>{more.list}</Text> : null}
        {more.notes?.map((words) => <Text key={words} style={[type.meta, muted]}>{words}</Text>)}
      </View>
    </HapticPressable>
  );
  const none = <Tray look={null} style={s.none} />;
  const art = (keys: string[], shared: boolean) => (keys.length === 0 ? none : keys.length === 1 ? <PartDrawing menu={menu} part={keys[0]} size={ART} />
    : shared && keys.length === 2 ? <View style={s.plate}><PlateDrawing menu={menu} parts={keys} size={50} /></View> : <MixDrawing menu={menu} parts={keys} size={ART} />);

  return (
    <View>
      {joined ? null : line(menu.start.key, menu.start.short, start ? <StartDrawing menu={menu} start={start.key} size={ART} /> : none, start ? startWords(menu, meal) : 'Nothing yet', start ? num(startTotal(menu, meal).kcal) : null,
        { changed: !!was && (was.start !== meal.start || was.count !== meal.count) })}
      {steps.map((step, i) => {
        const keys = step.groups.flatMap((g) => picksOf(meal, g)).map((p) => p.part);
        const { said, list } = start ? stepWords(menu, meal, step, joined && i === 0 ? startWords(menu, meal) : '') : { said: 'Nothing yet', list: '' };
        const notes = numberless(menu, meal, step).map((name) => `${menu.name} gives no number for ${name}. It is not in the total.`);
        // Nothing was swapped or left out: the meal as it comes.
        const asItComes = keys.length === 0 && !!start && (!!step.comes_with || step.groups.every((g) => g.parts.every((p) => menu.parts[p.part].kind === 'none')));
        return line(step.key, step.short, asItComes ? <StartDrawing menu={menu} start={meal.start} size={ART} /> : art(keys, step.groups.length === 1 && !!step.groups[0].shared), said, start && !(asItComes && step.comes_with) ? stepKcal(menu, meal, step) : null,
          { list, notes, changed: !!was && (asPicked(was, step) !== asPicked(meal, step) || (joined && i === 0 && was.start !== meal.start)) });
      })}
      {usual && !usual.onToggle ? (
        <View style={[s.usual, { borderColor: sc.border }]} testID="built-is-usual"><Text style={[type.label, s.grow, ink]}>{usualLabel}</Text></View>
      ) : usual ? (
        <HapticPressable onPress={usual.onToggle} disableAnimation accessibilityRole="switch" accessibilityState={{ checked: usual.on }} accessibilityLabel={beside ? `${usualLabel}. ${beside}` : usualLabel} style={[s.usual, { borderColor: sc.border }]} testID="built-usual">
          <View style={s.grow}><Text style={[type.label, ink]}>{usualLabel}</Text>{beside ? <Text style={[type.small, muted]}>{beside}</Text> : null}</View>
          <Toggle on={usual.on} />
        </HapticPressable>
      ) : null}
      {day && start ? <DayCard day={day} kcal={kcal} protein={totalOf(menu, meal).protein_g} noun={start.noun} scale={scale} /> : null}
      <Source menu={menu} />
    </View>
  );
}

const usualWords = (kcal: number, usual: number): string =>
  (kcal === usual ? 'The same calories as your usual.' : `${num(Math.abs(kcal - usual))} kcal ${kcal > usual ? 'more' : 'less'} than your usual of ${num(usual)}.`);

/** The day as one bar: eaten, this meal, left. */
function DayCard({ day, kcal, protein, noun, scale }: { day: Day; kcal: number; protein: number; noun: string; scale: number }) {
  const sc = useTheme().semanticColors;
  const on = { color: sc.textOnAccent };
  const soft = withAlpha(sc.textOnAccent, 0.86);
  const { left, protein: protLeft } = leftWith(day, { kcal, protein_g: protein });
  const before = day.meals.length === 1 ? day.meals[0].label : 'So far';
  const parts = [
    { key: 'before', words: `${before} ${num(Math.round(day.eaten.kcal))}`, n: day.eaten.kcal, color: sc.data.plannedOnDark },
    { key: 'this', words: `This ${noun} ${num(kcal)}`, n: kcal, color: gold[300] },
    { key: 'left', words: `Left ${num(left)}`, n: left, color: withAlpha(sc.textOnAccent, 0.3) },
  ].filter((p) => p.n > 0);
  return (
    <View style={[s.day, { backgroundColor: sc.surface.forestBand }]} testID="built-day" accessible
      accessibilityLabel={[leftWords(left, day.today), protLeft > 0 ? `${num(protLeft)} g protein left` : 'protein reached', ...parts.map((p) => p.words)].join(', ')}>
      <View style={s.dayHead}>
        <Text maxFontSizeMultiplier={1.3} style={[typography.h2, s.dayTitle, on]}>{leftWords(left, day.today)}</Text>
        <Text style={[type.meta, on]}>{protLeft > 0 ? `${num(protLeft)} g protein left` : 'Protein reached'}</Text>
      </View>
      <View style={s.bar}>{parts.map((p) => <View key={p.key} style={[s.piece, { flexGrow: p.n, backgroundColor: p.color }]} />)}</View>
      <View style={[s.legend, scale >= LARGE && s.legendTall]}>
        {parts.map((p) => <View key={p.key} style={s.item}><View style={[s.square, { backgroundColor: p.color }]} /><Text style={[type.small, s.shrink, { color: soft }]}>{p.words}</Text></View>)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  top: { alignItems: 'flex-start' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  kcal: { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: -4 },
  n: { fontSize: 15 },
  said: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 },
  tag: { borderRadius: radius.chip, paddingHorizontal: 9, paddingVertical: 2, overflow: 'hidden' },
  none: { width: ART, height: ART * 0.72 },
  plate: { width: ART, alignItems: 'center' },
  usual: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 16, paddingVertical: 12, marginTop: 14 },
  day: { borderRadius: radius.card, paddingHorizontal: 18, paddingVertical: 15, marginTop: 14 },
  dayHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 8 },
  dayTitle: { fontSize: 23, lineHeight: 29, letterSpacing: 0.2, fontVariant: ['lining-nums'] },
  bar: { flexDirection: 'row', gap: 3, marginTop: 11, height: 8, borderRadius: radius.chip, overflow: 'hidden' },
  piece: { flexBasis: 0, minWidth: 4 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 10, rowGap: 2, marginTop: 9 },
  legendTall: { flexDirection: 'column' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  square: { width: 9, height: 9, borderRadius: layout.footerItemGap / 3 },
});
