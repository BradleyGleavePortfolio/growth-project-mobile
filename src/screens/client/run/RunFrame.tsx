/**
 * RUN-LOG-M: what the pages of a run are made of (the drawing "Question by question"): a top row, one short question, the
 * answers at the foot where the thumb is. Colors and measures are those of the "Line by line" pages. The pages of an own
 * workout stand in it too (OWN-WORKOUT-M).
 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type LayoutChangeEvent, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import { radius } from '../../../theme/tokens';
import { KeyboardAvoidingView } from '../../../ui/layout/KeyboardAvoidingView';
import { useScreenInsets } from '../../../ui/layout/Screen';
import { useScreenAreaKeyboardOffset } from '../../../ui/layout/ScreenArea';
import { MastheadBand } from '../workouts/workoutStyleC';
import { Bar, BigButton, TopIcon, type LineButton } from '../active-workout/line/LinePage';
import { inter, serif } from '../active-workout/line/LineRows';
import { GUTTER, TOP_ROW, ems, fitTitle, foot, leftEdge, lineColors, linesOf } from '../active-workout/line/lineRules';
import type { Said } from './runWords';

export const c = lineColors.light;
/** Letters grow with the phone's text to half as much again; the largest ones are given by the room. */
export function useRunSizes() {
  const { width, height, fontScale } = useWindowDimensions();
  const grow = Math.min(fontScale || 1, 1.5);
  return { col: width - 2 * GUTTER, width, height, low: height < 700, scale: fontScale || 1, grow, label: Math.round(17 * grow), small: Math.round(16 * grow) };
}

export interface FrameProps {
  /** Left: one question back; with words beside it where it is no question back. */
  onBack?: () => void; backWord?: string;
  /** Left: the kind of a run that goes on; a tap changes it. */
  kind?: { word: string; onPress: () => void };
  /** Right: a cross, a workout's dots, or a word in their place. */
  onCross?: () => void; onMore?: () => void; word?: { label: string; onPress: () => void };
  bar?: readonly number[]; button?: LineButton; under?: React.ReactNode; children: React.ReactNode; onRoom?: (height: number) => void; testID: string;
  /** OWN-WORKOUT-M: the dark page of a rest; what stays while the rest scrolls; what stands under the button. */
  dark?: boolean; head?: React.ReactNode; after?: React.ReactNode;
  /** Draws the button, with words over and under it. */
  wrapButton?: (draw: (look?: LineButton['look']) => React.ReactElement) => React.ReactElement;
}
export function RunFrame({ onBack, backWord, kind, onCross, onMore, word, bar, button, under, children, onRoom, testID, dark = false, head, after, wrapButton }: FrameProps): React.ReactElement {
  const look = lineColors[dark ? 'dark' : 'light'];
  const insets = useScreenInsets();
  const { col, scale, label } = useRunSizes();
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const drawButton = (shown = button?.look) => <BigButton {...button!} look={shown} colors={look} col={col} scale={scale} />;
  return (
    <View style={[styles.fill, { backgroundColor: look.page }]} testID={testID}>
      {dark ? <MastheadBand color={look.page} /> : null}
      <KeyboardAvoidingView style={[styles.fill, { paddingTop: insets.top }]} keyboardVerticalOffset={keyboardOffset}>
        {onBack || kind || onCross || onMore || word ? (
          <View style={styles.top}>
            {onBack && backWord ? (
              <Pressable onPress={onBack} accessibilityRole="button" testID="run-go-on" style={({ pressed }) => [styles.backWord, pressed && styles.pressed]}>
                <Ionicons name="chevron-back" size={22} color={c.ink} style={styles.chevron} />
                <Text allowFontScaling={false} style={[inter(label), styles.bold]}>{backWord}</Text>
              </Pressable>
            ) : onBack ? <TopIcon name="back" onPress={onBack} color={look.soft} /> : null}
            {kind ? (
              <Pressable onPress={kind.onPress} accessibilityRole="button" accessibilityLabel={`Change ${kind.word}`} testID="run-change-kind" style={({ pressed }) => [styles.said, pressed && styles.pressed]}>
                <Lined><Text allowFontScaling={false} numberOfLines={1} style={inter(label, c.soft)}>{kind.word}</Text></Lined>
              </Pressable>
            ) : null}
            {bar ? <Bar parts={bar} colors={look} room={col - 2 * TOP_ROW} /> : <View style={styles.fill} />}
            {word ? (
              <Pressable onPress={word.onPress} accessibilityRole="button" testID="run-finish" hitSlop={{ left: 8, right: 8 }} style={({ pressed }) => [styles.word, pressed && styles.pressed]}>
                <Text allowFontScaling={false} style={[inter(label), styles.bold]}>{word.label}</Text>
              </Pressable>
            ) : onCross || onMore ? <TopIcon name={onMore ? 'dots' : 'cross'} onPress={onMore ?? onCross} color={look.soft} right /> : null}
          </View>
        ) : null}
        {head ? <View style={styles.foot}>{head}</View> : null}
        <ScrollView
          style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
          onLayout={(e) => onRoom?.(e.nativeEvent.layout.height)}
        >
          {children}
        </ScrollView>
        <View style={[styles.foot, { paddingBottom: foot(insets.bottom) }]}>
          {under}
          {button ? (wrapButton ? wrapButton(drawButton) : drawButton()) : null}
          {after}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** The answers so far: what is underlined can be changed. */
export function Sentence({ said, onPress, fixed }: { said: readonly Said[]; onPress: (step: Said['step']) => void; fixed?: Said['step'] | 'all' }): React.ReactElement {
  const { grow } = useRunSizes();
  const size = Math.round(27 * grow);
  return (
    <View style={styles.sentence} testID="run-sentence">
      {said.map(({ step, text }, i) => (
        <View key={step} style={styles.part}>
          {step === fixed || fixed === 'all' ? <Text allowFontScaling={false} style={serif(size, c.ink, 1.2)}>{text}</Text> : (
            <Pressable onPress={() => onPress(step)} accessibilityRole="button" accessibilityLabel={`Change ${text}`} testID={`run-said-${step}`} style={({ pressed }) => [styles.said, pressed && styles.pressed]}>
              <Lined><Text allowFontScaling={false} style={serif(size, c.ink, 1.2)}>{text}</Text></Lined>
            </Pressable>
          )}
          {i < said.length - 1 ? <Text allowFontScaling={false} style={serif(size, c.soft, 1.2)}>{', '}</Text> : null}
        </View>
      ))}
    </View>
  );
}
export const Lined = ({ children, thick = 2 }: { children: React.ReactNode; thick?: number }): React.ReactElement => (
  <View style={[styles.lined, { borderBottomWidth: thick }]}>{children}</View>
);

/** `short`: its size where the phone is low (under 700 points). */
export function Question({ text, style, short = 46 }: { text: string; style?: TextStyle; short?: number }): React.ReactElement {
  const { col, grow, low } = useRunSizes();
  const large = Math.round((low ? short : 46) * grow);
  const one = [large, Math.round(large * 0.87)].find((size) => linesOf(text, 'upright', size, col) < 2);
  const size = fitTitle(text, one ?? Math.round(large * 0.87), col);
  return <Text allowFontScaling={false} accessibilityRole="header" testID="run-question" style={[serif(size), styles.question, style]}>{text}</Text>;
}

/** An answer of one or two words, as high as a thumb. */
export function Answer({ words, on = false, dark = false, onPress, testID }: { words: string; on?: boolean; dark?: boolean; onPress: () => void; testID: string }): React.ReactElement {
  const { col, grow, low } = useRunSizes();
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={words} accessibilityState={{ selected: on }} testID={testID}
      style={({ pressed }: { pressed: boolean }) => [styles.answer, low && styles.lowAnswer, on && styles.on, dark && styles.dark, pressed && styles.pressed]}>
      <Text allowFontScaling={false} style={[serif(fitTitle(words.replace(/ /g, '\u00a0'), Math.round(31 * grow), col - 32), dark ? c.onButton : c.ink), styles.center]}>{words}</Text>
    </HapticPressable>
  );
}
/** The two buttons under a clock. While it stands still, the dark one goes on. */
export function PauseStop({ halted, words, onPause, onStop }: { halted: boolean; words: { pause: string; on: string; stop: string }; onPause: () => void; onStop: () => void }): React.ReactElement {
  const { grow, low } = useRunSizes();
  return (
    <>
      <Answer words={halted ? words.on : words.pause} dark={halted} onPress={onPause} testID="run-pause" />
      <HapticPressable intent="medium" onPress={onStop} accessibilityRole="button" accessibilityLabel={words.stop} testID="run-stop"
        style={({ pressed }: { pressed: boolean }) => [styles.stop, low && styles.lowStop, halted && styles.pale, pressed && styles.pressed]}>
        <Text allowFontScaling={false} style={[inter(Math.round(22 * grow), halted ? c.ink : c.onButton), styles.bold]}>{words.stop}</Text>
      </HapticPressable>
    </>
  );
}
export function Chip({ words, onPress, testID, wide = false, on = false }: { words: string; onPress: () => void; testID: string; wide?: boolean; on?: boolean }): React.ReactElement {
  const { label } = useRunSizes();
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={words} accessibilityState={{ selected: on }} testID={testID}
      style={({ pressed }: { pressed: boolean }) => [styles.chip, wide && styles.wide, on && styles.on, pressed && styles.pressed]}>
      <Text allowFontScaling={false} numberOfLines={1} style={inter(label)}>{words}</Text>
    </HapticPressable>
  );
}
export function Quiet({ words, onPress, testID }: { words: string; onPress: () => void; testID: string }): React.ReactElement {
  const { label } = useRunSizes();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" testID={testID} style={({ pressed }) => [styles.quiet, pressed && styles.pressed]}>
      <Text allowFontScaling={false} style={inter(label, c.soft)}>{words}</Text>
    </Pressable>
  );
}
export function MoreRow({ words, onPress, testID }: { words: string; onPress: () => void; testID: string }): React.ReactElement {
  const { label } = useRunSizes();
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={words} testID={testID} style={({ pressed }: { pressed: boolean }) => [styles.more, pressed && styles.pressed]}>
      <Text allowFontScaling={false} style={[styles.fill, inter(label)]}>{words}</Text>
      <Ionicons name="chevron-forward" size={18} color={c.soft} />
    </HapticPressable>
  );
}

/** Under the foot of the figures the phone keeps this much of their size free, and over them this much. */
const AIR = { top: 0.29, bottom: 0.287, line: 1.211 };
/**
 * One large number over its green line, its unit beside it, in the phone's own number keys. It is as large as drawn (150)
 * where the page has the room, and smaller where the keyboard or large letters leave less.
 */
export function BigNumber({ value, onChange, onSubmit, unit, whole, label, room }: {
  value: string; onChange: (text: string) => void; onSubmit: () => void; unit: string; whole: boolean; label: string; room?: number;
}): React.ReactElement {
  const { col, grow } = useRunSizes();
  const field = useRef<TextInput>(null);
  // Told to come into use, never autoFocus: an iPhone selects the old number only then (LitNumbers).
  useLayoutEffect(() => { field.current?.focus(); }, [whole]);
  const unitSize = Math.round(Math.min(41 * grow, (col * 0.45) / ems(unit, 'upright')));
  const wide = Math.max(ems(value || '00', 'figures', -0.02), 0.6);
  const size = Math.floor(Math.max(56, Math.min(150, (col - 26 - unitSize * ems(unit, 'upright')) / wide, room === undefined ? 150 : (room - 24) / 0.82)));
  const high = Math.ceil(AIR.line * size);
  const letters: TextStyle = {
    fontFamily: 'CormorantGaramond_500Medium', fontSize: size, lineHeight: high, letterSpacing: -0.02 * size, color: c.ink, fontVariant: ['lining-nums', 'tabular-nums'],
  };
  const lined = size * 0.11; // from the foot of the figures to the green line
  return (
    <View style={[styles.number, { marginTop: 14 - AIR.top * size, marginBottom: 14 }]}>
      <View style={{ minWidth: value ? undefined : Math.min(190, col * 0.5), height: high - AIR.bottom * size + lined, paddingLeft: 2 }}>
        <Text allowFontScaling={false} numberOfLines={1} style={[letters, styles.unseen]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{value || ' '}</Text>
        <TextInput
          ref={field} value={value} onChangeText={onChange} onSubmitEditing={onSubmit} submitBehavior="submit" keyboardType={whole ? 'number-pad' : 'decimal-pad'} returnKeyType="next"
          selectTextOnFocus selectionColor={Platform.OS === 'android' ? c.mark : c.fill} cursorColor={c.fill} underlineColorAndroid="transparent" maxLength={7}
          allowFontScaling={false} accessibilityLabel={label} testID="run-number"
          style={[letters, styles.field, { left: value ? leftEdge(value[0], size) + 2 : 0, height: high }]}
        />
        <View style={styles.mark} />
      </View>
      <Text allowFontScaling={false} numberOfLines={1} style={[serif(unitSize, c.ink, AIR.line), { marginBottom: lined - AIR.bottom * unitSize }]}>{unit}</Text>
    </View>
  );
}

/** Heights of what stands over and under the number, and what is left for it. */
export function useRoom(): { room?: number; page: (height: number) => void; part: (name: string) => { onLayout: (e: LayoutChangeEvent) => void } } {
  const [high, setHigh] = useState<Record<string, number>>({});
  const set = (name: string, height: number) => setHigh((was) => (was[name] === height ? was : { ...was, [name]: height }));
  const { page, ...parts } = high;
  return {
    room: page ? page - Object.values(parts).reduce((sum, one) => sum + one, 0) : undefined,
    page: (height) => set('page', height),
    part: (name) => ({ onLayout: (e) => set(name, e.nativeEvent.layout.height) }),
  };
}

export const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  bold: { fontFamily: 'Inter_600SemiBold' },
  center: { textAlign: 'center' },
  top: { height: TOP_ROW, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: GUTTER },
  word: { minWidth: TOP_ROW, height: TOP_ROW, alignItems: 'flex-end', justifyContent: 'center' },
  backWord: { minHeight: TOP_ROW, flexDirection: 'row', alignItems: 'center', gap: 4 },
  chevron: { marginLeft: -6 },
  content: { flexGrow: 1, paddingHorizontal: GUTTER, paddingBottom: 12 },
  foot: { paddingHorizontal: GUTTER },
  sentence: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
  part: { flexDirection: 'row', alignItems: 'center', minHeight: TOP_ROW, maxWidth: '100%' },
  said: { minHeight: TOP_ROW, justifyContent: 'center', flexShrink: 1 },
  lined: { borderBottomColor: c.mark, alignSelf: 'flex-start' },
  question: { marginTop: 6 },
  answer: { minHeight: 78, borderRadius: radius.chip, borderWidth: 1, borderColor: c.edge, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  lowAnswer: { minHeight: 62, marginTop: 8 },
  dark: { backgroundColor: c.button, borderColor: c.button },
  stop: { minHeight: 92, borderRadius: 46, backgroundColor: c.button, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  lowStop: { minHeight: 74, marginTop: 8 },
  pale: { backgroundColor: 'transparent', borderWidth: 1, borderColor: c.edge },
  on: { backgroundColor: c.panel, borderColor: c.fill, borderWidth: 2 },
  chip: { alignSelf: 'flex-start', minHeight: 48, borderRadius: radius.chip, borderWidth: 1, borderColor: c.edge, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  wide: { alignSelf: 'stretch', flexGrow: 1, minHeight: 56, paddingHorizontal: 6 },
  quiet: { minHeight: 52, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  more: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12 },
  number: { flexDirection: 'row', alignItems: 'flex-end', gap: 14 },
  unseen: { opacity: 0 },
  field: { position: 'absolute', top: 0, right: -GUTTER / 2, padding: 0, margin: 0 },
  mark: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: c.mark },
});
