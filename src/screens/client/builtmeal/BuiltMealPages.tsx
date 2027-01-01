/**
 * BOWL-PAGES: the restaurant builder's pages: one screen for every chain, fed by its menu. A step at a time in the order of the
 * counter, the running total always in sight, and at the end the look at the whole meal. It saves nothing and reads nothing: the
 * day, the usual and the saving come from the screen around it (BuiltMealScreen).
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useStatusBarBand } from '../../../components/StatusBarBand';
import { canLog, changeStart, firstMissing, isBare, missingIn, movesOn, pickOf, sameMeal, startOf, startTotal, stepsOf, tapPart, totalOf } from '../../../lib/builtMeal/rules';
import type { BuiltMeal, Menu, MenuStep } from '../../../lib/builtMeal/types';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius } from '../../../theme/tokens';
import { PrimaryButton, TextLink } from '../../../ui';
import { Foot, Head, HUGE, LARGE, Total, type, type Stop } from './frame';
import { AmountSheet, PartRows, StartRows, Trays } from './steps';
import WholeMeal, { type Day } from './WholeMeal';
import { leadWords, lower, num, onward, startHasKcal, stepKcal, waitsFor } from './words';

export interface BuiltMealPagesProps {
  menu: Menu;
  /** Given: opens on the look at the whole meal. None: the first step. */
  meal?: BuiltMeal;
  /** What is left = target - eaten - this meal. Null: nothing is said about it. */
  day: Day | null;
  mealLabel: string;
  /** A line of the day is rewritten; its old numbers are already out of `day.eaten`. */
  changing?: boolean;
  usual?: { kcal: number; meal: BuiltMeal } | null;
  /** The server takes "off" too, so the switch always stands there. `first`: with no usual yet it stands on. Null: only "on" can be stored. */
  choice?: { first: boolean } | null;
  saving: boolean;
  problem?: string | null;
  /** `makeUsual`: what the switch says; none when nothing is to be stored of it. */
  onLog: (meal: BuiltMeal, makeUsual?: boolean) => void;
  onMoveOrDelete?: () => void;
  onClose: () => void;
}

const WHOLE = 'whole';

export default function BuiltMealPages({ menu, meal: opened, day, mealLabel, changing, usual, choice, saving, problem, onLog, onMoveOrDelete, onClose }: BuiltMealPagesProps) {
  const sc = useTheme().semanticColors;
  useStatusBarBand(sc.surface.forestBand);
  const { width, height, fontScale } = useWindowDimensions();
  const scale = fontScale || 1;
  const first = menu.start.key;
  const [meal, set] = useState<BuiltMeal>(opened ?? { start: '', picks: [] });
  // The pages behind this one, the newest last.
  const [trail, setTrail] = useState<string[]>([opened ? WHOLE : first]);
  const [sheet, setSheet] = useState<string | null>(null);
  // What was tapped, for the usual itself or for another meal: turning one off says nothing about the other.
  const [tapped, setTapped] = useState<{ same: boolean; on: boolean } | null>(null);
  const scroll = useRef<ScrollView>(null);
  const room = useRef(0);

  const here = trail[trail.length - 1];
  const start = startOf(menu, meal);
  const steps = stepsOf(menu, start ? meal : { start: menu.start.choices[0].key });
  const at = steps.findIndex((s) => s.key === here);
  const step: MenuStep | undefined = steps[at];
  const noun = start?.noun ?? menu.start.choices[0].noun;
  const nameOf = (key: string): string => steps.find((s) => s.key === key)?.title ?? `Your ${noun}`;

  const same = !!usual && sameMeal(menu, meal, usual.meal);
  const isUsual = tapped?.same === same ? tapped.on : !!choice && (same || (!usual && choice.first));
  const onUsual = choice || (usual && !same) ? () => setTapped({ same, on: !isUsual }) : undefined;

  const total = totalOf(menu, meal);
  const left = day ? Math.round(day.target.kcal - day.eaten.kcal - total.kcal) : null;
  const today = day?.today ?? true;

  const turn = (next: string[]) => { setSheet(null); setTrail(next); scroll.current?.scrollTo({ y: 0, animated: false }); };
  const go = (key: string) => turn([...trail.filter((k) => k !== key || k === WHOLE), key]);
  /** On from a step: to the next one, or straight back to the whole meal when that is where this step was opened from. */
  const onFrom = (key: string, with_: BuiltMeal) => {
    const all = stepsOf(menu, with_);
    const missing = firstMissing(menu, with_)?.key;
    const next = trail.includes(WHOLE) ? missing ?? WHOLE : all[all.findIndex((s) => s.key === key) + 1]?.key ?? missing ?? WHOLE;
    turn(next === WHOLE && trail.includes(WHOLE) ? trail.slice(0, trail.indexOf(WHOLE) + 1) : [...trail.filter((k) => k !== next && (k === first || k === WHOLE || all.some((s) => s.key === k))), next]);
  };
  const nextOf = (key: string): string => {
    const missing = start && firstMissing(menu, meal)?.key;
    return trail.includes(WHOLE) ? missing && missing !== key ? missing : WHOLE : steps[steps.findIndex((s) => s.key === key) + 1]?.key ?? WHOLE;
  };
  const back = () => { if (sheet) setSheet(null); else if (trail.length > 1) turn(trail.slice(0, -1)); else onClose(); };
  const latest = useRef(back);
  latest.current = back;
  useEffect(() => { const sub = BackHandler.addEventListener('hardwareBackPress', () => { latest.current(); return true; }); return () => sub.remove(); }, []);

  const title = here === WHOLE ? `Your ${noun}` : step?.title ?? menu.start.title;
  const spoken = useRef(here);
  useEffect(() => { if (spoken.current !== here) { spoken.current = here; AccessibilityInfo.announceForAccessibility(title); } }, [here, title]);

  const pickStart = (key: string) => {
    const same = meal.start === key;
    const next = same ? meal : changeStart(menu, meal, key);
    set(next);
    // Tacos stay for "How many did you have?".
    if (!startOf(menu, next)?.count || (same && trail.includes(WHOLE))) onFrom(first, next);
  };
  const pickRow = (part: string) => {
    const next = pickOf(meal, part) ? meal : tapPart(menu, meal, part);
    set(next);
    if (step && movesOn(step)) onFrom(step.key, next);
  };

  // ─── The counter ────────────────────────────────────────────────────────
  const whole = trail.includes(WHOLE);
  const reached = whole ? steps.length : Math.max(at, ...trail.map((k) => steps.findIndex((s) => s.key === k)));
  const blocked = start ? steps.findIndex((s) => missingIn(meal, s)) : 0;
  const stops: Stop[] = [
    { key: first, label: menu.start.short, open: true, state: here === first ? 'now' : start ? 'done' : 'ahead' },
    ...steps.map((s, i): Stop => ({ key: s.key, label: s.short, open: !!start && (blocked < 0 || i <= blocked),
      state: here === s.key ? 'now' : start && !isBare(meal, s) ? 'done' : start && i < reached && !missingIn(meal, s) ? 'skipped' : 'ahead' })),
  ];

  // ─── What is on the page ────────────────────────────────────────────────
  const common = { menu, meal, set, scale, width };
  const lead: [string, string] | undefined = here === WHOLE ? (start ? undefined : ['Nothing is in it yet.', `Start with the ${lower(menu.start.short)}.`]) : step ? leadWords(menu, meal, step, nameOf(nextOf(step.key)))
    : start?.count ? ['How many did you have?', ''] : [`One tap, then on to ${lower(steps[0].title)}.`, ''];
  const numbers = here === WHOLE ? { ...total } : undefined;
  const head = <Head menu={menu} meal={meal} title={title} lead={lead} total={numbers} stops={stops} scale={scale} width={width} onBack={back} onGo={go} />;
  // Where the head would take most of a low page, it scrolls along.
  const along = scale >= HUGE || height < 620 || (here === WHOLE && scale >= LARGE);
  const page = here === WHOLE ? (
    <WholeMeal menu={menu} meal={meal} was={opened} day={day} scale={scale} onOpen={go}
      usual={(usual || choice) && start && canLog(menu, meal) ? { kcal: usual?.kcal, same, on: isUsual, onToggle: onUsual } : undefined} />
  ) : step ? (
    <>
      <SoFar menu={menu} meal={meal} steps={steps.slice(0, at)} shown={steps.length > 3 && scale < LARGE} />
      {step.layout === 'rows' ? <PartRows {...common} step={step} onPick={pickRow} /> : <Trays {...common} step={step} onAmount={setSheet} />}
    </>
  ) : <StartRows {...common} onPick={pickStart} onShown={(bottom) => { if (!along) scroll.current?.scrollTo({ y: Math.max(0, bottom + 36 - room.current), animated: false }); }} />;
  const body = (
    <View style={[s.paper, { backgroundColor: sc.bgPrimary }]}>
      {scale >= LARGE && here !== WHOLE && lead ? <Text style={[type.meta, s.lead, { color: sc.textMuted }]}>{lead.filter(Boolean).join('\n')}</Text> : null}
      {page}
    </View>
  );
  // ─── The foot ───────────────────────────────────────────────────────────
  const ready = canLog(menu, meal);
  const stays = here !== WHOLE && (step ? !movesOn(step) || !missingIn(meal, step) : !!start);
  const next = step ? nextOf(step.key) : nextOf(first);
  const foot = here === WHOLE ? (
    <Foot>
      {problem ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[type.meta, s.problem, { color: sc.textPrimary }]}>{problem}</Text> : null}
      {ready ? <PrimaryButton label={changing ? 'Save changes' : `Log to ${lower(mealLabel)}`} wrap loading={saving} onPress={() => onLog(meal, choice || isUsual ? isUsual : undefined)} testID="built-log" />
        : <PrimaryButton label={`${waitsFor(menu, meal)} \u2192`} accessibilityLabel={waitsFor(menu, meal)} wrap onPress={() => go(start ? firstMissing(menu, meal)?.key ?? steps[0].key : first)} testID="built-first" />}
      {changing && onMoveOrDelete ? <TextLink label="Move or delete" tone="muted" underline disabled={saving} onPress={onMoveOrDelete} testID="built-move-delete" /> : null}
    </Foot>
  ) : sheet ? <Total total={total} left={left} today={today} scale={scale} width={width} on={{ label: 'Done', onPress: () => setSheet(null), testID: 'built-done' }} />
    : <Total total={total} left={left} today={today} scale={scale} width={width} onWhole={() => go(WHOLE)}
      on={stays ? { label: onward(meal, step, next === WHOLE ? `See your ${noun}` : nameOf(next)), arrow: true, disabled: !!step && !!missingIn(meal, step), onPress: () => onFrom(step?.key ?? first, meal) } : undefined} />;

  return (
    <View style={[s.screen, { backgroundColor: sc.surface.forestBand }]} testID="built-meal">
      <View style={s.grow}>
        <View style={s.grow} accessibilityElementsHidden={!!sheet} importantForAccessibility={sheet ? 'no-hide-descendants' : 'auto'}>
          {along ? null : head}
          <ScrollView key={along ? 'along' : 'under'} ref={scroll} onLayout={(e) => { room.current = e.nativeEvent.layout.height; }} style={[s.grow, !along && [s.sheetTop, { backgroundColor: sc.bgPrimary }]]} contentContainerStyle={s.fill} showsVerticalScrollIndicator={false} testID="built-scroll">
            {along ? head : null}
            <View style={along ? [s.sheetTop, s.fill, { backgroundColor: sc.bgPrimary }] : undefined}>{body}</View>
          </ScrollView>
        </View>
        {sheet && pickOf(meal, sheet) ? <AmountSheet {...common} part={sheet} onClose={() => setSheet(null)} /> : null}
      </View>
      {foot}
    </View>
  );
}

/** With many steps: what each one before added. */
function SoFar({ menu, meal, steps, shown }: { menu: Menu; meal: BuiltMeal; steps: MenuStep[]; shown: boolean }) {
  const sc = useTheme().semanticColors;
  const start = startOf(menu, meal);
  const full = [
    ...(start && startHasKcal(menu, start) ? [{ key: start.key, kcal: num(startTotal(menu, meal).kcal), name: menu.start.short }] : []),
    ...steps.filter((x) => !isBare(meal, x)).map((x) => {
      const mine = x.groups.flatMap((g) => g.parts).filter((p) => pickOf(meal, p.part));
      const name = mine.length === 1 ? menu.parts[mine[0].part].name : x.short;
      return { key: x.key, kcal: stepKcal(menu, meal, x) ?? '', name: name.length > 10 ? x.short : name };
    }),
  ];
  if (!shown || full.length < 2) return null;
  return (
    <View style={[s.soFar, { borderColor: sc.border }]} testID="built-each">
      {full.map((x, i) => (
        <View key={x.key} accessible style={[s.each, i > 0 && { borderLeftWidth: 1, borderLeftColor: sc.border }]}>
          <Text style={[type.kcal, { color: sc.textPrimary }]}>{x.kcal || 'no number'}<Text style={[type.small, { color: sc.textMuted }]}>{x.kcal && full.length < 4 ? ' kcal' : ''}</Text></Text>
          <Text numberOfLines={1} style={[type.small, { color: sc.textMuted }]}>{x.name}</Text>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  grow: { flex: 1 },
  fill: { flexGrow: 1 },
  sheetTop: { marginTop: -24, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  paper: { flexGrow: 1, paddingHorizontal: layout.gutter, paddingTop: 20, paddingBottom: 24, borderRadius: radius.sheet },
  lead: { marginBottom: 12 },
  problem: { marginBottom: 10 },
  soFar: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.card, paddingVertical: 9, marginBottom: 16 },
  each: { flexGrow: 1, flexShrink: 1, alignItems: 'center', paddingHorizontal: 6 },
});
