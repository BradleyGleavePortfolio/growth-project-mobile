/**
 * ROMAN-LOGS-M: the green box in Roman's chat (the owner's drawings, page 44 and ROMAN-LOGS): what Roman understood, each food
 * with the number of the food list, and one Confirm. One question at a time stands before it. Nothing is logged until the tap on
 * Confirm; then the box says it is done, with Undo.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { LogFood, LogPortion, RomanLogBox as Box } from '../../../api/romanLogBox';
import type { RomanMessage } from '../../../api/romanApi';
import MealChoiceRow from '../../../components/log/MealChoiceRow';
import { brand, colors, gold, layout, lightTokens, radius, typography, withAlpha } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { TextLink } from '../../../ui';
import { getTodayString } from '../../../utils/date';
import { askedLine, capital, curly, dayWords, listWords, mealName, namesOf, oneSource, shortName, SOURCE_WORDS, sumOf, toLog, type ShownLine } from '../../../utils/log/logBox';
import LogBoxSheet from './LogBoxSheet';
import { useLogBox } from './useLogBox';

export interface RomanLogBoxProps {
  box: Box;
  userId?: string;
  readBoxes: () => Promise<RomanMessage[] | null>;
  /** "See it in Food", on the day of the box. */
  onSeeFood: (day: string) => void;
  /** A finger on the box: the chat stands still while it changes. */
  onTouched?: () => void;
  /** Roman's message menu (Reply, Copy, Report), held as on any of Roman's replies. */
  onHold?: () => void;
  /** The box stands in the chat with this height now. */
  onPlaced?: (e: LayoutChangeEvent) => void;
  /** A page over the chat opened or closed: its keyboard is not the chat's. */
  onSheet?: (isOpen: boolean) => void;
  testID?: string;
}

/** Words that hold food and have no weight. Any other ("some") says nothing of its own here. */
const HOLDS = /^(?:bowl|plate|handful|glass|mug|bunch|splash|drizzle|pile)$/;
const numbers = ({ kcal, protein }: { kcal: number; protein: number }) =>
  `${kcal.toLocaleString('en-US')} calories (kcal), ${protein.toLocaleString('en-US')}\u00A0g\u00A0protein`;
const foodsWord = (n: number) => `${n} ${n === 1 ? 'food' : 'foods'}`;
/** "without the cake", "without Grandma's plum cake". */
const without = (lines: ShownLine[]) =>
  (lines.length ? `, without ${listWords(lines.map((l) => (/^(?:my|our|an?|the)\b|^\S+['’]s\b/i.test(l.asked) ? curly(l.asked) : `the ${curly(l.asked)}`)))}` : '');

export default function RomanLogBox({ box, userId, readBoxes, onSeeFood, onTouched, onHold, onPlaced, onSheet, testID = 'roman-log-box' }: RomanLogBoxProps): React.ReactElement {
  const part = useLogBox(box, userId, readBoxes);
  const { lines, state, mealType, busy } = part;
  const [isChoosing, setChoosing] = useState(false);
  const [sheet, setSheet] = useState<{ n: number; start: 'amount' | 'search' } | null>(null);
  const isSheet = sheet !== null;
  useEffect(() => { onSheet?.(isSheet); return () => onSheet?.(false); }, [isSheet, onSheet]);
  const large = (useWindowDimensions().fontScale || 1) >= 1.2;

  const meal = mealName(mealType);
  const day = dayWords(box.day, getTodayString());
  const shown = lines.filter((l) => !l.removed);
  const saved = shown.filter((l) => l.saved);
  const todo = toLog(lines);
  const missing = shown.filter((l) => !l.saved && l.status === 'not_found');
  const isOver = state === 'done' || state === 'offline';
  const counted = isOver ? saved : [...saved, ...todo];
  const source = oneSource(counted);
  const isGold = todo.some((l) => !l.amount_said);
  const over = `${state === 'done' ? 'Logged to ' : ''}${meal}. ${numbers(sumOf(saved))}`;
  // What the tap on Confirm or Undo came to is said once; neither phone reads a changed card by itself.
  const said = part.trouble ?? (state === 'done' ? over : state === 'offline' ? `Saved offline. ${over}` : '');
  const lastSaid = useRef(said);
  useEffect(() => {
    if (said && said !== lastSaid.current) AccessibilityInfo.announceForAccessibility(said);
    lastSaid.current = said;
  }, [said]);
  const open = (n: number, start: 'amount' | 'search') => { if (!busy) { setChoosing(false); setSheet({ n, start }); } };

  const eyebrow = state === 'done' ? 'Done' : state === 'offline' ? 'Saved offline' : state === 'dismissed' || state === 'expired' || state === 'moved' ? 'Not logged'
    : state !== 'ask' ? 'Roman suggests' : askedLine(lines)?.status === 'choose' ? 'Which one?' : 'Roman asks';
  const head = (title: string, right?: React.ReactNode) => (
    <>
      <View style={s.eyebrow}>
        {isOver ? <View style={s.mark}><Ionicons name={state === 'done' ? 'checkmark' : 'cloud-offline-outline'} size={14} color={brand[800]} /></View> : null}
        <Text style={s.eyebrowText}>{eyebrow}</Text>
      </View>
      <View style={s.head}>
        <Text style={s.title} accessibilityRole="header" accessibilityActions={onHold ? [{ name: 'longpress', label: 'Message actions' }] : undefined}
          onAccessibilityAction={onHold}>{title}</Text>
        {right}
      </View>
      {day ? <Text style={s.day}>{capital(day)}</Text> : null}
    </>
  );
  const trouble = part.trouble ? <Text style={s.trouble}>{part.trouble}</Text> : null;

  const row = (line: ShownLine) => {
    const { title, of } = namesOf(line);
    const isMissing = !line.saved && line.status === 'not_found';
    const asks = !line.saved && !isMissing && !line.amount_said;
    const words = isMissing ? (isOver ? 'Not logged yet.' : 'Not in the food list, so it has no number.') : asks ? `Is ${line.food?.label} right?` : line.food?.label;
    const own = !source && !isMissing && line.food?.source ? SOURCE_WORDS[line.food.source].one : null;
    const kcal = `${(line.food?.kcal ?? 0).toLocaleString('en-US')} kcal`;
    const inside = (
      <>
        <View style={s.rowText}>
          <Text style={s.food}>{title}</Text>
          {words ? <Text style={asks ? s.asks : s.amount}>{words}</Text> : null}
          {of ? <Text style={s.small}>{of}</Text> : null}
          {own ? <Text style={s.small}>{own}</Text> : null}
        </View>
        {isMissing ? <Text style={[s.kcal, s.underline]}>Add it</Text> : <Text style={s.kcal}>{kcal}</Text>}
        {!line.saved ? <Ionicons name="chevron-forward" size={18} color={brand[100]} /> : !isOver ? <Ionicons name="checkmark" size={18} color={gold[300]} /> : null}
      </>
    );
    const spoken = [title, words, isMissing ? null : kcal, of, own, line.saved && !isOver ? 'Logged' : null].filter(Boolean).join(', ');
    if (line.saved) return <View key={line.key} style={s.row} accessible accessibilityLabel={spoken} testID={`${testID}-line-${line.n}`}>{inside}</View>;
    return (
      <Pressable key={line.key} style={({ pressed }) => [s.row, pressed && s.pressed]} disabled={busy} accessibilityRole="button" accessibilityLabel={spoken}
        accessibilityHint={isMissing ? 'Opens the food search' : 'Opens the amount'} accessibilityState={{ disabled: busy }} testID={`${testID}-line-${line.n}`}
        onPress={() => { void HapticService.selection(); open(line.n, isMissing ? 'search' : 'amount'); }}>
        {inside}
      </Pressable>
    );
  };

  const body = () => {
    const asked = askedLine(lines);
    if (state === 'moved') return <>{head(`${meal}, ${foodsWord(shown.length)}`)}<Text style={s.note}>See the new box below.</Text></>;
    if (state === 'dismissed' || state === 'expired') {
      return (
        <>
          {head(`${meal}, ${foodsWord(shown.length)}`)}
          {state === 'dismissed' ? (
            <>
              <Text style={s.note}>{`${capital(listWords(shown.map((l) => curly(l.asked))))} ${shown.length === 1 && !/[^s]s$/i.test(shown[0].asked) ? 'is' : 'are'} still here.`}</Text>
              <View style={s.links}><TextLink label="Log it after all" tone="onForest" align="start" onPress={part.logAfterAll} testID={`${testID}-after-all`} style={s.link} /></View>
            </>
          ) : <View style={s.links}><TextLink label="Open Food" tone="onForest" align="start" onPress={() => onSeeFood(box.day)} testID={`${testID}-food`} style={s.link} /></View>}
        </>
      );
    }
    if (state === 'ask' && asked) {
      const isWhich = asked.status === 'choose';
      const pick = (key: string, title: string, sub: string | null, right: string | null, onPress: () => void, hint?: string) => (
        <Pressable key={key} style={({ pressed }) => [s.option, pressed && s.pressed]} onPress={() => { void HapticService.selection(); onPress(); }}
          accessibilityRole="button" accessibilityLabel={[title, sub, right].filter(Boolean).join(', ')} accessibilityHint={hint} testID={`${testID}-${key}`}>
          <View style={s.rowText}>
            <Text style={s.optionTitle}>{title}</Text>
            {sub ? <Text style={s.optionSub}>{sub}</Text> : null}
          </View>
          {right ? <Text style={s.optionSub}>{right}</Text> : <Ionicons name="chevron-forward" size={18} color={colors.forest} />}
        </Pressable>
      );
      const { food } = asked;
      const listName = food && namesOf(asked).of;
      const from = food?.source ? SOURCE_WORDS[food.source].all : null;
      return (
        <>
          {head(isWhich ? curly(capital(asked.asked)) : `How much ${curly(asked.asked)}?`)}
          {isWhich ? null : (
            <Text style={s.note}>{[
              asked.vague && HOLDS.test(asked.vague) ? `A ${asked.vague} can be small or large.` : null, listName ? `${listName}.` : null, from,
            ].filter(Boolean).join(' ')}</Text>
          )}
          {isWhich
            ? asked.options.map((f: LogFood, i) => pick(`option-${i}`, shortName(f.name), [f.brand, f.label].filter(Boolean).join(', '), `${f.kcal} kcal`, () => part.choose(asked.n, f, asked.amount_said)))
            : asked.measures.map((m: LogPortion, i) => pick(`measure-${i}`, m.label, null, `${m.kcal} kcal`, () => { if (food) part.choose(asked.n, { ...food, ...m }, true); }))}
          {isWhich
            ? pick('other', 'None of these', null, null, () => open(asked.n, 'search'), 'Opens the food search')
            : pick('other', asked.measures.length ? 'Another amount' : 'Enter the amount', null, null, () => open(asked.n, 'amount'), 'Opens the amount')}
          <Text style={s.note}>Pick one, then confirm.</Text>
          {/* Beside foods that are logged already, it leaves out the one Roman asks about. */}
          <TextLink label="Not now" tone="onForest" align="start" disabled={busy} onPress={() => { if (saved.length) part.remove(asked.n); else part.notNow(); }}
            testID={`${testID}-not-now`} style={s.link} />
        </>
      );
    }
    if (isOver) {
      return (
        <>
          {head(`${meal}, ${foodsWord(saved.length)}`)}
          {shown.map(row)}
          <View style={s.line} />
          <Text style={s.sum}>{over}</Text>
          {state === 'offline' ? <Text style={s.note}>It will sync when you reconnect.</Text> : null}
          {trouble}
          <View style={s.links}>
            <TextLink label="Undo" tone="onForest" align="start" loading={busy} onPress={() => void part.undo()} accessibilityHint={`Takes it out of ${meal} again`} testID={`${testID}-undo`} style={s.link} />
            <TextLink label="See it in Food" tone="onForest" align="start" onPress={() => onSeeFood(box.day)} testID={`${testID}-food`} style={s.link} />
          </View>
        </>
      );
    }
    const isSome = missing.length > 0 || saved.length > 0;
    const confirm = isSome ? `Confirm ${foodsWord(todo.length)}` : 'Confirm';
    return (
      <>
        {head(meal, saved.length ? null : (
          <TextLink label="Change meal" tone="onForest" size="small" align="end" disabled={busy} onPress={() => setChoosing((on) => !on)} testID={`${testID}-change-meal`} style={s.link} />
        ))}
        {isChoosing ? <MealChoiceRow value={mealType} testID={`${testID}-meals`} style={s.meals} onChange={(next) => { part.setMeal(next); setChoosing(false); }} /> : null}
        {shown.map(row)}
        <View style={s.line} />
        {counted.length ? <Text style={s.sum}>{numbers(sumOf(counted))}{without(missing)}</Text> : null}
        {counted.length && source ? <Text style={s.note}>{source === 'open_food_facts' ? OFF_CREDIT : SOURCE_WORDS[source].all}</Text> : null}
        {!source && counted.some((l) => l.food?.source === 'open_food_facts') ? <Text style={s.note}>{OFF_CREDIT}</Text> : null}
        {missing.length ? <Text style={s.note}>Add it: pick a food like it, or type its calories.{todo.length ? ' Now, or after you confirm.' : ''}</Text> : null}
        {isGold ? <Text style={s.gold}>Confirm means yes to the amounts in gold.</Text> : null}
        <Text style={s.note}>{missing.length || !todo.length ? '' : 'Tap a food to change it. '}Nothing {saved.length ? 'more ' : ''}is logged until you confirm.</Text>
        {trouble}
        <View style={[s.buttons, large && confirm !== 'Confirm' && s.stacked]}>
          {todo.length ? (
            <Pressable style={({ pressed }) => [s.button, s.confirm, pressed && s.pressed]} disabled={busy} onPress={() => void part.confirm()} accessibilityRole="button"
              accessibilityLabel={busy ? 'Logging' : confirm} accessibilityState={{ disabled: busy, busy }} testID={`${testID}-confirm`}>
              {busy ? <ActivityIndicator size="small" color={colors.forest} /> : null}
              <Text style={[s.buttonText, { color: colors.forest }]}>{busy ? 'Logging' : confirm}</Text>
            </Pressable>
          ) : null}
          <Pressable style={({ pressed }) => [s.button, pressed && s.pressed, busy && s.resting]} disabled={busy} onPress={() => { if (saved.length) void part.undo(); else part.notNow(); }}
            accessibilityRole="button" accessibilityState={{ disabled: busy }} testID={`${testID}-${saved.length ? 'undo' : 'not-now'}`}>
            <Text style={s.buttonText}>{saved.length ? 'Undo' : 'Not now'}</Text>
          </Pressable>
        </View>
      </>
    );
  };

  const line = sheet && lines[sheet.n];
  return (
    // Held anywhere beside its buttons, it opens the menu of Roman's replies; a screen reader finds that on the title.
    <Pressable style={s.card} testID={testID} accessible={false} onLayout={onPlaced} onTouchStart={onTouched} onLongPress={onHold} delayLongPress={350}>
      {body()}
      {sheet && line ? (
        <LogBoxSheet key={`${sheet.n}-${sheet.start}`} line={line} start={sheet.start} mealType={mealType} day={box.day} userId={userId}
          onLog={isOver ? (food) => part.addNow(line, food) : undefined}
          onKeep={(food) => { part.choose(line.n, food, true); setSheet(null); }}
          onRemove={() => { part.remove(line.n); setSheet(null); }}
          onClose={() => setSheet(null)} />
      ) : null}
    </Pressable>
  );
}

/** The words the Open Food Facts license asks for (OpenFoodFactsCredit). */
const OFF_CREDIT = 'Contains information from Open Food Facts, made available under the Open Database License (ODbL).';
const ink = lightTokens.textOnAccent;
const inter = { regular: typography.body.fontFamily, medium: typography.bodyMd.fontFamily, semi: typography.micro.fontFamily };
const thin = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(ink, 0.24) };

const s = StyleSheet.create({
  card: { backgroundColor: colors.forest, borderRadius: radius.sheet, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrowText: { ...typography.eyebrow, color: gold[300], textTransform: 'uppercase', flexShrink: 1 },
  mark: { width: 22, height: 22, borderRadius: 11, backgroundColor: gold[300], alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, minHeight: layout.touchMin },
  title: { fontFamily: typography.h3.fontFamily, fontWeight: typography.h3.fontWeight, fontSize: 28, lineHeight: 35, color: ink, flexShrink: 1, fontVariant: ['lining-nums'] },
  day: { fontFamily: inter.semi, fontSize: 15, lineHeight: 20, color: ink, marginBottom: 8 },
  meals: { marginBottom: 12 },
  row: { ...thin, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 7 },
  rowText: { flex: 1, minWidth: 0 },
  food: { fontFamily: inter.semi, fontSize: 16, lineHeight: 22, color: ink },
  amount: { fontFamily: inter.regular, fontSize: 15, lineHeight: 20, color: ink, fontVariant: ['lining-nums'] },
  asks: { fontFamily: inter.semi, fontSize: 16, lineHeight: 22, color: gold[200], fontVariant: ['lining-nums'] },
  small: { fontFamily: inter.regular, fontSize: 13, lineHeight: 18, color: brand[100] },
  kcal: { fontFamily: inter.medium, fontSize: 16, lineHeight: 20, color: ink, textAlign: 'right', fontVariant: ['lining-nums', 'tabular-nums'] },
  underline: { textDecorationLine: 'underline' },
  line: { ...thin, height: 8 },
  sum: { fontFamily: inter.semi, fontSize: 16, lineHeight: 22, color: ink, fontVariant: ['lining-nums'] },
  note: { fontFamily: inter.regular, fontSize: 15, lineHeight: 20, color: ink, marginTop: 4 },
  gold: { fontFamily: inter.semi, fontSize: 15, lineHeight: 20, color: gold[200], marginTop: 4 },
  trouble: { fontFamily: inter.semi, fontSize: 15, lineHeight: 20, color: gold[200], marginTop: 8 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  stacked: { flexDirection: 'column' },
  button: {
    flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0, minHeight: 48, borderRadius: radius.button, borderWidth: 1, borderColor: brand[100], paddingHorizontal: 8, paddingVertical: 6,
    flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
  },
  confirm: { backgroundColor: ink, borderColor: ink },
  buttonText: { fontFamily: inter.semi, fontSize: 16, lineHeight: 22, color: ink, textAlign: 'center', flexShrink: 1 },
  pressed: { opacity: 0.8 },
  resting: { opacity: 0.5 },
  links: { ...thin, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 16, marginTop: 8, marginBottom: -8 },
  link: { minHeight: 48, paddingHorizontal: 0 },
  option: {
    backgroundColor: ink, borderRadius: radius.button, minHeight: 54, paddingVertical: 8, paddingHorizontal: 14, marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  optionTitle: { fontFamily: inter.semi, fontSize: 16, lineHeight: 22, color: colors.ink, fontVariant: ['lining-nums'] },
  optionSub: { fontFamily: inter.regular, fontSize: 14, lineHeight: 20, color: colors.charcoal, fontVariant: ['lining-nums'] },
});
