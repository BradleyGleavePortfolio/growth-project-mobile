/**
 * BOWL-PHONE: the props of the builder's pages, and a plain page that works, until BOWL-PAGES brings the drawn ones
 * (growth-project-mobile, branch alm/bowl-pages-m). It saves nothing and reads nothing: everything comes in by props.
 */
import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import HapticPressable from '../../../components/HapticPressable';
import {
  allIn, canLog, firstMissing, mealWords, missingIn, movesOn, newMeal, offeredParts, pickOf, setAll, startOf, stepsOf, tapPart, totalOf, whyNot,
} from '../../../lib/builtMeal/rules';
import type { BuiltMeal, Menu } from '../../../lib/builtMeal/types';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, typography } from '../../../theme/tokens';
import { PrimaryButton, Screen, TextLink } from '../../../ui';
import { StyleCMasthead, StyleCMastText, StyleCPaper, useStyleCScreen } from '../../../ui/layout/StyleCPage';

export interface BuiltMealPagesProps {
  menu: Menu;
  /** Given: opens on the look at the whole meal. None: the first step. */
  meal?: BuiltMeal;
  /** What is left = target - eaten - this meal. null: no target, or a day that was not read. */
  day: { today: boolean; target: { kcal: number; protein_g: number }; eaten: { kcal: number; protein_g: number }; meals: { label: string; kcal: number }[] } | null;
  /** "Lunch", for "Log to lunch". */
  mealLabel: string;
  /** A line of the day is rewritten; its old numbers are already out of `eaten`. */
  changing?: boolean;
  /** The client's usual at this chain. */
  usual?: { kcal: number } | null;
  saving: boolean;
  /** One line over the button. */
  problem?: string | null;
  onLog: (meal: BuiltMeal, makeUsual: boolean) => void;
  /** Only while changing: "Move or delete". */
  onMoveOrDelete?: () => void;
  onClose: () => void;
}

export default function BuiltMealPages({ menu, meal: given, mealLabel, saving, problem, onLog, onMoveOrDelete, onClose }: BuiltMealPagesProps) {
  const page = useStyleCScreen();
  const { semanticColors: sc } = useTheme();
  const [meal, setMeal] = useState<BuiltMeal | undefined>(given);
  const steps = meal ? stepsOf(menu, meal) : [];
  const [at, setAt] = useState(given ? steps.length : -1);
  const step = at >= 0 ? steps[at] : undefined;
  const total = meal ? totalOf(menu, meal) : null;
  const line = [typography.body, { color: sc.textPrimary }];

  const choose = (part: string) => {
    if (!meal || !step) return;
    const next = tapPart(menu, meal, part);
    setMeal(next);
    if (next !== meal && movesOn(step) && !missingIn(next, step)) setAt(at + 1);
  };
  const row = (key: string, name: string, kcal: number | undefined, on: boolean, tap: () => void, off = false) => (
    <HapticPressable key={key} intent="light" onPress={tap} disabled={off} style={s.row} accessibilityRole="button" accessibilityState={{ selected: on, disabled: off }}
      accessibilityLabel={`${name}, ${Math.round(kcal ?? 0)} kcal`}>
      <Text style={line}>{`${on ? '\u2713 ' : ''}${name}`}</Text>
      <Text style={line}>{Math.round(kcal ?? 0)}</Text>
    </HapticPressable>
  );
  const last = !!meal && at >= steps.length;
  return (
    <Screen style={page.style} contentStyle={page.contentStyle} testID="built-meal">
      <StyleCMasthead title={step?.title ?? (last && meal ? startOf(menu, meal)?.line : menu.start.title)} compact
        onBack={() => (at < 0 || (given && last) ? onClose() : setAt(at - 1))}>
        {total ? <StyleCMastText>{`${total.kcal} kcal, ${total.protein_g} g protein`}</StyleCMastText> : null}
      </StyleCMasthead>
      <StyleCPaper>
        {at < 0 ? menu.start.choices.map((c) => row(c.key, c.name, c.kcal, meal?.start === c.key, () => { setMeal(newMeal(menu, c.key)); setAt(0); })) : null}
        {step && meal ? step.groups.filter((g) => g.all).map((g) =>
          row(g.key, g.all ?? '', undefined, allIn(menu, meal, g), () => setMeal(setAll(menu, meal, g, !allIn(menu, meal, g))))) : null}
        {step && meal ? step.groups.flatMap((g) => offeredParts(menu, meal, g)).map(({ part }) =>
          row(part, menu.parts[part].name, menu.parts[part].kcal, !!pickOf(meal, part), () => choose(part), !pickOf(meal, part) && !!whyNot(menu, meal, part))) : null}
        {last && meal ? <Text style={line}>{mealWords(menu, meal)}</Text> : null}
        {problem ? <Text style={line} accessibilityLiveRegion="polite">{problem}</Text> : null}
        {step && meal ? (
          <PrimaryButton label={steps[at + 1]?.title ?? 'See your meal'} disabled={!!missingIn(meal, step)} onPress={() => setAt(at + 1)} testID="built-next" />
        ) : null}
        {last && meal ? (
          <>
            <PrimaryButton label={`Log to ${mealLabel.toLowerCase()}`} loading={saving} disabled={!canLog(menu, meal) || !!firstMissing(menu, meal)}
              onPress={() => onLog(meal, false)} testID="built-log" />
            {onMoveOrDelete ? <TextLink label="Move or delete" tone="accent" onPress={onMoveOrDelete} /> : null}
            {given ? <TextLink label="Change" tone="accent" onPress={() => setAt(-1)} /> : null}
          </>
        ) : null}
      </StyleCPaper>
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { minHeight: layout.touchMin, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
});
