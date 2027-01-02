/**
 * BOWL-PAGES: what stands around every page of the restaurant builder: the green head with the counter of steps and the meal
 * that fills up, and the foot with the running total and the one way on.
 */
import React from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import MealDrawing from '../../../components/builtMeal/MealDrawing';
import { stepsOf } from '../../../lib/builtMeal/rules';
import type { BuiltMeal, MealTotal, Menu } from '../../../lib/builtMeal/types';
import { useTheme } from '../../../theme/ThemeProvider';
import { gold, layout, radius, shadows, typography, voiceFaces, withAlpha } from '../../../theme/tokens';
import { footerBottomPadding, PrimaryButton, useScreenInsets } from '../../../ui';
import { asItComes, leftWords, num } from './words';

const lining = { fontVariant: ['lining-nums'] } satisfies TextStyle;
/** The letters of these pages. */
export const type = {
  name: { ...typography.h3, ...lining, fontSize: 21, lineHeight: 27, letterSpacing: 0.2 },
  meta: { ...typography.bodySmall, ...lining, lineHeight: 20 },
  small: { ...typography.bodySmall, ...lining, fontSize: 13, lineHeight: 18 },
  label: { ...typography.h4, ...lining, fontSize: 15, lineHeight: 20, letterSpacing: 0 },
  kcal: { ...typography.h4, ...lining, fontFamily: voiceFaces.semibold, fontWeight: '600', fontSize: 16, lineHeight: 21, letterSpacing: 0 },
  over: { ...typography.eyebrow, ...lining, fontFamily: voiceFaces.semibold, fontWeight: '600', fontSize: 13, lineHeight: 18, letterSpacing: 1.6 },
  total: { ...typography.h3, ...lining, fontSize: 33, lineHeight: 42, letterSpacing: -0.2 },
} satisfies Record<string, TextStyle>;

/** From this letter size on the picture leaves the head and the trays get wider; from the second one a step is said in words. */
export const LARGE = 1.25;
export const HUGE = 1.75;

// ─── The counter of steps ─────────────────────────────────────────────────

export interface Stop { key: string; label: string; state: 'done' | 'skipped' | 'now' | 'ahead'; open: boolean }

function Counter({ stops, scale, width, onGo }: { stops: Stop[]; scale: number; width: number; onGo: (key: string) => void }) {
  const sc = useTheme().semanticColors;
  const now = stops.findIndex((x) => x.state === 'now');
  const soft = withAlpha(sc.textOnAccent, 0.86);
  if (scale >= HUGE) return now < 0 ? null : <Text style={[type.meta, { color: soft }]}>{`Step ${now + 1} of ${stops.length}`}</Text>;
  const room = width - 2 * layout.gutter;
  const fits = stops.reduce((sum, x) => sum + x.label.length * 6.9 * scale + 8, -8) <= room;
  const reached = now < 0 ? stops.length : now;
  const rule = (i: number) => <View style={[s.rule, { backgroundColor: i < 0 || i >= stops.length - 1 ? 'transparent' : i < reached && stops[i + 1].state !== 'ahead' ? gold[300] : withAlpha(sc.textOnAccent, 0.38) }]} />;
  return (
    <View style={s.counter}>
      <View style={s.stops}>
        {stops.map((x, i) => (
          <React.Fragment key={x.key}>
            {i > 0 ? <View style={s.between}>{rule(i - 1)}</View> : null}
            <HapticPressable onPress={() => onGo(x.key)} disabled={!x.open || x.state === 'now'} accessibilityRole="button" disableAnimation hitSlop={fits ? 8 : 11}
              accessibilityLabel={`Step ${i + 1} of ${stops.length}, ${x.label}${x.state === 'done' ? ', done' : x.state === 'skipped' ? ', left out' : ''}`}
              accessibilityState={{ selected: x.state === 'now', disabled: !x.open && x.state !== 'now' }} style={[s.stop, fits && s.stopWide]} testID={`built-step-${x.key}`}>
              <View style={s.dotRow}>
                {rule(i - 1)}
                <View style={[s.dot, x.state === 'done' ? { backgroundColor: gold[300], borderColor: gold[300] } : { borderColor: x.state === 'ahead' ? withAlpha(sc.textOnAccent, 0.55) : gold[300] }, x.state === 'now' && s.dotNow]}>
                  {x.state === 'done' ? <Ionicons name="checkmark" size={14} color={sc.surface.masthead} />
                    : x.state === 'skipped' ? <Ionicons name="remove" size={14} color={gold[300]} />
                      : x.state === 'now' ? <><View style={s.halo} /><View style={[s.core, { backgroundColor: gold[300] }]} /></> : null}
                </View>
                {rule(i)}
              </View>
              {fits ? <Text numberOfLines={1} style={[type.small, s.stopWord, { color: soft }, x.state === 'now' && { color: sc.textOnAccent, fontFamily: voiceFaces.semibold, fontWeight: '600' }]}>{x.label}</Text> : null}
            </HapticPressable>
          </React.Fragment>
        ))}
      </View>
      {!fits && now >= 0 ? (
        <View style={s.oneLabel} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <View style={{ flex: now }} />
          <Text style={[type.small, { color: sc.textOnAccent, fontFamily: voiceFaces.semibold, fontWeight: '600' }]}>{stops[now].label}</Text>
          <View style={{ flex: stops.length - 1 - now }} />
        </View>
      ) : null}
    </View>
  );
}

// ─── The head ─────────────────────────────────────────────────────────────

export function Head({ menu, meal, title, lead, total, stops, scale, width, onBack, onGo }: {
  menu: Menu; meal: BuiltMeal; title: string; /** Under the title; on the look at the whole meal only when nothing is in it. */ lead?: [string, string]; /** The look at the whole meal: its numbers. */ total?: MealTotal;
  stops: Stop[]; scale: number; width: number; onBack: () => void; onGo: (key: string) => void;
}) {
  const sc = useTheme().semanticColors;
  const top = useScreenInsets().top;
  const soft = withAlpha(sc.textOnAccent, 0.86);
  const picture = scale < LARGE;
  const size = total ? 180 : 116;
  const shown = meal.start ? meal : undefined;
  // A part that stays as it comes was not left out: it is done.
  const kept = meal.start ? stepsOf(menu, meal).filter((x) => asItComes(menu, meal, x)).map((x) => x.key) : [];
  const told = stops.map((x): Stop => (x.state === 'skipped' && kept.includes(x.key) ? { ...x, state: 'done' } : x));
  return (
    <View style={[s.head, { paddingTop: top, backgroundColor: sc.surface.forestBand }]}>
      {picture ? <View style={{ position: 'absolute', right: total ? -44 : 20, top: top + (total ? 0 : 8) }}><MealDrawing menu={menu} meal={shown} size={size} grows /></View> : null}
      <View style={s.bar}>
        <HapticPressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={s.back} testID="built-back"><Ionicons name="chevron-back" size={26} color={sc.textOnAccent} /></HapticPressable>
        <Text style={[type.over, s.grow, { color: soft }, picture && { paddingRight: size - (total ? 60 : 0) }]}>{menu.name}</Text>
      </View>
      <View style={picture ? { minHeight: 94, paddingRight: total ? 122 : 124 } : null}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} style={[typography.h1, s.title, { color: sc.textOnAccent }]}>{title}</Text>
        {total ? (
          <View accessible accessibilityLabel={lead ? `0 kcal. ${lead.join(' ')}` : `${num(total.kcal)} kcal, ${num(total.protein_g)} g protein, ${num(total.carbs_g)} g carbs, ${num(total.fat_g)} g fat`}>
            <Text maxFontSizeMultiplier={1.3} style={[typography.display, lining, { color: sc.textOnAccent }]} testID="built-total">{num(total.kcal)}<Text style={[type.label, { color: sc.textOnAccent }]}> kcal</Text></Text>
            <Text style={[type.meta, s.lead, { color: soft }]}>{lead ? lead.join('\n') : `${num(total.protein_g)} g protein\n${num(total.carbs_g)} g carbs, ${num(total.fat_g)} g fat`}</Text>
          </View>
        ) : lead && scale < LARGE ? <Text style={[type.meta, s.lead, { color: soft }]}>{lead.filter(Boolean).join('\n')}</Text> : null}
      </View>
      <Counter stops={told} scale={scale} width={width} onGo={onGo} />
    </View>
  );
}

// ─── The foot ─────────────────────────────────────────────────────────────

export function Foot({ children }: { children: React.ReactNode }) {
  const sc = useTheme().semanticColors;
  return <View style={[s.foot, { backgroundColor: sc.bgPrimary, borderTopColor: sc.border, paddingBottom: footerBottomPadding(useScreenInsets().bottom) }]}>{children}</View>;
}

/** The running total, always in sight; a tap on it opens the look at the whole meal. `on`: the button, where a page does not move on by itself. */
export function Total({ total, left, today, scale, width, on, onWhole }: {
  total: MealTotal; left: number | null; today: boolean; scale: number; width: number; onWhole?: () => void;
  on?: { label: string; arrow?: boolean; disabled?: boolean; onPress: () => void; testID?: string };
}) {
  const sc = useTheme().semanticColors;
  const muted = { color: sc.textMuted };
  const rest = leftWords(left, today);
  const big = (n: number, tail?: React.ReactNode) => (
    <View style={s.sum}><Text maxFontSizeMultiplier={1.3} style={[type.total, { color: sc.textPrimary }]}>{num(n)}<Text style={[type.label, { color: sc.textPrimary }]}> kcal</Text></Text>{tail}</View>
  );
  if (!on) {
    return (
      <Foot>
        <View style={s.base} testID="built-so-far">
          <View accessible accessibilityLabel={`${num(total.kcal)} kcal so far`}>{big(total.kcal)}<Text style={[type.meta, muted]}>so far</Text></View>
          {left === null ? null : <View accessible accessibilityLabel={rest} style={s.end}>{big(Math.abs(left))}<Text style={[type.meta, muted]}>{left < 0 ? 'above target' : today ? 'left today' : 'left'}</Text></View>}
        </View>
      </Foot>
    );
  }
  const label = on.arrow ? `${on.label} \u2192` : on.label;
  const room = width - 2 * layout.gutter;
  const stacked = scale >= LARGE || 6.6 * Math.max(rest.length, 16) + 14 + 8.4 * label.length + 34 > room;
  const sums = (
    <HapticPressable onPress={onWhole} disabled={!onWhole} accessibilityRole="button" testID="built-so-far" containerStyle={stacked ? undefined : s.sums}
      accessibilityLabel={[`${num(total.kcal)} kcal`, `${num(total.protein_g)} g protein`, rest].filter(Boolean).join(', ')} accessibilityHint="Opens the whole meal">
      {stacked ? (
        <View style={s.line}>{big(total.kcal, <Ionicons name="chevron-up" size={17} color={sc.accentText} />)}<Text style={[type.meta, muted, s.shrink]}>{rest || `${num(total.protein_g)} g protein`}</Text></View>
      ) : (
        <>
          {big(total.kcal, <Ionicons name="chevron-up" size={17} color={sc.accentText} />)}
          <Text style={[type.meta, muted]}>{`${num(total.protein_g)} g protein`}</Text>
          {rest ? <Text style={[type.meta, muted]}>{rest}</Text> : null}
        </>
      )}
    </HapticPressable>
  );
  return (
    <Foot>
      <View style={stacked ? s.stack : s.side}>
        {sums}
        <PrimaryButton label={label} accessibilityLabel={on.label} wrap onPress={on.onPress} disabled={on.disabled} testID={on.testID ?? 'built-next'} style={stacked ? undefined : s.button} />
      </View>
    </Foot>
  );
}

const s = StyleSheet.create({
  head: { paddingHorizontal: layout.gutter, paddingBottom: 40, overflow: 'hidden' },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: layout.touchMin, marginLeft: -13 },
  back: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1 },
  title: { fontSize: 38, lineHeight: 48, letterSpacing: 0.2 },
  lead: { fontSize: 15, lineHeight: 21, marginTop: 2 },
  counter: { marginTop: 14 },
  stops: { flexDirection: 'row', alignItems: 'flex-start' },
  stop: { alignItems: 'stretch', gap: 6 },
  stopWide: { minWidth: 28 },
  stopWord: { textAlign: 'center' },
  dotRow: { flexDirection: 'row', alignItems: 'center', height: 22 },
  between: { flex: 1, height: 22, flexDirection: 'row', alignItems: 'center' },
  rule: { flex: 1, height: 1.5 },
  dot: { width: 22, height: 22, borderRadius: radius.chip, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dotNow: { borderWidth: 2 },
  halo: { position: 'absolute', top: -6, right: -6, bottom: -6, left: -6, borderRadius: radius.chip, backgroundColor: withAlpha(gold[300], 0.22) },
  core: { width: 8, height: 8, borderRadius: radius.chip },
  oneLabel: { flexDirection: 'row', marginTop: 6 },
  foot: { paddingHorizontal: layout.gutter, paddingTop: layout.footerTopGap, borderTopWidth: StyleSheet.hairlineWidth, ...shadows.md, shadowOffset: { width: 0, height: -6 } },
  base: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  end: { alignItems: 'flex-end' },
  side: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stack: { gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sums: { flex: 1 },
  sum: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  shrink: { flexShrink: 1, textAlign: 'right' },
  button: { alignSelf: 'center', flexShrink: 0, maxWidth: '62%', paddingHorizontal: 17 },
});
