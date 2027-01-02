/**
 * BOWL-PAGES: the steps themselves. Rows where one tap moves on (a base, a bread), trays where each tap puts a part in, the card of
 * a shared portion, and the sheet with Half, Normal and Double. Every rule comes from the menu (lib/builtMeal/rules).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import { PartDrawing, PlateDrawing, StartDrawing, Tray } from '../../../components/builtMeal/MealDrawing';
import { trayOf } from '../../../components/builtMeal/layers';
import {
  allIn, amountOf, amountsFor, newMeal, offeredParts, partTotal, pickOf, picksOf, setAll, setAmount, setCount, startTotal, tapPart, whyNot,
} from '../../../lib/builtMeal/rules';
import type { Amount, BuiltMeal, Menu, MenuGroup, MenuStep } from '../../../lib/builtMeal/types';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, shadows } from '../../../theme/tokens';
import { TextLink } from '../../../ui';
import { useReduceMotion } from '../wearables/components/useReduceMotion';
import { HUGE, LARGE, type } from './frame';
import { AMOUNT, countWord, kcalOf, lower, num, partSpoken, portionOf, samePortion, shareWords, sourceWords, startHasKcal, upper } from './words';

export interface StepProps { menu: Menu; meal: BuiltMeal; set: (meal: BuiltMeal) => void; scale: number; width: number }

function useInk() {
  const sc = useTheme().semanticColors;
  return { sc, ink: { color: sc.textPrimary }, muted: { color: sc.textMuted }, green: { color: sc.accentText } };
}

/** "180 kcal", the number in its weight; "no number" in plain words. */
function Kcal({ words }: { words: string }) {
  const { ink, muted } = useInk();
  const [n, unit] = words.split(' ');
  return n === 'no' ? <Text style={[type.small, muted]}>{words}</Text> : <Text style={[type.kcal, ink]}>{n}<Text style={[type.small, muted]}>{` ${unit}`}</Text></Text>;
}

export function Source({ menu }: { menu: Menu }) {
  return <Text style={[type.small, s.source, useInk().muted]}>{sourceWords(menu)}</Text>;
}

// ─── Rows: one tap, and on ────────────────────────────────────────────────

function Row({ art, name, meta, kcal, spoken, on, last, large, onPress, testID }: {
  art: React.ReactNode; /** Large letters: the calories go under the name, which gets the room. */ large: boolean; name: string; meta: string; kcal: string; spoken: string; on: boolean; last?: boolean; onPress: () => void; testID: string;
}) {
  const { sc, ink, muted } = useInk();
  return (
    <HapticPressable onPress={onPress} accessibilityRole="button" accessibilityLabel={spoken} accessibilityState={{ selected: on }} testID={testID} style={[s.row, { borderBottomColor: sc.border }, last && s.bare]}>
      {art}
      <View style={s.grow}>
        <Text maxFontSizeMultiplier={HUGE} style={[type.name, ink]}>{name}</Text>
        {meta || (large && kcal) ? <Text style={[type.meta, muted]}>{large ? [meta, kcal.replace(' ', '\u00A0')].filter(Boolean).join(', ') : meta}</Text> : null}
      </View>
      {kcal && !large ? <Kcal words={kcal} /> : null}
      <Ionicons name={on ? 'checkmark' : 'chevron-forward'} size={on ? 22 : 18} color={on ? sc.accentText : sc.textMuted} />
    </HapticPressable>
  );
}

/** "How many did you have?": only the numbers the chain sells. */
function Count({ menu, meal, set, onShown }: StepProps & { onShown: (bottom: number) => void }) {
  const { sc, ink, muted } = useInk();
  const count = menu.start.choices.find((c) => c.key === meal.start)?.count;
  if (!count) return null;
  const now = meal.count ?? count.normal;
  const at = count.choices.indexOf(now);
  const step = (by: number, icon: 'remove' | 'add', label: string) => {
    const to = count.choices[at + by];
    return (
      <HapticPressable disabled={to === undefined} onPress={() => set(setCount(menu, meal, to))} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: to === undefined }}
        style={[s.round, { backgroundColor: sc.data.trackLight, opacity: to === undefined ? 0.45 : 1 }]} testID={`built-count-${icon}`}><Ionicons name={icon} size={22} color={sc.accentText} /></HapticPressable>
    );
  };
  return (
    <View style={s.many} onLayout={(e) => onShown(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>
      <View style={[s.count, { borderColor: sc.border }]}>
        {step(-1, 'remove', 'Fewer')}
        <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4} style={[type.name, s.countWord, ink]}>{`${now} ${now === 1 ? count.one : count.many}`}</Text>
        {step(1, 'add', 'More')}
      </View>
      <Text style={[type.meta, muted]}>{`${upper(countWord(count.of))} share one portion of each part.`}</Text>
    </View>
  );
}

export function StartRows({ onPick, onShown, ...p }: StepProps & { onPick: (start: string) => void; /** Where "How many" ends, so that it can be brought into sight. */ onShown: (bottom: number) => void }) {
  const { menu, meal, scale } = p;
  return (
    <View>
      {menu.start.choices.map((c) => {
        const on = meal.start === c.key;
        const kcal = startHasKcal(menu, c) ? `${num(startTotal(menu, on ? meal : newMeal(menu, c.key)).kcal)} kcal` : '';
        return (
          <React.Fragment key={c.key}>
            <Row art={scale >= HUGE ? null : <StartDrawing menu={menu} start={c.key} size={scale >= LARGE ? 66 : 82} />} large={scale >= LARGE} name={c.name} meta={c.portion} kcal={kcal} spoken={[c.name, c.portion, kcal].filter(Boolean).join(', ')} on={on} last={on && !!c.count} onPress={() => onPick(c.key)} testID={`built-start-${c.key}`} />
            {on ? <Count {...p} onShown={onShown} /> : null}
          </React.Fragment>
        );
      })}
      <Source menu={menu} />
    </View>
  );
}

export function PartRows({ menu, meal, scale, step, onPick }: StepProps & { step: MenuStep; onPick: (part: string) => void }) {
  return (
    <View>
      {step.groups.flatMap((g) => offeredParts(menu, meal, g)).map(({ part }) => (
        <Row key={part} art={scale >= HUGE ? null : <PartDrawing menu={menu} part={part} size={scale >= LARGE ? 66 : 82} />} large={scale >= LARGE} name={menu.parts[part].name} meta={`${num(partTotal(menu, meal, part).protein_g)} g protein`}
          kcal={menu.parts[part].kcal === undefined ? '' : kcalOf(menu, meal, part)} spoken={partSpoken(menu, meal, part)} on={!!pickOf(meal, part)} onPress={() => onPick(part)} testID={`built-part-${part}`} />
      ))}
      <Source menu={menu} />
    </View>
  );
}

// ─── Trays ────────────────────────────────────────────────────────────────

/** One part in its tray: a tap puts it in or takes it out; under it how much, which opens the sheet. */
function Cell({ menu, meal, set, part, width, large, line, carded, onAmount }: StepProps & { part: string; large: boolean; /** The card under the trays says how much. */ carded: boolean; /** Letters at 200 percent: the tray beside its words. */ line: boolean; onAmount: (part: string) => void }) {
  const { sc, ink, muted, green } = useInk();
  const on = !!pickOf(meal, part);
  const shut = !on && whyNot(menu, meal, part) !== null;
  const kcal = kcalOf(menu, meal, part);
  const more = on && !carded && amountsFor(menu, meal, part).length > 1;
  const amount = amountOf(menu, meal, part);
  const words = on && amount !== 'normal' ? AMOUNT[amount] : '';
  const mark = large ? 30 : 24;
  const meta = large ? type.meta : type.small;
  const art = (
    <View style={[s.pan, on && { borderColor: sc.accent }, line && s.panLine]}>
      <Tray look={trayOf(menu, part)} style={[s.tray, { height: line ? 52 : Math.round((width - 8) * (large ? 0.62 : 0.56)) }]} />
      <View style={[s.mark, line && s.markLine, { width: mark, height: mark, backgroundColor: on ? sc.accent : sc.bgPrimary, borderColor: on ? sc.textOnAccent : sc.accent }]}><Ionicons name={on ? 'checkmark' : 'add'} size={mark * 0.66} color={on ? sc.textOnAccent : sc.accentText} /></View>
    </View>
  );
  const name = <Text style={[type.label, large || line ? s.nameLarge : s.nameSmall, ink]}>{menu.parts[part].name}</Text>;
  return (
    <View style={[{ width }, shut && s.shut, line && [s.cellLine, { borderBottomColor: sc.border }]]}>
      <HapticPressable onPress={() => set(tapPart(menu, meal, part))} disabled={shut} accessibilityRole="checkbox" accessibilityLabel={partSpoken(menu, meal, part)} accessibilityState={{ checked: on, disabled: shut }} testID={`built-part-${part}`} style={line ? s.lineTap : undefined}>
        {art}
        <View style={line ? s.grow : s.words}>
          {name}
          {more ? null : <View style={line ? null : s.under}><Text style={[meta, muted]}>{on && words ? `${words}, ${kcal}` : kcal}</Text></View>}
        </View>
      </HapticPressable>
      {more ? (
        <HapticPressable onPress={() => onAmount(part)} accessibilityRole="button" accessibilityLabel={`${menu.parts[part].name}, how much: ${lower(AMOUNT[amount])}, ${kcal}`} hitSlop={{ top: 4, bottom: 10 }} style={[s.amount, line && s.amountLine]} testID={`built-amount-${part}`}>
          <Text style={[meta, s.medium, green]}>{AMOUNT[amount]}</Text>
          <Ionicons name="chevron-down" size={14} color={sc.accentText} />
          <Text style={[meta, s.end, muted]}>{kcal.replace(' kcal', '')}</Text>
        </HapticPressable>
      ) : null}
    </View>
  );
}

/** Half a dot, one, two: the amount without reading. */
function Dots({ amount, color }: { amount: Amount; color: string }) {
  const full = { backgroundColor: color };
  return (
    <View style={s.dots} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[s.dot, { borderColor: color }, amount === 'half' ? null : full]}>{amount === 'half' ? <View style={[s.halfDot, full]} /> : null}</View>
      {amount === 'double' ? <View style={[s.dot, { borderColor: color }, full]} /> : null}
    </View>
  );
}

/** Half, Normal, Double side by side. */
function Amounts({ amounts, now, onPick, scale }: { amounts: Amount[]; now: Amount; onPick: (amount: Amount) => void; scale: number }) {
  const { sc, ink } = useInk();
  return (
    <View style={[s.seg, { borderColor: sc.data.planned }]} accessibilityRole="radiogroup">
      {amounts.map((a, i) => (
        <HapticPressable key={a} onPress={() => onPick(a)} disableAnimation accessibilityRole="radio" accessibilityLabel={AMOUNT[a]} accessibilityState={{ checked: a === now }} containerStyle={s.grow} testID={`built-all-${a}`}
          style={[s.segPart, i > 0 && { borderLeftWidth: 1, borderLeftColor: sc.border }, a === now && { backgroundColor: sc.accent }]}>
          {scale >= LARGE ? null : <Dots amount={a} color={a === now ? sc.textOnAccent : sc.textPrimary} />}
          <Text style={[type.meta, s.medium, a === now ? { color: sc.textOnAccent } : ink]}>{AMOUNT[a]}</Text>
        </HapticPressable>
      ))}
    </View>
  );
}

/** Parts that share one portion: the plate, what each of them is, and one amount for the whole of it. */
function SharedCard({ menu, meal, set, scale, group }: StepProps & { group: MenuGroup }) {
  const { sc, ink, muted } = useInk();
  const mine = picksOf(meal, group).map((p) => p.part);
  if (mine.length === 0) return null;
  const side = (part: string, right: boolean) => (
    <View key={part} style={[s.grow, right ? null : s.right]} accessible accessibilityLabel={`${partSpoken(menu, meal, part)}, ${num(partTotal(menu, meal, part).protein_g)} g protein`}>
      <Text maxFontSizeMultiplier={HUGE} style={[type.name, ink, right ? null : s.right]}>{menu.parts[part].name}</Text>
      <Text style={[type.meta, muted, right ? null : s.right]}>{[AMOUNT[amountOf(menu, meal, part)], portionOf(menu, meal, part)].filter(Boolean).join(', ')}</Text>
      <Kcal words={kcalOf(menu, meal, part)} />
      {mine.length === 1 ? <Text style={[type.small, muted]}>{`${num(partTotal(menu, meal, part).protein_g)} g protein`}</Text> : null}
    </View>
  );
  const amounts = amountsFor(menu, meal, mine[0]);
  const now = pickOf(meal, mine[0])?.amount ?? 'normal';
  const wide = scale < LARGE;
  const full = group.most !== null && mine.length >= group.most;
  return (
    <View style={[s.card, { backgroundColor: sc.bgPrimary, borderColor: sc.border }]} testID="built-shared">
      {mine.length === 2 && wide ? <View style={s.pair}>{side(mine[0], false)}<PlateDrawing menu={menu} parts={mine} size={118} />{side(mine[1], true)}</View> : (
        <View style={s.pair}>
          {wide ? <View style={s.plates}><PlateDrawing menu={menu} parts={mine} size={now === 'double' ? 92 : 108} />{now === 'double' ? <View style={s.second}><PlateDrawing menu={menu} parts={mine} size={92} /></View> : null}</View> : null}
          <View style={[s.grow, s.list]}>{mine.map((part) => side(part, true))}</View>
        </View>
      )}
      {mine.length > 1 ? <Text style={[type.meta, s.center, muted]}>{`${shareWords(menu, meal, group)}${full ? ` ${upper(countWord(mine.length))} at most.` : ''}`}</Text> : null}
      {amounts.length > 1 ? <Amounts amounts={amounts} now={now} scale={scale} onPick={(a) => set(setAmount(menu, meal, mine[0], a))} /> : null}
    </View>
  );
}

/** The switch that puts all of a group in. */
function AllSwitch({ menu, meal, set, group }: StepProps & { group: MenuGroup }) {
  const { ink } = useInk();
  const on = allIn(menu, meal, group);
  const kcal = offeredParts(menu, meal, group).reduce((sum, { part }) => sum + partTotal(menu, meal, part).kcal, 0);
  return (
    <HapticPressable onPress={() => set(setAll(menu, meal, group, !on))} disableAnimation accessibilityRole="switch" accessibilityLabel={`${group.all}, ${num(kcal)} kcal`} accessibilityState={{ checked: on }} style={s.all} testID="built-all">
      <Text style={[type.label, s.grow, ink]}>{`${group.all}, ${num(kcal)} kcal`}</Text>
      <Toggle on={on} />
    </HapticPressable>
  );
}
/** The look of a switch; the row around it is what is pressed. */
export function Toggle({ on }: { on: boolean }) {
  const { sc } = useInk();
  return <View style={[s.toggle, { backgroundColor: on ? sc.accent : sc.data.planned }, on && s.toggleOn]}><View style={[s.knob, { backgroundColor: sc.textOnAccent }]} /></View>;
}

export function Trays({ step, onAmount, ...p }: StepProps & { step: MenuStep; onAmount: (part: string) => void }) {
  const { menu, meal, set, scale, width } = p;
  const { sc, ink, muted } = useInk();
  const offered = step.groups.map((group) => ({ group, parts: offeredParts(menu, meal, group).map((r) => r.part) }));
  const main = offered.filter((o) => !o.group.title);
  const parts = main.flatMap((o) => o.parts);
  const line = scale >= HUGE;
  const cols = line ? 1 : parts.length <= 4 || scale >= LARGE ? 2 : 3;
  const gap = cols === 3 ? 12 : 14;
  const cell = Math.floor((width - 2 * layout.gutter - gap * (cols - 1)) / cols);
  const same = samePortion(menu, meal, { ...step, groups: main.map((o) => o.group) });
  const alone = step.groups.length === 1 && step.groups[0].shared ? step.groups[0] : null;
  return (
    <View>
      {main.map(({ group }) => (group.all ? <AllSwitch key={group.key} {...p} group={group} /> : null))}
      <View style={[s.grid, { columnGap: gap, rowGap: line ? 0 : cols === 3 ? 8 : 14 }]}>
        {parts.map((part) => <Cell key={part} {...p} part={part} width={cell} large={cols === 2} line={line} carded={!!alone} onAmount={onAmount} />)}
      </View>
      {alone ? <SharedCard {...p} group={alone} /> : same ? <Text style={[type.meta, s.same, muted]}>{same}</Text> : null}
      {offered.filter((o) => o.group.title).map(({ group, parts: few }) => (
        <View key={group.key}>
          {few.map((part) => {
            const on = !!pickOf(meal, part);
            return (
              <HapticPressable key={part} onPress={() => set(tapPart(menu, meal, part))} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={partSpoken(menu, meal, part)} style={[s.extra, { borderTopColor: sc.border }]} testID={`built-part-${part}`}>
                {line ? null : <PartDrawing menu={menu} part={part} size={60} />}
                <View style={s.grow}><Text style={[type.label, ink]}>{menu.parts[part].name}</Text><Text style={[type.small, muted]}>{[group.title, portionOf(menu, meal, part)].filter(Boolean).join(', ')}</Text></View>
                <Kcal words={kcalOf(menu, meal, part)} />
                <View style={[s.plus, { borderColor: sc.accent }, on && { backgroundColor: sc.accent }]}><Ionicons name={on ? 'checkmark' : 'add'} size={22} color={on ? sc.textOnAccent : sc.accentText} /></View>
              </HapticPressable>
            );
          })}
        </View>
      ))}
      <Source menu={menu} />
    </View>
  );
}

// ─── How much was it? ─────────────────────────────────────────────────────

/** The sheet over the page; the foot with the total stays in sight under it. */
export function AmountSheet({ menu, meal, set, scale, part, onClose }: StepProps & { part: string; onClose: () => void }) {
  const { sc, ink, muted } = useInk();
  const still = useReduceMotion();
  const up = useRef(new Animated.Value(0)).current;
  const [tall, setTall] = useState(0);
  useEffect(() => {
    const go = Animated.timing(up, { toValue: 1, duration: still ? 0 : 220, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    go.start();
    return () => go.stop();
  }, [still, up]);
  const now = pickOf(meal, part)?.amount ?? 'normal';
  const { name } = menu.parts[part];
  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => setTall(e.nativeEvent.layout.height)}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: sc.overlay }]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" testID="built-sheet-close" />
      <Animated.View accessibilityViewIsModal testID="built-sheet" style={[s.sheet, { backgroundColor: sc.bgPrimary, maxHeight: tall ? tall - layout.touchMin : undefined, opacity: up, transform: [{ translateY: up.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] }]}>
        <ScrollView bounces={false} contentContainerStyle={s.sheetIn}>
          <View style={[s.grab, { backgroundColor: sc.border }]} />
          <View style={s.sheetHead}>
            <PartDrawing menu={menu} part={part} size={56} />
            <View style={s.grow}><Text accessibilityRole="header" style={[type.name, ink]}>{name}</Text><Text style={[type.meta, muted]}>How much was it?</Text></View>
            <HapticPressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={s.round}><Ionicons name="close" size={24} color={sc.textPrimary} /></HapticPressable>
          </View>
          {amountsFor(menu, meal, part).map((a) => {
            const on = a === now;
            const shut = !on && whyNot(menu, meal, part, a) !== null;
            const would = setAmount(menu, meal, part, a);
            return (
              <HapticPressable key={a} onPress={() => set(would)} disabled={shut} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: shut }} accessibilityLabel={[AMOUNT[a], portionOf(menu, would, part), kcalOf(menu, would, part)].filter(Boolean).join(', ')}
                style={[s.choice, { borderColor: on ? sc.accent : sc.border }, on && s.choiceOn, shut && s.shut]} testID={`built-pick-${a}`}>
                {scale >= HUGE ? null : <View style={s.dotPlace}><Dots amount={a} color={sc.textPrimary} /></View>}
                <View style={s.grow}><Text style={[type.label, ink]}>{AMOUNT[a]}</Text><Text style={[type.small, muted]}>{[portionOf(menu, would, part), scale >= HUGE ? kcalOf(menu, would, part) : ''].filter(Boolean).join(', ')}</Text></View>
                {scale >= HUGE ? null : <Kcal words={kcalOf(menu, would, part)} />}
                <View style={[s.radio, { borderColor: on ? sc.accent : sc.textMuted }, on && { backgroundColor: sc.accent }]}>{on ? <Ionicons name="checkmark" size={15} color={sc.textOnAccent} /> : null}</View>
              </HapticPressable>
            );
          })}
          <TextLink label="Take it off" tone="accent" underline onPress={() => { set(tapPart(menu, meal, part)); onClose(); }} testID="built-take-off" />
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  right: { textAlign: 'right', alignItems: 'flex-end' },
  center: { textAlign: 'center', marginTop: 12 },
  medium: { ...type.label, fontSize: 14, lineHeight: 20 },
  source: { paddingTop: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 88, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  bare: { borderBottomWidth: 0 },
  count: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderRadius: radius.button, padding: 4, marginBottom: 8 },
  many: { marginTop: 2, marginBottom: 14 },
  countWord: { fontSize: 24, lineHeight: 31, flexShrink: 1, textAlign: 'center' },
  round: { width: 46, height: 46, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  pan: { borderWidth: 2, borderColor: 'transparent', borderRadius: radius.card, padding: 2, marginHorizontal: -4 },
  panLine: { width: 92, marginHorizontal: 0 },
  tray: { borderRadius: radius.button },
  mark: { position: 'absolute', right: 8, top: 8, borderRadius: radius.chip, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  markLine: { right: 4, top: 4 },
  words: { paddingTop: 5 },
  under: { minHeight: 30, justifyContent: 'center' },
  nameSmall: { fontSize: 13.5, lineHeight: 18 },
  nameLarge: { fontSize: 16, lineHeight: 21 },
  shut: { opacity: 0.45 },
  cellLine: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  lineTap: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  amount: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 30 },
  amountLine: { marginLeft: 106, minHeight: layout.touchMin },
  end: { flex: 1, textAlign: 'right' },
  card: { borderWidth: 1, borderRadius: radius.card, padding: 16, marginTop: 20, ...shadows.md },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  plates: { flexDirection: 'row' },
  second: { marginLeft: -26 },
  list: { gap: 10 },
  seg: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.button, overflow: 'hidden', marginTop: 14 },
  segPart: { flex: 1, minHeight: 46, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingVertical: 8 },
  all: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: layout.touchMin, marginTop: -6, marginBottom: 10 },
  toggle: { width: 52, height: 32, borderRadius: radius.chip, padding: 3, alignItems: 'flex-start' },
  toggleOn: { alignItems: 'flex-end' },
  knob: { width: 26, height: 26, borderRadius: radius.chip, ...shadows.sm },
  same: { marginTop: 16 },
  extra: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, marginTop: 14 },
  plus: { width: 44, height: 44, borderRadius: radius.chip, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'hidden' },
  sheetIn: { paddingHorizontal: layout.gutter, paddingTop: 10, paddingBottom: 6 },
  grab: { width: 36, height: 5, borderRadius: radius.chip, alignSelf: 'center' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 14, marginVertical: 10 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, borderWidth: 1, borderRadius: radius.button, paddingHorizontal: 16, paddingVertical: 10, marginBottom: 10 },
  choiceOn: { borderWidth: 2, paddingHorizontal: 15, paddingVertical: 9 },
  dotPlace: { width: 28 },
  dots: { flexDirection: 'row', gap: 3 },
  dot: { width: 11, height: 11, borderRadius: radius.chip, borderWidth: 1.2, overflow: 'hidden' },
  halfDot: { width: '50%', height: '100%' },
  radio: { width: 24, height: 24, borderRadius: radius.chip, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
