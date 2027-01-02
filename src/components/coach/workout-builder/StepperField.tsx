import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Keyboard, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import HapticPressable from '../../HapticPressable';
import { parseWeightText, sanitizeWeightText } from '../../../screens/client/active-workout/SetLogger';
import { radius, spacing, typography, type SemanticTokens } from '../../../theme/tokens';
import type { Words } from '../../../utils/workout/changeLine';

/**
 * LS-928 B5: one line of the K3 Style C row's stepper card. The number
 * stays typeable (the same field as before); minus and plus move it by `step`
 * and never below `min` or past 9999 (the field's four digits). A box that is
 * emptied, or has a number under `min`, keeps what is typed until it is left,
 * and is `min` then: the server refuses a whole save for one number under 1.
 *
 * PLAN-DAY-EXERCISE-M: moved here from the workout builder as it was. `max`, `show`, `weight` and `closer` are for the
 * page of one exercise of a client's day. BUILDER-ROWS-M: `big` is for that page in the builder, as C_row draws its numbers.
 * A time (`show`) reads "2:00" until it is tapped: then it is a box of seconds like the others, and reads as before once it is left.
 */
export default function StepperField(props: {
  label: string;
  spoken: string;
  value: number;
  onChange: (n: number) => void;
  sc: SemanticTokens;
  /** How far one tap goes, or the number it leads to. */
  step: number | ((value: number, dir: -1 | 1) => number);
  min?: number;
  editable?: boolean;
  /** BUILDER-SAVE-M: a save runs. Minus and plus are off, and look as they did. */
  held?: boolean;
  divider?: boolean;
  /** The highest number: plus is dimmed there. */
  max?: number;
  /** A time in seconds: these words stand in place of the field, as wide and as high, until a tap on them. */
  show?: (value: number) => Words;
  /** The label of a time while it is typed. */
  typing?: string;
  /** A weight, and its spoken name: the field takes a point with one digit after it, and 0 stands there as "none". */
  weight?: string;
  /** The lines stand 52 points apart, not 60, so that a whole page fits one screen. The buttons stay 44, 8 between them. */
  closer?: boolean;
  /** The number in 22 points, with this much room between its buttons, which are forest green. */
  big?: number;
}) {
  const { label, spoken, value, onChange, sc, step, min = 0, editable = true, held = false, divider, max = 9999, show, typing, weight, closer, big } = props;
  // Only for the number it was typed over: an undo or a newer plan shows its own.
  const [typed, setTyped] = useState<{ text: string; over: number } | null>(null);
  const draft = typed?.over === value ? typed.text : undefined;
  const [opened, setOpened] = useState(false);
  const box = useRef<TextInput>(null);
  const inUse = useRef(false);
  const stepped = useRef<number | null>(null); // the number that plus or minus has just asked for
  // Asked for once an opening, in place of autoFocus: an iPhone selects the old number only in a box that is told to come into use.
  useLayoutEffect(() => { if (opened) box.current?.focus(); }, [opened]);
  // Android's Back closes the keyboard and leaves the box in use. On an iPhone the box is left with it, and what goes down can be another box's.
  useEffect(() => {
    if (!opened || Platform.OS !== 'android') return undefined;
    const down = Keyboard.addListener('keyboardDidHide', () => setOpened(false));
    return () => down.remove();
  }, [opened]);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const canDown = (editable || held) && value > min;
  const canUp = (editable || held) && value < max;
  const sign = big ? sc.accentText : sc.textPrimary;
  const button = (dir: -1 | 1, enabled: boolean) => (
    <HapticPressable
      intent="light"
      accessibilityRole="button"
      accessibilityLabel={`${dir < 0 ? 'Decrease' : 'Increase'} ${spoken}`}
      accessibilityState={{ disabled: !enabled || held }}
      disabled={!enabled || held}
      onPress={() => {
        stepped.current = clamp(typeof step === 'function' ? step(value, dir) : value + dir * step);
        setTyped(null);
        onChange(stepped.current);
      }}
      style={[stepperStyles.button, { borderColor: sign, backgroundColor: sc.bgSurface }, !enabled && { opacity: 0.4 }]}
    >
      <Ionicons name={dir < 0 ? 'remove-outline' : 'add-outline'} size={22} color={sign} />
    </HapticPressable>
  );
  const words = show?.(value);
  const inUnits = /\d [a-z]/.test(words?.shown ?? ''); // "45 sec", not "2:00"
  const number = [typography.h4, stepperStyles.value, !!(big || words || weight) && stepperStyles.wide, !!big && { width: big, fontSize: 22, lineHeight: 28 }];
  const largest = big ? LARGEST_TEXT * (17 / 22) : LARGEST_TEXT;
  const text = draft ?? (weight && !value ? '' : String(value));
  // Plus and minus in a box in use: an iPhone would leave the cursor in front of the new number, so it is selected as the old one was.
  useLayoutEffect(() => {
    if (stepped.current === value && (opened || inUse.current)) box.current?.setSelection?.(0, text.length); // a browser's box has no such command
    stepped.current = null;
  }, [opened, value, text]);
  // The text stays as typed ("187.") while the field is in use; its number is handed on with every letter.
  const typeWeight = (t: string) => {
    const clean = sanitizeWeightText(t).replace(/(\.\d).*$/, '$1');
    const next = clamp(parseWeightText(clean));
    setTyped(next === parseWeightText(clean) ? { text: clean, over: next } : null);
    onChange(next);
  };
  return (
    <View style={[stepperStyles.line, closer && stepperStyles.closer, divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.surface.sageLine }]}>
      <Text style={[typography.body, stepperStyles.label, { color: sc.textPrimary }]}>{(opened && typing) || label}</Text>
      <View style={stepperStyles.group}>
        {button(-1, canDown)}
        {words && !opened ? (
          <HapticPressable accessibilityRole="button" disabled={!editable} onPress={() => setOpened(true)} style={stepperStyles.words}>
            <Text accessibilityLabel={`${label}, ${words.spoken}`} accessibilityLiveRegion="polite" maxFontSizeMultiplier={inUnits ? Math.min(largest, LARGEST_TIME) : largest}
              style={[number, { minHeight: 0, color: sc.textPrimary }, inUnits && stepperStyles.time]}>{words.shown}</Text>
          </HapticPressable>
        ) : (
        <TextInput
          ref={box}
          accessibilityLabel={words ? `${label} in seconds` : weight ?? label}
          accessibilityValue={weight && !text ? { text: 'none' } : undefined}
          value={text}
          editable={editable}
          onChangeText={weight ? typeWeight : (t) => {
            const parsed = parseInt(t.replace(/[^0-9]/g, ''), 10);
            const next = Number.isFinite(parsed) ? parsed : 0;
            setTyped(next < min ? { text: t, over: value } : null);
            if (next >= min) onChange(clamp(next));
          }}
          onFocus={() => { inUse.current = true; }}
          onBlur={() => {
            inUse.current = false;
            setOpened(false);
            if (draft === undefined) return;
            setTyped(null);
            if (!weight) onChange(min);
          }}
          keyboardType={weight ? 'decimal-pad' : 'number-pad'}
          style={[number, { color: sc.textPrimary }]}
          maxLength={weight ? 6 : 4}
          maxFontSizeMultiplier={largest}
          selectTextOnFocus // the first digit takes the place of the old number
          {...(weight ? { placeholder: 'none', placeholderTextColor: sc.textPrimary } : null)}
        />
        )}
        {button(1, canUp)}
      </View>
    </View>
  );
}

const LARGEST_TEXT = 1.5; // "100" fits its box of 60 up to here, "187.5" and "2:00" the wide one
const LARGEST_TIME = 1.3; // "45 sec" and "20 min" fit the wide one on one line up to here

const stepperStyles = StyleSheet.create({
  // The minus-number-plus group moves under its label as one group when they
  // do not fit on one line (320 wide, large text). The number is 60 wide:
  // four 17 px digits at 130% text (about 55) still fit.
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.sm, rowGap: spacing.xs, paddingVertical: spacing.sm },
  closer: { paddingVertical: spacing.xs },
  // It never shrinks: a phone gives a part that both grows and shrinks only the room left over, never turns the line, and breaks the word.
  label: { flexGrow: 1, flexShrink: 0, maxWidth: '100%' },
  group: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginStart: 'auto' },
  button: { width: 44, height: 44, borderRadius: radius.chip, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  value: { width: 60, minHeight: 44, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontVariant: ['tabular-nums'], paddingVertical: 0 },
  // "187.5" and "2:00" need more room than four digits: they take the gaps beside them, so the buttons of all lines stay in line.
  wide: { width: 60 + 2 * spacing.sm, marginHorizontal: -spacing.sm, paddingHorizontal: 0 },
  words: { minHeight: 44, justifyContent: 'center' },
  time: { fontSize: 17, lineHeight: 22 }, // "20 min" on one line, "1 min 30 sec" on two
});
