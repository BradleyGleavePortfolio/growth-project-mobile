/**
 * LINE-MENU-M: what the pages behind the dots are made of: a heading, rows 52 high with no icons and no lines between them, and
 * the outlined chip of Rest. All sizes come from lineRules; a row grows with large text and is never lower than it is drawn.
 */
import React, { useEffect, useRef } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View, useWindowDimensions, type TextStyle } from 'react-native';
import HapticPressable from '../../../../components/HapticPressable';
import { radius } from '../../../../theme/tokens';
import { useScreenInsets } from '../../../../ui/layout/Screen';
import type { LineDraw } from './LinePage';
import type { Cursor, LineEngine } from './lineModel';
import { FADE, entrySizes, fitTitle, foot, interLine, lineColors, linesOf, serifLine, sizes } from './lineRules';
import { lineWords } from './lineWords';
import { useJustOpened } from './LitNumbers';

const c = lineColors.light;
export const ROW = 52;
const CHIP = 48;

/** The sizes of these pages, and the room under the last row of one without a button. */
export function useRowSizes() {
  const { width, height, fontScale } = useWindowDimensions();
  const scale = fontScale || 1;
  return { ...sizes(width, height, scale), ...entrySizes(scale), under: foot(useScreenInsets().bottom) + FADE / 2 };
}
export const inter = (size: number, color: string = c.ink): TextStyle => ({ fontFamily: 'Inter_500Medium', fontSize: size, lineHeight: interLine(size), color });
export const serif = (size: number, color: string = c.ink, ratio = 1.15): TextStyle =>
  ({ fontFamily: 'CormorantGaramond_500Medium', fontVariant: ['lining-nums'], letterSpacing: -0.005 * size, fontSize: size, lineHeight: serifLine(size, ratio), color });

/** The name on top of a page: in one line, else as large as SPEC sets one of two lines. A long word is set smaller, never broken. */
export function Heading({ text }: { text: string }): React.ReactElement {
  const { name, nameTwo, col } = useRowSizes();
  const one = linesOf(text, 'upright', name, col) < 2;
  const size = fitTitle(text, one ? name : nameTwo, col * 0.98);
  return <Text allowFontScaling={false} accessibilityRole="header" testID="line-heading" style={[serif(size, c.ink, one ? 1.25 : 1.13), { marginLeft: -0.02 * size }, styles.heading]}>{text}</Text>;
}

/** One thing to tap, with what is said of it at the right, or under it where there is no room. */
export function Row({ words, right, onPress, testID }: { words: string; right?: string; onPress: () => void; testID: string }): React.ReactElement {
  const { label } = useRowSizes();
  return (
    <HapticPressable
      intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={right ? `${words}, ${right}` : words} testID={testID}
      style={({ pressed }: { pressed: boolean }) => [styles.row, pressed && styles.pressed]}
    >
      <Text allowFontScaling={false} style={inter(label)}>{words}</Text>
      {right ? <Text allowFontScaling={false} style={inter(label, c.soft)}>{right}</Text> : null}
    </HapticPressable>
  );
}

/** Rest in seconds, one of them chosen. The coach's own number is one more, and stays while the page is open. */
export function RestChips({ own, chosen, onChoose }: { own: number; chosen: number; onChoose: (seconds: number) => void }): React.ReactElement {
  const { label } = useRowSizes();
  const all = [...new Set([60, 90, 120, own])].sort((a, b) => a - b);
  return (
    <View style={styles.row} accessibilityRole="radiogroup" testID="line-rest-row">
      <Text allowFontScaling={false} style={inter(label)}>{lineWords.rest}</Text>
      <View style={styles.chips}>
        {all.map((seconds) => (
          <HapticPressable
            key={seconds} intent="light" onPress={() => onChoose(seconds)} testID={`line-rest-${seconds}`} hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="radio" accessibilityLabel={lineWords.restSpoken(seconds)} accessibilityState={{ checked: chosen === seconds }}
            style={({ pressed }: { pressed: boolean }) => [styles.rest, chosen === seconds && styles.chosen, pressed && styles.pressed]}
          >
            <Text allowFontScaling={false} style={inter(label - 1)}>{seconds}</Text>
          </HapticPressable>
        ))}
      </View>
    </View>
  );
}

/** On a page with a set that is done: takes the mark back. Null for a set that is still to do. */
export function notDone(engine: LineEngine, at: Cursor): LineDraw | null {
  const { completed, startedWith } = engine.exercises[at.exercise].sets[at.set];
  if (!completed) return null;
  const undo = () => {
    engine.toggle(at.exercise, at.set);
    // A hold that was stopped early is asked for whole again.
    if (startedWith) engine.enter(at.exercise, at.set, 'reps', startedWith);
  };
  return { kind: 'box', height: CHIP, draw: () => <NotDone onPress={undo} /> };
}
function NotDone({ onPress }: { onPress: () => void }) {
  const { label } = useRowSizes();
  const justOpened = useJustOpened();
  return (
    <Pressable onPress={() => { if (!justOpened()) onPress(); }} accessibilityRole="button" accessibilityLabel={lineWords.notDone} testID="line-not-done" style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
      <Text allowFontScaling={false} numberOfLines={1} style={inter(label)}>{lineWords.notDone}</Text>
    </Pressable>
  );
}

/**
 * Android's Back for a page that lies over another one, while it does. The engine is new with each second of the clock: hung on it,
 * this Back would come before that of a page which was opened later.
 */
export function useBack(on: boolean, engine: LineEngine, go: () => void): void {
  const now = useRef({ inFront: engine.inFront, go });
  useEffect(() => { now.current = { inFront: engine.inFront, go }; });
  useEffect(() => {
    if (!on) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!now.current.inFront()) return false;
      now.current.go();
      return true;
    });
    return () => back.remove();
  }, [on]);
}

const styles = StyleSheet.create({
  heading: { marginTop: 14, marginBottom: 8 },
  row: { minHeight: ROW, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', alignItems: 'center', justifyContent: 'space-between', columnGap: 12 },
  pressed: { opacity: 0.6 },
  chips: { flexDirection: 'row', gap: 8 },
  rest: { minHeight: 40, minWidth: ROW, paddingHorizontal: 12, borderRadius: radius.chip, borderWidth: 1, borderColor: c.edge, alignItems: 'center', justifyContent: 'center' },
  chosen: { backgroundColor: c.panel, borderColor: c.fill },
  chip: { alignSelf: 'flex-start', height: CHIP, paddingHorizontal: 19, borderRadius: radius.chip, borderWidth: 1, borderColor: c.edge, justifyContent: 'center' },
});
