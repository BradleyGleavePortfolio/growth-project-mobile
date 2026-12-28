/**
 * ChallengeFormParts (COACH-CHALLENGE-START-M; "coach starts challenge - style B", #ALM-E205, pages B2, B3 and B7): what the
 * page CoachChallengeEditScreen is made of, and the arithmetic of its goal and its days.
 *
 * A day here is a Date at 0:00 of the phone's own calendar. A challenge runs from 0:00 of its first day to 0:00 after its
 * last, so an end at midnight belongs to the day before.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticPressable from '../../HapticPressable';
import CoachGlyph, { type CoachGlyphName } from './CoachGlyph';
import { RoundChoice, Sign } from '../../../screens/community/CoachInsideSheet';
import { PhonePicker } from '../../../ui/pickers/PhonePicker';
import { FitText } from '../../../ui/text/FitText';
import { HapticService } from '../../../ui/haptics/haptics.service';
import type { useNextWindow } from '../../../hooks/useNextWindow';
import { brand, colors, forestPop as fp, layout, lightTokens, neutral, radius, withAlpha } from '../../../theme/tokens';

// ─── The goal ────────────────────────────────────────────────────────────────
/** The ready ones, a tile each; `short` is what a tile has room for. */
export const READY = [
  { goal: 12, unit: 'sessions' },
  { goal: 200_000, unit: 'steps', short: '200k' },
  { goal: 300, unit: 'active minutes' },
  { goal: 20, unit: 'early nights' },
  { goal: 25, unit: 'meals at home' },
] as const satisfies readonly { goal: number; unit: string; short?: string }[];
export const OWN = 'Your own';
/** The sentence that goes with 12 sessions, and with nothing else. */
export const readyWords = (goal: number, unit: string): string => (goal === 12 && unit === 'sessions' ? 'Twelve sessions, any kind. Who is in?' : '');

export const GOAL_MOST = 9_999_999;
/** From this goal on, one tap moves it by this much. */
const STEPS = [[1, 1], [100, 10], [1_000, 1_000], [100_000, 10_000]] as const;
const bandOf = (goal: number): number => STEPS.filter(([from]) => goal >= from).length - 1;
/** A step stops at the edge of its band, so a goal typed in between comes back to a round number. */
export const stepUp = (goal: number): number => Math.min(goal + STEPS[bandOf(goal)][1], STEPS[bandOf(goal) + 1]?.[0] ?? GOAL_MOST);
export const stepDown = (goal: number): number => { const [from, by] = STEPS[bandOf(goal - 1)] ?? [1, 1]; return Math.max(goal - by, from); };
const count = (n: number): string => n.toLocaleString('en-US');

// ─── The days ────────────────────────────────────────────────────────────────
export const dayOf = (at: Date): Date => new Date(at.getFullYear(), at.getMonth(), at.getDate());
export const addDays = (day: Date, n: number): Date => new Date(day.getFullYear(), day.getMonth(), day.getDate() + n);
export const sameDay = (a: Date | null, b: Date | null): boolean => a?.getTime() === b?.getTime();
/** The last day of something that ends then. */
export const lastDayOf = (endsAt: string): Date => dayOf(new Date(Date.parse(endsAt) - 1));
const dayWords = (day: Date): string => day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export const LENGTHS = ['two', 'four', 'month'] as const;
export type Length = (typeof LENGTHS)[number];
export type Days = { first: Date; last: Date | null };
/** A length counted from a day. The month is that day's own while 14 days of it are left, with that day; else the next one. */
export function daysOf(length: Length, from: Date): { first: Date; last: Date } {
  if (length !== 'month') return { first: from, last: addDays(from, length === 'two' ? 13 : 27) };
  const end = new Date(from.getFullYear(), from.getMonth() + 1, 0);
  if (end >= addDays(from, 13)) return { first: from, last: end };
  return { first: addDays(end, 1), last: new Date(from.getFullYear(), from.getMonth() + 2, 0) };
}
export const lengthWords = (length: Length, from: Date): string =>
  length === 'two' ? '2 weeks' : length === 'four' ? '4 weeks' : daysOf('month', from).first.toLocaleDateString('en-US', { month: 'long' });

/** The name the page writes: "12 sessions in October"; with free dates "12 sessions". */
export const nameOf = (goal: number, unit: string, length: Length | null, from: Date): string =>
  [count(goal), unit, length && `in ${lengthWords(length, from)}`].filter(Boolean).join(' ');

// ─── The page's frame: bar, foot and sheet as New space has them ──────────────
export function FormBar({ title, onClose }: { title: string; onClose: () => void }): React.ReactElement {
  const ios = Platform.OS === 'ios';
  return (
    <View style={s.bar}>
      <HapticPressable intent="light" onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={s.square} testID="challenge-close">
        <Sign name="close" size={24} color={fp.forest} />
      </HapticPressable>
      <Text style={[s.barTitle, !ios && s.barTitleLeft]} accessibilityRole="header">{title}</Text>
      {ios ? <View style={s.square} /> : null}
    </View>
  );
}

/** The one button at the foot, and over it why the last tap did not work. */
export function FormFoot({ label, waits, busy, failed, onPress }: { label: string; waits: boolean; busy: boolean; failed: string | null; onPress: () => void }): React.ReactElement {
  return (
    <View style={s.foot}>
      {failed ? <Text style={s.failed} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="challenge-failed">{failed}</Text> : null}
      <HapticPressable intent="light" onPress={onPress} disabled={waits || busy} accessibilityRole="button" accessibilityLabel={label}
        accessibilityState={{ disabled: waits || busy, busy }} style={[s.button, waits && !busy && s.buttonOff]} testID="challenge-send">
        {busy ? <ActivityIndicator color={fp.onDeep} /> : <Text style={[s.buttonText, waits && s.buttonTextOff]} maxFontSizeMultiplier={1.6}>{label}</Text>}
      </HapticPressable>
    </View>
  );
}

export type Choice = { key: string; name: string; icon?: CoachGlyphName };
/** One of several, in a sheet; `onPick` closes it, with what comes after it if anything does. */
export function ChoiceSheet({ sheet, title, choices, value, onPick }: {
  sheet: ReturnType<typeof useNextWindow<true>>; title: string; choices: readonly Choice[]; value: string | null; onPick: (key: string) => void;
}): React.ReactElement {
  const insets = useSafeAreaInsets();
  const close = () => sheet.close();
  return (
    <Modal key={sheet.opening} visible={sheet.visible} onDismiss={sheet.onGone} transparent animationType="slide" statusBarTranslucent onRequestClose={close}>
      <View style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close" testID="challenge-sheet-scrim" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal onAccessibilityEscape={close} testID="challenge-sheet">
          <View style={s.grab} />
          <Text style={s.eyebrow} accessibilityRole="header">{title}</Text>
          <ScrollView style={s.choices} accessibilityRole="radiogroup">
            {choices.map((c) => (
              <HapticPressable key={c.key} intent="light" accessibilityRole="radio" accessibilityState={{ checked: c.key === value }} accessibilityLabel={c.name}
                onPress={() => { void HapticService.selection(); onPick(c.key); }} style={s.choice} testID={`challenge-pick-${c.key}`}>
                {c.icon ? <CoachGlyph name={c.icon} color={fp.forest} /> : null}
                <Text style={s.choiceName} numberOfLines={2}>{c.name}</Text>
                <RoundChoice on={c.key === value} />
              </HapticPressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** A field that opens where its words stood, with the caret in it, and closes when it is left. */
function TypedInPlace({ start, onLeave, onChangeText, ...rest }: Omit<TextInputProps, 'value'> & { start: string; onLeave: () => void; onChangeText: (v: string) => void }): React.ReactElement {
  const [typed, setTyped] = useState(start);
  return (
    <TextInput {...rest} value={typed} onChangeText={(v) => { setTyped(v); onChangeText(v); }} onBlur={onLeave} autoFocus multiline scrollEnabled={false}
      {...(Platform.OS === 'ios' ? { selectionColor: fp.forest } : { cursorColor: fp.forest })} />
  );
}

// ─── The parts ───────────────────────────────────────────────────────────────
export function ReadyTiles({ goal, unit, onReady, onOwn }: { goal: number; unit: string | null; onReady: (goal: number, unit: string) => void; onOwn: () => void }): React.ReactElement {
  const tile = (key: string, spoken: string, on: boolean, top: React.ReactElement, words: string, onPress: () => void) => (
    <HapticPressable key={key} intent="light" onPress={() => { if (!on) void HapticService.selection(); onPress(); }} accessibilityRole="radio" accessibilityLabel={spoken}
      accessibilityState={{ checked: on }} containerStyle={s.tileRoom} style={[s.tile, on && s.tileOn]} testID={`challenge-tile-${key}`}>
      {top}
      <Text style={[s.tileWords, on && s.tileWordsOn]}>{words}</Text>
    </HapticPressable>
  );
  const ready = (t: (typeof READY)[number]) => tile(t.unit, `${count(t.goal)} ${t.unit}`, goal === t.goal && unit === t.unit,
    <Text style={s.tileNumber}>{'short' in t ? t.short : t.goal}</Text>, t.unit, () => onReady(t.goal, t.unit));
  return (
    <>
      <Text style={s.eyebrow} accessibilityRole="header">Ready to start</Text>
      <View accessibilityRole="radiogroup" style={s.tiles}>
        <View style={s.tileLine}>{READY.slice(0, 3).map(ready)}</View>
        <View style={s.tileLine}>
          {READY.slice(3).map(ready)}
          {tile('own', OWN, unit === null, <View style={s.tileSign}><CoachGlyph name="edit" size={23} color={fp.forest} /></View>, OWN, onOwn)}
        </View>
      </View>
    </>
  );
}

/** The name: it writes itself until the coach types one; emptied, it does so again. */
export function NameLine({ name, onName }: { name: string; onName: (name: string) => void }): React.ReactElement {
  const [typing, setTyping] = useState(false);
  return (
    <>
      {typing ? (
        <TypedInPlace start={name} onChangeText={(v) => onName(v.replace(/\s*\n\s*/g, ' '))} onLeave={() => setTyping(false)} maxLength={160} submitBehavior="blurAndSubmit" returnKeyType="done"
          accessibilityLabel="Change the name" maxFontSizeMultiplier={1.04} style={[s.name, s.nameField]} testID="challenge-name-field" />
      ) : (
        <HapticPressable intent="light" onPress={() => setTyping(true)} accessibilityRole="button" accessibilityLabel={`Change the name, ${name}`} style={s.nameLine} testID="challenge-name">
          <Text style={[s.name, s.shrink]} maxFontSizeMultiplier={1.04}>{name}</Text>
          <CoachGlyph name="edit" color={fp.brand400} />
        </HapticPressable>
      )}
      <Text style={s.small}>Everyone logs their own progress.</Text>
    </>
  );
}

/** `unit` null: the coach's own, `own`. `fixed`: the unit stays as it is. `asked` counts how often the caret was asked for. */
export function GoalRow({ goal, onGoal, onBlank, unit, own, onOwn, fixed, asked, onUnits }: {
  goal: number; onGoal: (goal: number) => void; onBlank: (blank: boolean) => void;
  unit: string | null; own: string; onOwn: (unit: string) => void; fixed: boolean; asked: number; onUnits: () => void;
}): React.ReactElement {
  const { width } = useWindowDimensions();
  const [typed, setTyped] = useState<string | null>(null);
  const [inUse, setInUse] = useState(false);
  const field = useRef<TextInput>(null);
  useEffect(() => { if (asked > 0) field.current?.focus(); }, [asked]);
  const done = () => { setTyped(null); onBlank(false); };
  const type = (v: string) => {
    const digits = v.replace(/\D/g, '').slice(0, 7);
    setTyped(digits);
    onBlank(Number(digits) < 1);
    if (Number(digits) >= 1) onGoal(Number(digits));
  };
  const now = { text: `${count(goal)} ${unit ?? own}` };
  const step = (key: 'less' | 'more', label: string, to: number) => (
    <HapticPressable intent="light" onPress={() => { done(); onGoal(to); }} disabled={to === goal} accessibilityRole="button" accessibilityLabel={label} accessibilityValue={now}
      accessibilityState={{ disabled: to === goal }} style={[s.square, to === goal && s.dim]} testID={`challenge-${key}`}>
      <CoachGlyph name={key === 'less' ? 'minus' : 'plus'} weight={2} color={fp.forest} />
    </HapticPressable>
  );
  // What the two buttons of 44 leave of its box, and 8 of the air that each button has around its sign: 200,000 on a small phone.
  const room = (width - 2 * SIDE - 8 - UNIT_WIDER) / 2 - 2 * layout.touchMin - 8 + 16;
  return (
    <View>
      <Text style={s.label} nativeID="challenge-goal-label">Goal for each person</Text>
      <View style={s.two}>
        <View style={[s.box, s.stepper, typed !== null && s.boxOn]}>
          {step('less', 'One less', stepDown(goal))}
          {typed === null ? (
            <Pressable onPress={() => setTyped(count(goal))} accessibilityRole="button" accessibilityLabel={`Goal for each person, ${now.text}`} style={s.numberRoom} testID="challenge-goal">
              <FitText room={room} style={[s.number, { width: room }]}>{count(goal)}</FitText>
            </Pressable>
          ) : (
            <TextInput value={typed} onChangeText={type} onBlur={done} autoFocus selectTextOnFocus keyboardType="number-pad" accessibilityLabel="Goal for each person" maxFontSizeMultiplier={1.1}
              style={[s.number, s.numberField]} testID="challenge-goal-field" />
          )}
          {step('more', 'One more', stepUp(goal))}
        </View>
        {fixed ? <View style={[s.box, s.unit]}><Text style={s.unitText}>{unit ?? own}</Text></View> : unit === null ? (
          <View style={[s.box, s.unit, inUse && s.boxOn]}>
            <TextInput ref={field} value={own} onChangeText={onOwn} onFocus={() => setInUse(true)} onBlur={() => setInUse(false)} maxLength={40} returnKeyType="done" autoCapitalize="none"
              placeholder="What counts" placeholderTextColor={fp.n700} accessibilityLabel="What counts" style={[s.unitText, s.unitField]} testID="challenge-unit-field"
              {...(Platform.OS === 'ios' ? { selectionColor: fp.forest } : { cursorColor: fp.forest })} />
            {inUse ? null : (
              <HapticPressable intent="light" onPress={onUnits} accessibilityRole="button" accessibilityLabel={`What counts, ${own || OWN}`} style={[s.square, s.unitOpen]} testID="challenge-unit-open">
                <CoachGlyph name="down" size={18} color={fp.brand400} />
              </HapticPressable>
            )}
          </View>
        ) : (
          <HapticPressable intent="light" onPress={onUnits} accessibilityRole="button" accessibilityLabel={`What counts, ${unit}`} containerStyle={s.unitRoom} style={[s.box, s.unit, s.whole]} testID="challenge-unit">
            <Text style={s.unitText}>{unit}</Text>
            <CoachGlyph name="down" size={18} color={fp.brand400} />
          </HapticPressable>
        )}
      </View>
    </View>
  );
}

/** `can`: which lengths may be picked. `min`: the earliest first day, null once the first day cannot move any more. */
export function DaysRow({ days, on, names, can, today, firstMoves, onDays, onLength }: {
  days: Days; on: Length | null; names: Record<Length, string>; can: (length: Length) => boolean; today: Date; firstMoves: boolean;
  onDays: (days: Days) => void; onLength: (length: Length) => void;
}): React.ReactElement {
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState<'first' | 'last' | null>(null);
  const answered = useRef(false);
  const { first, last } = days;
  const words = last ? `${dayWords(first)} to ${dayWords(last)}` : 'Pick dates';
  const afterFirst = addDays(first, 1);
  const min = open === 'first' || today > afterFirst ? today : afterFirst;
  const value = open === 'first' ? first : last && last >= min ? last : min;
  const show = (which: 'first' | 'last' | null) => { answered.current = false; setOpen(which); };
  const close = () => {
    // An iPhone's Done says the day that stands there is right; Android's window says so itself, or it was sent away.
    const goOn = open === 'first' && (Platform.OS === 'ios' || answered.current);
    // The iPhone's calendar marks the day it opens on: that day is then the last one.
    if (goOn && Platform.OS === 'ios' && !(last && last > first)) onDays({ first, last: afterFirst });
    show(goOn ? 'last' : null);
  };
  return (
    <View>
      <View style={s.daysLine}>
        <Text style={[s.label, s.daysLabel]}>How long</Text>
        <HapticPressable intent="light" onPress={() => show(open ? null : firstMoves ? 'first' : 'last')} accessibilityRole="button" accessibilityLabel={last ? `Pick dates, ${words}` : words}
          accessibilityState={{ expanded: open !== null }} style={s.dates} testID="challenge-dates">
          <Text style={s.datesText}>{words}</Text>
          <CoachGlyph name="right" size={16} weight={2} color={fp.brand400} />
        </HapticPressable>
      </View>
      {open ? (
        <View>
          <Text style={s.label} accessibilityLiveRegion="polite">{open === 'first' ? 'First day' : 'Last day'}</Text>
          <PhonePicker key={open} mode="day" value={value < min ? min : value} minDay={min} onClose={close} testID="challenge-picker"
            onPicked={(at) => { answered.current = true; onDays(open === 'first' ? { first: dayOf(at), last } : { first, last: dayOf(at) }); }} />
        </View>
      ) : null}
      <View accessibilityRole="radiogroup" accessibilityLabel="How long" style={s.lengths}>
        {LENGTHS.map((length) => (
          <HapticPressable key={length} intent="light" onPress={() => { if (on !== length) void HapticService.selection(); show(null); onLength(length); }} disabled={!can(length)} accessibilityRole="radio"
            accessibilityLabel={names[length]} accessibilityState={{ checked: on === length, disabled: !can(length) }} containerStyle={s.half}
            style={[s.length, on === length && s.lengthOn, !can(length) && s.dim]} testID={`challenge-length-${length}`}>
            <FitText room={(width - 2 * SIDE - 10) / 3 - 6} style={[s.lengthText, on === length && s.lengthTextOn]}>{names[length]}</FitText>
          </HapticPressable>
        ))}
      </View>
    </View>
  );
}

/** A row of the form: an icon, its words, and what stands at its right end. `quiet`: nothing is there yet. */
export function FormRow({ icon, words, quiet, end, label = words, onPress, testID }: {
  icon: CoachGlyphName; words: string; quiet?: boolean; end?: string; label?: string; onPress: () => void; testID: string;
}): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={s.row} testID={testID}>
      <CoachGlyph name={icon} color={fp.forest} />
      <Text style={[s.rowWords, quiet && s.quiet]}>{words}</Text>
      {end === undefined ? null : <><Text style={s.rowEnd}>{end}</Text><CoachGlyph name="right" size={18} color={fp.brand400} /></>}
    </HapticPressable>
  );
}

/** The coach's words over the card in the chat. */
export function WordsRow({ words, onWords }: { words: string; onWords: (words: string) => void }): React.ReactElement {
  const [typing, setTyping] = useState(false);
  if (!typing) return <FormRow icon="words" words={words || 'Add a few words'} quiet={!words} onPress={() => setTyping(true)} testID="challenge-words" />;
  return (
    <View style={[s.row, s.rowTyped]}>
      <View style={s.rowSign}><CoachGlyph name="words" color={fp.forest} /></View>
      <TypedInPlace start={words} onChangeText={onWords} onLeave={() => setTyping(false)} maxLength={4000} accessibilityLabel="Add a few words" style={[s.rowWords, s.wordsField]} testID="challenge-words-field" />
    </View>
  );
}

/** The whole row is the switch. */
export function BoardRow({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={() => { void HapticService.selection(); onChange(!on); }} accessibilityRole="switch" accessibilityState={{ checked: on }}
      accessibilityLabel="Leaderboard" accessibilityHint="Only people who agree are shown." style={s.row} testID="challenge-board">
      <CoachGlyph name="bars" color={fp.forest} />
      <View style={s.half}>
        <Text style={s.boardName}>Leaderboard</Text>
        <Text style={s.small}>Only people who agree are shown.</Text>
      </View>
      <View style={[s.track, on && s.trackOn]}><View style={s.knob} /></View>
    </HapticPressable>
  );
}

export function SmallWords({ children }: { children: string }): React.ReactElement {
  return <Text style={[s.small, s.under]} accessibilityLiveRegion="polite">{children}</Text>;
}

/** The page's sides; and how much more of its line the unit has than the number, as drawn. */
export const SIDE = 16;
const UNIT_WIDER = 20;
const s = StyleSheet.create({
  // Straight under the clock, as drawn: the 52 hold the room that Screen adds above a header.
  bar: { minHeight: 52, marginTop: -layout.statusBarGap, flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2, paddingHorizontal: 8, paddingBottom: 6 },
  square: { width: layout.touchMin, minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'center' },
  barTitle: { flex: 1, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 21, color: fp.ink },
  barTitleLeft: { textAlign: 'left', paddingLeft: 4 },
  foot: { gap: 10, marginHorizontal: SIDE - layout.gutter, marginBottom: 16 - layout.footerBottomGap },
  failed: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: fp.error },
  button: { minHeight: 52, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 16, backgroundColor: fp.forest },
  buttonOff: { backgroundColor: lightTokens.disabledBg },
  buttonText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.onDeep, textAlign: 'center' },
  buttonTextOff: { color: lightTokens.textOnDisabled },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.45) },
  sheet: { maxHeight: '80%', backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 8 },
  grab: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 14, backgroundColor: fp.sageLine },
  eyebrow: { fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.1, textTransform: 'uppercase', color: brand[500] },
  choices: { flexGrow: 0, marginTop: 2 },
  choice: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  choiceName: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink },
  tiles: { gap: 8, marginTop: 8 },
  tileLine: { flexDirection: 'row', gap: 8 },
  tileRoom: { flex: 1 },
  // A picked tile's edge takes the padding's room, so no word moves.
  tile: { flexGrow: 1, minHeight: 80, paddingTop: 7, paddingBottom: 8, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', borderRadius: radius.card, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0] },
  tileOn: { paddingTop: 6, paddingBottom: 7, paddingHorizontal: 4, borderWidth: 2, borderColor: fp.forest, backgroundColor: fp.sage },
  tileNumber: { fontFamily: 'CormorantGaramond_500Medium', fontSize: 30, lineHeight: 33, fontVariant: ['lining-nums'], color: fp.ink },
  tileSign: { marginTop: 5, marginBottom: 6 },
  tileWords: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 17, marginTop: 2, textAlign: 'center', color: fp.n700 },
  tileWordsOn: { color: colors.charcoal },
  nameLine: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontFamily: 'CormorantGaramond_500Medium', fontSize: 30, lineHeight: 36, fontVariant: ['lining-nums'], color: fp.ink },
  nameField: { minHeight: layout.touchMin, paddingVertical: 4, paddingHorizontal: 0, borderBottomWidth: 1.5, borderBottomColor: fp.forest },
  shrink: { flexShrink: 1 },
  small: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, color: fp.n700 },
  under: { marginTop: 8 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 16, color: colors.charcoal, marginBottom: 6 },
  two: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  box: { minHeight: 52, borderRadius: radius.input, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0], flexDirection: 'row', alignItems: 'center' },
  boxOn: { borderWidth: 1.5, borderColor: fp.forest, margin: 0 },
  stepper: { flex: 1, paddingHorizontal: 3, justifyContent: 'space-between' },
  dim: { opacity: 0.4 },
  numberRoom: { flex: 1, minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'center' },
  number: { fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 23, fontVariant: ['tabular-nums'], textAlign: 'center', color: fp.ink },
  numberField: { flex: 1, minWidth: 0, minHeight: layout.touchMin, padding: 0 },
  unit: { flexGrow: 1, flexShrink: 1, flexBasis: UNIT_WIDER, paddingHorizontal: 13, gap: 6 },
  whole: { flexBasis: 'auto' },
  unitRoom: { flexGrow: 1, flexShrink: 1, flexBasis: UNIT_WIDER },
  unitText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, color: fp.ink },
  unitField: { minWidth: 0, minHeight: 50, paddingVertical: 0, paddingHorizontal: 0 },
  unitOpen: { marginRight: -13 },
  daysLine: { minHeight: layout.touchMin, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8 },
  daysLabel: { marginBottom: 0 },
  dates: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 6 },
  datesText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 19, color: fp.forest },
  lengths: { flexDirection: 'row', padding: 3, borderRadius: radius.input, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0] },
  length: { minHeight: layout.touchMin, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  lengthOn: { backgroundColor: fp.forest },
  lengthText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 19, color: fp.forest },
  lengthTextOn: { color: fp.onDeep },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  rowTyped: { alignItems: 'flex-start' },
  rowSign: { minHeight: 36, justifyContent: 'center' },
  rowWords: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, color: fp.ink },
  wordsField: { minHeight: 36, paddingVertical: 6, paddingHorizontal: 0, borderBottomWidth: 1.5, borderBottomColor: fp.forest },
  quiet: { color: fp.n700 },
  rowEnd: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, fontVariant: ['tabular-nums'], color: fp.n700 },
  boardName: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, color: fp.ink },
  track: { width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: fp.sageLine },
  trackOn: { backgroundColor: fp.forest, alignItems: 'flex-end' },
  knob: { width: 26, height: 26, borderRadius: 13, backgroundColor: neutral[0] },
});
