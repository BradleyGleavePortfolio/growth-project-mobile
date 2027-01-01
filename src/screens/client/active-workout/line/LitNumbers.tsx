/**
 * LINE-NOW-M: the numbers of the set in front, each with the green line that says it can be changed. In one line under a
 * clip; without one they take its place, one to a line. A tap opens the number keyboard with the old number selected; then
 * both stand in one line as fields, in the same letters. What is typed goes to the engine with each key, cleaned as in
 * today's row (SetLogger). The seconds of a hold count down in their own place (LINE-PAIR-M, useHold).
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { previousSets } from '../sessionQuality';
import { parseRepsText, parseWeightText, sanitizeRepsText, sanitizeWeightText } from '../SetLogger';
import { roundOf } from '../supersetRounds';
import type { SessionSet } from '../types';
import { lineTextStyle, type LineButton, type LineDraw } from './LinePage';
import { asksWeight, numbersOf, type Cursor, type LineEngine, type SetNumbers } from './lineModel';
import { lastTimeWords, lineNowWords } from './lineNowWords';
import { ems, figureOf, leftEdge, lineColors, type LineRow } from './lineRules';
import type { Hold } from './useHold';
import { lineWords, numbersLine, numbersSpoken } from './lineWords';

export type NumberField = 'weight' | 'reps';
const FIELDS: readonly NumberField[] = ['weight', 'reps'];
/** One number: the figure that stands over the green line, and its unit. */
interface Part { field: NumberField; figure: string; unit: string; empty?: boolean }

/** One field lets go before the next is in use: the numbers close only when none is after this time. */
const LET_GO_MS = 100;
/** A rest ends by itself: a tap aimed at its page in that moment must not land on "Done" here (LinePage counts taps alone). */
const JUST_OPENED_MS = 500;
/** The room a number takes that nobody knows yet: nothing is drawn in it but the green line. */
const NOBODY = '00';
/** Room for the cursor behind the last figure: a phone moves the text of a field that is a hair too narrow. */
const CURSOR = 4;
/** The room between the letters of the lit numbers (SPEC). */
const TIGHT = -0.012;
const colors = lineColors.light;
/** For the finger only: a screen reader has the whole sentence on the line, and the fields themselves. */
const NOT_READ = { accessible: false, focusable: false, importantForAccessibility: 'no' } as const;
const HIDDEN = { ...NOT_READ, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/**
 * True for half a second after a page opened: its numbers, its button and "Not done" (LineRows) take no tap then. With `of`, also
 * after that changed on the same page.
 */
export function useJustOpened(of?: unknown): () => boolean {
  const [since, setSince] = useState(() => ({ of, at: Date.now() }));
  if (since.of !== of) setSince({ of, at: Date.now() });
  return () => Math.abs(Date.now() - since.at) < JUST_OPENED_MS;
}

/**
 * What a set shows, last time's set at its place, and whether its weight has to be asked for. A weight that nobody knows is
 * not shown as 0 lb: the count stands alone. `zero`: the fields in which the client typed a 0 of their own; it is a number,
 * no blank for last time's to fill. `empty`: in a free workout last time's numbers are a hint and no number of the set, so the
 * fields without one stay empty and ask.
 */
export function numbersAt({ exercises, history, bodyWeight, needsWeight, free }: LineEngine, { exercise, set }: Cursor, zero: readonly NumberField[] = []): { numbers: SetNumbers; last?: SessionSet; asks: boolean; empty: readonly NumberField[] } {
  const { exerciseId, exerciseName, unit, sets } = exercises[exercise];
  const timed = unit === 'seconds';
  const last = previousSets(history, exerciseName, unit)[set];
  const own = zero.includes('weight') ? { ...sets[set], prescribedZero: true } : sets[set];
  const ghost = free ? undefined : last;
  const numbers = numbersOf(own, ghost && zero.includes('reps') ? { ...ghost, reps: 0 } : ghost, bodyWeight[exerciseId], timed);
  const known = numbers.weight > 0 || !!own.prescribedZero || own.completed;
  const asks = asksWeight(own, ghost, needsWeight(exercise), timed);
  const empty = free && !own.completed ? FIELDS.filter((one) => (one === 'weight' ? asks : numbers.reps <= 0 && !zero.includes('reps'))) : [];
  return { numbers: { ...numbers, bw: numbers.bw || (!known && !empty.includes('weight')) }, last, asks, empty };
}

/** "35 lb, 10 times" in its parts; body weight has a count alone. */
const partsOf = (words: string): Part[] => words.split(', ').map(figureOf)
  .map(([figure, unit], i, all) => ({ field: i < all.length - 1 ? 'weight' : 'reps', figure, unit }));

const Mark = (place: { left: number; right?: number; width?: number; bottom?: number; height: number }) => <View testID="line-mark" pointerEvents="none" style={[styles.mark, place]} />;

/** The seconds that count: read when they are asked for, and never by themselves. */
const timer = (spoken: string) => ({ accessible: true, accessibilityRole: 'timer', accessibilityLabel: spoken }) as const;

/** A finger gets at least 48 of height; the words do not move for it. */
const reach = (height: number) => Math.max(0, Math.ceil((48 - height) / 2));

/**
 * The numbers in one line, as text or, with `field`, as fields: a field lies over its own letters, which are not seen then but
 * give it their width. `counts`: a hold runs, so nothing can be changed and no line says it can.
 */
function OneLine({ row, parts, spoken, onOpen, counts = false, field }: {
  row: LineRow<LineDraw>; parts: Part[]; spoken: string; onOpen: (field: NumberField) => void; counts?: boolean;
  field?: (part: Part, letters: TextStyle) => React.ReactNode;
}) {
  const { size = 0, height } = row;
  const { marginLeft, marginRight: _none, ...letters } = lineTextStyle(row, colors.ink);
  const space = ems(' ', 'upright', TIGHT) * size;
  const slop = reach(height);
  const drawn = parts.map((part, i) => {
    const style = [styles.row, { paddingVertical: slop, marginLeft: i ? space : 0 }];
    const inner = (
      <>
        <View>
          <Text allowFontScaling={false} numberOfLines={1} style={[letters, (field || part.empty) && styles.unseen, counts && styles.even]} {...(field && HIDDEN)}>{part.figure}</Text>
          {counts ? null : <Mark left={0.02 * size} right={0.02 * size} height={3} />}
          {field?.(part, letters)}
        </View>
        <Text allowFontScaling={false} numberOfLines={1} style={[letters, { marginLeft: space }]}>{part.unit}{i < parts.length - 1 ? ',' : ''}</Text>
      </>
    );
    return field || counts ? <View key={part.field} style={style}>{inner}</View> : (
      <Pressable key={part.field} onPress={() => onOpen(part.field)} {...NOT_READ} testID={`line-${part.field}`} style={({ pressed }) => [style, pressed && styles.pressed]}>{inner}</Pressable>
    );
  });
  const place = [styles.row, { marginLeft, marginVertical: -slop }];
  if (counts) return <View {...timer(spoken)} testID="line-numbers" style={place}>{drawn}</View>;
  return field ? <View style={place}>{drawn}</View> : (
    <Pressable onPress={() => onOpen(parts[0].field)} accessibilityRole="button" accessibilityLabel={spoken} testID="line-numbers" style={place}>{drawn}</Pressable>
  );
}

/**
 * The 0s the client typed, set by set: each is a number and no blank for last time's to fill. LineWorkout keeps them with the
 * set (`typed0`), so they are there after a rest, behind the dots and when the workout is opened again.
 */
export interface Zeros { of: (at: Cursor) => readonly NumberField[]; keep: (at: Cursor, fields: readonly NumberField[]) => void }

/** What was opened, asked for and typed in one set. `blank`: the fields that had no number when they were opened. */
interface Typing { here: string; open: NumberField | null; asked: boolean; text: Partial<Record<NumberField, string>>; blank: readonly NumberField[] }

/** The numbers of the set in front as lines for a page, whether the keyboard is up for them, and what the page's button does. */
export function useLitNumbers({ engine, at, large, onDone, zeros, hold }: {
  engine: LineEngine;
  at: Cursor;
  /** No clip: the numbers take its place. */
  large: boolean;
  onDone: (typed?: ReadonlyArray<NumberField>) => void;
  zeros: Zeros;
  /** Counts the seconds of a timed set; without one its button is "Done" from the start. */
  hold?: Hold;
}): { pieces: LineDraw[]; typing: boolean; button: LineButton } {
  const exercise = engine.exercises[at.exercise];
  const set = exercise.sets[at.set];
  // One page goes from set to set: nothing of the last one stays.
  const fresh: Typing = { here: `${at.exercise}-${at.set}`, open: null, asked: false, text: {}, blank: [] };
  const [state, setState] = useState(fresh);
  const current = (was: Typing) => (was.here === fresh.here ? was : fresh);
  const change = (next: (was: Typing) => Partial<Typing>) => setState((was) => ({ ...current(was), ...next(current(was)) }));
  const { here, open, asked, text, blank } = current(state);
  const zero = zeros.of(at);
  const { numbers, last, asks, empty } = numbersAt(engine, at, zero);

  const justOpened = useJustOpened();
  // "Last time ..." comes up where "Not done" stood: the second of two quick taps there is not meant for it.
  const justCame = useJustOpened(set.completed);

  const weight = useRef<TextInput>(null);
  const reps = useRef<TextInput>(null);
  // Told to come into use, never autoFocus and never by the tap itself: an iPhone selects the old number only then (SetLogger).
  useLayoutEffect(() => { if (open) (open === 'weight' ? weight : reps).current?.focus(); }, [open, here]);
  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stay = () => clearTimeout(leaving.current);
  useEffect(() => stay, []);
  const close = () => change(() => ({ open: null, text: {} }));
  /** The set has this number, if only a 0 that somebody meant. */
  const has = (field: NumberField) => numbers[field] > 0 || zero.includes(field) || (field === 'weight' && !!set.prescribedZero && !numbers.bw);
  const openField = (field: NumberField) => {
    if (justOpened()) return;
    stay();
    // A weight that was there when its field was opened, and is deleted then, has not been asked for yet.
    change((was) => ({ open: field, text: {}, blank: FIELDS.filter((one) => !has(one)), asked: was.asked || (field === 'weight' && asks) }));
  };
  // Android's Back puts the keyboard away and leaves the field in use. It tells of its keyboard when that comes and when it
  // goes, not when it stays for the next field: this listens for as long as any field is open.
  const typing = open !== null;
  useEffect(() => {
    if (!typing) return undefined;
    let up = false;
    const heard = [Keyboard.addListener('keyboardDidShow', () => { up = true; }), Keyboard.addListener('keyboardDidHide', () => { if (up) close(); })];
    return () => heard.forEach((one) => one.remove());
  }, [typing, here]); // eslint-disable-line react-hooks/exhaustive-deps -- `close` only sets the state of `here`

  const type = (field: NumberField, raw: string) => {
    const words = field === 'weight' ? sanitizeWeightText(raw) : sanitizeRepsText(raw);
    const value = field === 'weight' ? parseWeightText(words) : parseRepsText(words);
    change((was) => ({ text: { ...was.text, [field]: words } }));
    zeros.keep(at, [...zero.filter((one) => one !== field), ...(words && !value ? [field] : [])]);
    engine.enter(at.exercise, at.set, field, value);
  };
  /** The client's own text while it is typed; before that the number the set had when the field was opened. */
  const inField = (field: NumberField): string => text[field] ?? (has(field) && !blank.includes(field) ? String(numbers[field]) : '');
  /** What an empty field says is what "Done" saves: last time's number while the set is not done, else 0. */
  const inPlace = (field: NumberField): string => (empty.includes(field) ? '' : String(numbers[field]));

  const left = hold?.left ?? null;
  const counts = left !== null;
  const spoken = counts ? numbersSpoken({ ...numbers, reps: left })
    : lineNowWords.change(empty.includes('reps') ? lineWords.none : numbersSpoken(empty.length ? { ...numbers, bw: true } : numbers));
  const now = partsOf(numbersLine(counts ? { ...numbers, reps: hold!.total } : numbers))
    .map((part) => (empty.includes(part.field) ? { ...part, figure: NOBODY, empty: true } : part));
  const words = now.map(({ figure, unit }) => `${figure}\u00a0${unit}`).join(', ');
  /** What a number says now; its place and its size are those of the seconds the hold began with. */
  const shown = ({ field, figure }: Part) => (counts && field === 'reps' ? String(left) : figure);
  const pieces: LineDraw[] = [];
  if (open) {
    // Both, whatever the set shows: a load can be added to body weight.
    const parts = partsOf(numbersLine({ ...numbers, weight: 1, bw: false })).map((part) => ({ ...part, figure: inField(part.field) || inPlace(part.field) || NOBODY }));
    const number = roundOf(exercise, at.set) + 1;
    const field = ({ field: name }: Part, { lineHeight, paddingVertical: _none, marginTop, marginBottom: _foot, ...letters }: TextStyle) => (
      <>
        <TextInput
          ref={name === 'weight' ? weight : reps}
          value={inField(name)}
          onChangeText={(raw) => type(name, raw)}
          onFocus={() => { stay(); if (open !== name) openField(name); }}
          onBlur={() => { stay(); leaving.current = setTimeout(close, LET_GO_MS); }}
          keyboardType={name === 'weight' ? 'decimal-pad' : 'number-pad'}
          placeholder={inPlace(name)}
          placeholderTextColor={colors.soft}
          selectTextOnFocus
          // Behind the letters on Android; the cursor itself on an iPhone.
          selectionColor={Platform.OS === 'android' ? colors.mark : colors.fill}
          cursorColor={colors.fill}
          allowFontScaling={false}
          accessibilityLabel={name === 'weight' ? lineNowWords.weightField(number) : lineNowWords.countField(number, numbers.timed)}
          testID={`line-${name}-field`}
          style={[letters, styles.field, { top: marginTop, height: lineHeight }]}
        />
        {open === name ? null : <Pressable onPress={() => openField(name)} {...NOT_READ} testID={`line-${name}`} style={StyleSheet.absoluteFill} />}
      </>
    );
    pieces.push({
      kind: 'lead', text: parts.map(({ figure, unit }) => `${figure}\u00a0${unit}`).join(', '),
      draw: (row) => <OneLine row={row} parts={parts} spoken={spoken} onOpen={openField} field={field} />,
    });
  } else if (!large) {
    pieces.push({ kind: 'lead', text: words, draw: (row) => <OneLine row={row} parts={now.map((part) => ({ ...part, figure: shown(part) }))} spoken={spoken} onOpen={openField} counts={counts} /> });
  } else {
    pieces.push(...now.map(({ field, figure, unit, empty: blankOne }, i): LineDraw => ({
      kind: 'figure', blank: blankOne, text: `${figure}\u00a0${unit}`, shown: counts && field === 'reps' ? `${left}\u00a0${unit}` : undefined,
      draw: ({ size = 0, height }, _colors, drawn) => (counts ? <View {...(i ? HIDDEN : timer(spoken))} testID={i ? undefined : 'line-numbers'} style={styles.large}>{drawn}</View> : (
        <Pressable
          onPress={() => openField(field)}
          {...(i ? HIDDEN : { accessibilityRole: 'button', accessibilityLabel: spoken })}
          testID={`line-${field}`}
          style={({ pressed }) => [styles.large, { paddingVertical: reach(height), marginVertical: -reach(height) }, pressed && styles.pressed]}
        >
          {drawn}
          <Mark left={0} width={(ems(figure, 'figures', -0.02) - 0.03) * size + leftEdge(figure[0], size)} bottom={reach(height)} height={4} />
        </Pressable>
      )),
    })));
  }
  if (last && !set.completed) {
    const { names, ...said } = lastTimeWords(last, numbers, !!engine.free);
    const take = () => {
      if (justCame()) return;
      void HapticService.softImpact();
      stay();
      Keyboard.dismiss();
      close();
      zeros.keep(at, zero.filter((one) => !names.includes(one)));
      names.forEach((one) => engine.enter(at.exercise, at.set, one, last[one]));
    };
    pieces.push({ kind: 'last', ...said, onPress: counts ? undefined : take });
  }
  const press = (act: () => void) => () => { if (!justOpened()) { Keyboard.dismiss(); act(); } };
  let button: LineButton = { label: lineWords.done, onPress: press(() => onDone(zero)) };
  if (empty.includes('reps')) {
    // Free: the button asks for what is missing, the weight before the count, and is "Done" when there is a number to save.
    button = open === 'reps' ? { ...button, off: true } : { label: open ? lineWords.next : lineWords.log, onPress: () => openField(asks && !asked ? 'weight' : 'reps') };
  // A weight that nobody knows is asked for once; the next tap is Done.
  } else if (asks && !asked) button = { label: lineWords.addWeight, onPress: () => openField('weight') };
  else if (hold && counts) {
    // Full or stopped early: the set keeps the seconds that were held, and no blank for last time's to fill.
    const held = () => {
      engine.enter(at.exercise, at.set, 'startedWith', hold.total);
      engine.enter(at.exercise, at.set, 'reps', hold.end());
      onDone([...zero, 'reps']);
    };
    button = { label: lineWords.done, look: left ? 'outline' : 'fill', onPress: press(held) };
  } else if (hold && numbers.timed && !set.completed && numbers.reps > 0) {
    button = { label: lineWords.start, onPress: press(() => { close(); engine.rest.end(); hold.start(numbers.reps); }) };
  }
  return { pieces, typing, button };
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  large: { alignSelf: 'flex-start' },
  mark: { position: 'absolute', bottom: 0, borderRadius: 2, backgroundColor: colors.mark },
  pressed: { opacity: 0.6 },
  field: { position: 'absolute', left: 0, right: -CURSOR, padding: 0, includeFontPadding: false },
  unseen: { opacity: 0 },
  /** All figures of one width: the unit beside them stands still. */
  even: { fontVariant: ['lining-nums', 'tabular-nums'] },
});
