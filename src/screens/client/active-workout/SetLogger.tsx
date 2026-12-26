import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import { layout, lightTokens as sc } from '../../../theme/tokens';
import type { SessionSet } from './types';
import type { ActiveWorkoutStyles } from './styles';
import { readsBW } from '../../../utils/workout/bodyWeight';
import { lineWidth } from '../../../ui/text/FitText';

/**
 * Clean what the client typed into a weight cell. Keeps digits and ONE
 * decimal separator (a comma is read as a decimal point), so "17.5" and
 * "17,5" both stay 17.5 while the client is still typing "17.".
 */
export function sanitizeWeightText(raw: string): string {
  const normalized = raw.replace(',', '.').replace(/[^0-9.]/g, '');
  const firstDot = normalized.indexOf('.');
  if (firstDot === -1) return normalized;
  return (
    normalized.slice(0, firstDot + 1) +
    normalized.slice(firstDot + 1).replace(/\./g, '')
  );
}

export function sanitizeRepsText(raw: string): string {
  return raw.replace(/[^0-9]/g, '');
}

export function parseWeightText(text: string): number {
  const v = parseFloat(text);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

export function parseRepsText(text: string): number {
  const v = parseInt(text, 10);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/** C1 v2 inline numbers: how wide a field is for its digits at the user's text size (NumericCell, `fit`). */
const fieldWidth = (digits: string, { min, size }: { min: number; size: number }, fontScale: number) =>
  Math.max(min, Math.ceil(lineWidth([[digits, { fontSize: size }]]) * fontScale) + 6);
const [WEIGHT, REPS] = [{ min: 40, size: 18 }, { min: 28, size: 18 }];

/** Two taps closer than this are one. */
const DOUBLE_TAP_MS = 500;

/**
 * A numeric cell that keeps the client's own text while they type.
 *
 * The previous cells were controlled by the parsed number
 * (`value={String(parseFloat(text))}`), which threw away a trailing
 * decimal point: typing 17.5 lb saved 175 lb. The draft text is now the
 * source of what is shown; the parsed number is reported upward on every
 * keystroke. When the number changes from outside (Add Set copies the
 * previous set, a resumed session), the draft follows it.
 */
function NumericCell({
  value,
  sanitize,
  parse,
  onChangeValue,
  onBlankChange,
  placeholder,
  showZero = false,
  style,
  placeholderTextColor,
  keyboardType,
  accessibilityLabel,
  testID,
  inputRef,
  fit,
}: {
  value: number;
  sanitize: (raw: string) => string;
  parse: (text: string) => number;
  onChangeValue: (v: number) => void;
  onBlankChange: (blank: boolean) => void;
  placeholder: string;
  showZero?: boolean;
  style: React.ComponentProps<typeof TextInput>['style'];
  placeholderTextColor: string;
  keyboardType: 'decimal-pad' | 'number-pad';
  accessibilityLabel: string;
  testID?: string;
  inputRef?: React.Ref<TextInput>;
  /** C1 v2 inline numbers: as wide as their digits at the user's text size, never less than `min`. An iPhone drops the last
   *  letter of a field that is a point too narrow ("13" for 135), so the width is the letters' own (FitText's measured
   *  table), the field's padding (2 and 2) and 2 for the cursor. */
  fit?: { min: number; size: number };
}) {
  const { fontScale } = useWindowDimensions();
  const [text, setText] = useState(value > 0 || showZero ? String(value) : '');
  useEffect(() => {
    setText((cur) => {
      if (parse(cur) === value && !(cur === '' && showZero)) return cur;
      return value > 0 || showZero ? String(value) : '';
    });
  }, [value, parse, showZero]);
  useEffect(() => { onBlankChange(text === ''); }, [text, onBlankChange]);
  return (
    <TextInput
      ref={inputRef}
      style={fit ? [style, { width: fieldWidth(text || placeholder, fit, fontScale || 1) }] : style}
      value={text}
      onChangeText={(raw) => {
        const next = sanitize(raw);
        setText(next);
        onChangeValue(parse(next));
      }}
      keyboardType={keyboardType}
      placeholder={placeholder}
      placeholderTextColor={placeholderTextColor}
      selectTextOnFocus
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    />
  );
}

export function SetLogger({
  set,
  setIdx,
  exIdx,
  onUpdate,
  onToggleComplete,
  colors,
  styles,
  previous,
  editable = true,
  hideCompletion = false,
  nextUp = false,
  timed = false,
  bodyWeight = false,
  needsWeight = false,
  onRemove,
  exerciseName = '',
  round,
  cardSides = 0,
}: {
  set: SessionSet;
  setIdx: number;
  exIdx: number;
  onUpdate: <K extends keyof SessionSet>(exIdx: number, setIdx: number, field: K, value: SessionSet[K]) => void;
  onToggleComplete: (exIdx: number, setIdx: number) => void;
  colors: ThemeColors;
  styles: ActiveWorkoutStyles;
  previous?: SessionSet;
  editable?: boolean;
  hideCompletion?: boolean;
  /** C1 v2: the next set to do in the exercise in progress (filled "As planned"). */
  nextUp?: boolean;
  /** TIMED-SETS-M: a timed row; the count is seconds (still saved as reps_per_set). */
  timed?: boolean;
  /** FIX-928-BW (#197-E10): a body-weight exercise; an unloaded set reads "BW", spoken "body weight". */
  bodyWeight?: boolean;
  /** LOGGER-WEEK-ONE-M: the exercise is known to take a weight, so a set without one asks for it once before it is done. */
  needsWeight?: boolean;
  /** SET-EDIT-M: removes this set; absent, the row has no remove (the last set of a saved workout). */
  onRemove?: (exIdx: number, setIdx: number) => void;
  /** SET-EDIT-M: names the exercise in the remove control's spoken label. */
  exerciseName?: string;
  /** LOGGER-SUPERSET-M: the round (from 1) this row stands under in a superset. It says the number of the set, and each spoken label names the exercise. */
  round?: number;
  /** LOGGER-PREVIOUS-M: what the card around the row takes on both sides, in pt. */
  cardSides?: number;
}) {
  const number = round ?? setIdx + 1;
  const say = (label: string) => (round === undefined ? label : `${exerciseName}, ${label[0].toLowerCase()}${label.slice(1)}`);
  // The count's words: "reps" as on main, "seconds" / "sec" for a timed row.
  const spoken = timed ? 'seconds' : 'reps';
  const shownUnit = timed ? ' sec' : '';
  // An explicitly typed zero is an entry, not a blank ghost to replace.
  const [weightBlank, setWeightBlank] = useState(set.weight <= 0 && !set.prescribedZero);
  const [repsBlank, setRepsBlank] = useState(set.reps <= 0);
  // C1 v2: a set that is not next is a text row until the client taps its numbers.
  const [editing, setEditing] = useState(false);
  // LOGGER-WEEK-ONE-M: when the pill asked for this set's weight (0: not yet).
  const [askedAt, setAskedAt] = useState(0);
  const weightInput = useRef<TextInput>(null);
  // One call an opening, never autoFocus: an iPhone selects the old number only in a box that is told to come into use
  // (React Native 0.85.3, as in StepperField), and with the cursor behind 135 a typed 140 becomes 135140.
  useLayoutEffect(() => { if (editing) weightInput.current?.focus(); }, [editing]);
  // A 320 pt phone cannot fit the next set's fields beside its filled pill
  // (FR-917R3B renders): there the next set is its text row too (dashed, tap
  // to type) and the pill drops its tick, so the row stays on one line.
  // BEAUTY-928 (renders at 360 pt, 100% text): a timed row's "sec" makes the
  // next set's fields about 28 pt wider, so below 390 pt the filled pill
  // dropped under the numbers. A timed next set is its text row there too.
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < (timed ? 390 : 360);
  // C1 v2: a set with a plan (the coach's numbers, a typed value or the last
  // workout's set) is done in one tap with "As planned"; the tap fills any
  // blank from the previous set, as the check did. Not on screens without the
  // done button (the history edit keeps main's row).
  const asPlanned = !hideCompletion && !set.completed && (!!set.prescribedZero || set.weight > 0 || set.reps > 0 || !!previous);
  // Last time's numbers stand in for a blank until the set is done; a done set shows what it holds, which is what is saved.
  const ghost = set.completed ? undefined : previous;
  // FIX-928-BW: the weight cell of an unloaded body-weight set shows "BW" (its
  // placeholder) and no "lb"; a coach's 0 stays this set's weight, a load typed
  // in reads "lb" again. Last time's load still shows when the coach set none.
  const bwCell = !hideCompletion && readsBW(bodyWeight, set.weight) && (!!set.prescribedZero || readsBW(bodyWeight, ghost?.weight));
  const weightCell = (style: React.ComponentProps<typeof TextInput>['style'], fit?: { min: number; size: number }) => (
    <NumericCell
      inputRef={weightInput}
      fit={fit}
      style={style}
      value={set.weight}
      sanitize={sanitizeWeightText}
      parse={parseWeightText}
      onChangeValue={(v) => onUpdate(exIdx, setIdx, 'weight', v)}
      onBlankChange={setWeightBlank}
      placeholder={bwCell ? 'BW' : String(ghost?.weight ?? 0)}
      showZero={!bwCell && (!!set.prescribedZero || (set.completed && previous?.weight === 0))}
      keyboardType="decimal-pad"
      placeholderTextColor={sc.textMuted}
      // LO-928 C2: a body-weight cell is named "body weight", not "in pounds".
      accessibilityLabel={say(bwCell ? `Set ${number} weight, body weight` : `Set ${number} weight in pounds`)}
      testID={`set-weight-${exIdx}-${setIdx}`}
    />
  );
  const repsCell = (style: React.ComponentProps<typeof TextInput>['style'], fit?: { min: number; size: number }) => (
    <NumericCell
      fit={fit}
      style={style}
      value={set.reps}
      sanitize={sanitizeRepsText}
      parse={parseRepsText}
      onChangeValue={(v) => onUpdate(exIdx, setIdx, 'reps', v)}
      onBlankChange={setRepsBlank}
      placeholder={String(ghost?.reps ?? 0)}
      keyboardType="number-pad"
      placeholderTextColor={sc.textMuted}
      accessibilityLabel={say(`Set ${number} ${spoken}`)}
      testID={`set-reps-${exIdx}-${setIdx}`}
    />
  );
  // Only the next set (or one the client tapped) shows its fields; another
  // set is text, done in one tap or changed by tapping its numbers.
  const fields = (nextUp && !narrow) || editing;
  // LOGGER-WEEK-ONE-M: nothing says this set's weight (no coach, no last time, nothing typed). One tap would save 0 lb, so
  // the first tap opens the weight field instead; the next tap saves what is there, a typed 0 or an empty field too.
  const noWeight = needsWeight && !hideCompletion && !timed && !set.completed && !set.prescribedZero && !previous
    && set.weight <= 0 && !(fields && !weightBlank);
  const asks = noWeight && !askedAt;
  // SET-EDIT-M: the remove control. On the live row it shows only while the
  // row's numbers are open, on a line under them (the drawn row has no room
  // beside them); in the history edit it takes the empty Previous slot.
  const tools = !hideCompletion && fields && !!onRemove;
  const removeSet = onRemove ? (
    <HapticPressable
      intent="warning"
      style={hideCompletion ? styles.previousSet : styles.toolButton}
      disabled={!editable}
      onPress={() => onRemove(exIdx, setIdx)}
      accessibilityRole="button"
      accessibilityLabel={`Remove set ${number} from ${exerciseName}`}
      testID={`remove-set-${exIdx}-${setIdx}`}
    >
      <Ionicons name="trash-outline" size={22} color={sc.textMuted} />
    </HapticPressable>
  ) : null;
  // LOGGER-PREVIOUS-M: whether words fit beside each other is worked out here from their letters, as FitText does; a sum that
  // is a hair too large only turns early. The row is 12 wider than its card on each side and keeps 16 and 6 for itself.
  const letters = (text: string, style: React.ComponentProps<typeof Text>['style']) => lineWidth([[text.replace('×', '+'), style]]) * (fontScale || 1);
  const room = width - 2 * layout.gutter - cardSides + 24 - 22;
  const lastTime = previous ? `${readsBW(bodyWeight, previous.weight) ? 'BW' : previous.weight} × ${previous.reps}${shownUnit}` : '';
  const twoLines = !hideCompletion && Number(styles.previousLine.marginLeft) + letters('Previous', styles.previousSetLabel) + 6
    + letters(lastTime, styles.previousSetValue) > room - (tools ? 44 : 0);
  const usePrevious = previous ? (
    <HapticPressable
      intent="light"
      disabled={set.completed || !editable}
      style={hideCompletion ? styles.previousSet : [styles.previousLine, twoLines && styles.previousTwoLines]}
      // LO-960R1 B1: the row lays out HapticPressable's wrapper, not the inner button, so what gives Previous its width
      // stands on the wrapper alone. On the button, inside a column, it is a height (WALK-MENDS-M, styles.previousLine).
      containerStyle={hideCompletion ? undefined : tools ? styles.previousBesideBin : styles.previousOwnLine}
      accessibilityRole="button"
      // The set of last time the numbers come from; after a swap the row can stand in a later round.
      accessibilityLabel={say(`Use previous set ${setIdx + 1}: ${readsBW(bodyWeight, previous.weight) ? 'body weight' : `${previous.weight} pounds`}, ${previous.reps} ${spoken}`)}
      onPress={() => {
        onUpdate(exIdx, setIdx, 'weight', previous.weight);
        onUpdate(exIdx, setIdx, 'reps', previous.reps);
      }}
    >
      <Text style={styles.previousSetLabel}>Previous</Text>
      <Text style={styles.previousSetValue}>{lastTime}</Text>
    </HapticPressable>
  ) : null;
  // The history edit (no done button) keeps main's grid row.
  if (hideCompletion) {
    return (
      <View style={[styles.setRow, set.completed && styles.setRowCompleted]} pointerEvents={editable ? 'auto' : 'none'}>
        <Text style={[styles.setText, { width: 36 }]}>{setIdx + 1}</Text>
        {weightCell([styles.setInput, { flex: 1 }])}
        {repsCell([styles.setInput, { flex: 1 }])}
        {usePrevious ?? removeSet ?? <View style={styles.previousSet} />}
      </View>
    );
  }
  // C1 v2 (MOCKUP3/C1/style-c-v2 C2_logger): a text row "Set 2  155 lb × 6";
  // the numbers are the fields (tap to type). The next set to do is lifted
  // (white row, forest bar) with the filled "As planned". Last time's numbers
  // stay one tap away on the next set and on a set typed away from them.
  const differs = !!previous && (previous.weight !== set.weight || previous.reps !== set.reps);
  const showPrevious = !!usePrevious && !set.completed && (nextUp || differs);
  const zero = !!set.prescribedZero || (set.completed && previous?.weight === 0);
  const shownWeight = set.weight > 0 || zero ? set.weight : ghost?.weight ?? 0;
  const shownReps = set.reps > 0 ? set.reps : ghost?.reps ?? 0;
  const quiet = !(set.weight > 0 || zero) || !(set.reps > 0);
  const bw = readsBW(bodyWeight, shownWeight);
  const shownText = `${bw ? 'BW' : `${shownWeight} lb`} × ${shownReps}${shownUnit}`;
  const unit = (text: string) => letters(text, styles.setLineUnit) + 4;
  const numbersWide = (round === undefined ? Math.max(36, letters(`Set ${number}`, styles.setLineLabel)) + 10 : 0) + (fields
    ? fieldWidth(String(shownWeight), WEIGHT, fontScale || 1) + unit(bw ? '×' : 'lb ×') + fieldWidth(String(shownReps), REPS, fontScale || 1) + (timed ? unit('sec') : 0)
    : letters(shownText, styles.setLineText));
  // Where "As planned" goes under the numbers, 6 pt stand between it and "Previous", as while a set is open.
  const pillUnder = showPrevious && numbersWide + 8 + 18 + (nextUp && !narrow ? 20 : 0) + letters('As planned', styles.asPlannedText) > room;
  return (
    <View style={[styles.setLine, nextUp && styles.setLineNext, (tools || pillUnder) && styles.setLineOpen]} pointerEvents={editable ? 'auto' : 'none'} testID={`set-row-${exIdx}-${setIdx}`}>
      <View style={styles.setLineMain}>
        {round === undefined ? <Text style={styles.setLineLabel}>Set {setIdx + 1}</Text> : null}
        {fields ? (
          <View style={styles.setLineValue}>
            {weightCell([styles.setLineInput, styles.setLineWeight, nextUp && styles.setLineInputNext], WEIGHT)}
            <Text style={styles.setLineUnit} accessible={false}>{bwCell && weightBlank ? '×' : 'lb ×'}</Text>
            {repsCell([styles.setLineInput, styles.setLineReps, nextUp && styles.setLineInputNext], REPS)}
            {timed ? <Text style={styles.setLineUnit} accessible={false}>sec</Text> : null}
          </View>
        ) : (
          <HapticPressable intent="light" style={[styles.setLineValue, nextUp && styles.setLineInputNext]} onPress={() => setEditing(true)}
            accessibilityRole="button" accessibilityLabel={say(`Set ${number}, ${bw ? 'body weight' : `${shownWeight} pounds`}, ${shownReps} ${spoken}. Change the numbers`)}
            testID={`set-value-${exIdx}-${setIdx}`}>
            <Text style={[styles.setLineText, (quiet || (!set.completed && !nextUp)) && styles.setLineTextQuiet]}>{shownText}</Text>
          </HapticPressable>
        )}
      </View>
      <HapticPressable
        intent="medium"
        containerStyle={styles.setLineDone}
        style={asPlanned || asks ? [styles.asPlannedBtn, nextUp && styles.asPlannedBtnNext]
          : [styles.checkBtn, set.completed && styles.checkBtnDone]}
        disabled={!editable}
        onPress={() => {
          // A done set with its numbers open: the tick closes them and the set stays done with what was typed.
          if (set.completed && editing) {
            setEditing(false);
            return;
          }
          if (asks) {
            setAskedAt(Date.now());
            if (editing) weightInput.current?.focus(); // its field is open already
            else setEditing(true); // the row opens with the cursor in its weight field
            return;
          }
          // The second of two fast taps on "Add weight" is the same tap, not a 0 (a phone clock set back does not hold the pill).
          if (noWeight && Math.abs(Date.now() - askedAt) < DOUBLE_TAP_MS) return;
          // Without its fields on screen, a blank is read from the set itself.
          // A BW cell is blank on screen, but a coach's 0 is still the weight.
          const blankWeight = fields ? weightBlank && !(bwCell && set.prescribedZero) : set.weight <= 0 && !set.prescribedZero;
          const blankReps = fields ? repsBlank : set.reps <= 0;
          if (!set.completed && previous) {
            if (blankWeight) onUpdate(exIdx, setIdx, 'weight', previous.weight);
            if (blankReps) onUpdate(exIdx, setIdx, 'reps', previous.reps);
          }
          setEditing(false);
          onToggleComplete(exIdx, setIdx);
        }}
        hitSlop={{ top: 6, bottom: tools ? 0 : 6, left: 6, right: 6 }}
        accessibilityRole={asks ? 'button' : 'checkbox'}
        accessibilityState={asks ? undefined : { checked: set.completed }}
        // LO-917R3 C3: the pill's words are in its name.
        accessibilityLabel={say(asks ? `Add a weight for set ${number}` : asPlanned ? `As planned, mark set ${number} done` : `Mark set ${number} done`)}
        testID={`set-done-${exIdx}-${setIdx}`}
      >
        {asPlanned || asks ? <>
          {nextUp && !narrow ? <Ionicons name={asks ? 'add' : 'checkmark'} size={16} color={sc.textOnAccent} /> : null}
          <Text style={[styles.asPlannedText, { color: nextUp ? sc.textOnAccent : sc.textMuted }]}>{asks ? 'Add weight' : 'As planned'}</Text>
        </> : <Ionicons name="checkmark" size={16} color={set.completed ? colors.textOnPrimary : colors.textMuted} />}
      </HapticPressable>
      {tools ? (
        <View style={styles.setLineTools}>
          {showPrevious ? usePrevious : null}
          {removeSet}
        </View>
      ) : showPrevious ? usePrevious : null}
    </View>
  );
}
