/** OWN-WORKOUT-M: what the pages of an own workout are made of besides the parts of a run's (RunFrame): its numbers, each to tap, and its quiet buttons. */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import HapticPressable from '../../../components/HapticPressable';
import { radius } from '../../../theme/tokens';
import { and, byWeight, often, unitOf, unitWord, type Round } from '../../../utils/own/ownWorkout';
import { farText, longText, runKind, unitFor, type UnitSystem } from '../../../utils/run/runLog';
import type { Asked } from '../../../utils/own/ownSteps';
import { inter, serif } from '../active-workout/line/LineRows';
import { fitTitle, lineColors, type LineColors } from '../active-workout/line/lineRules';
import { styles as frame, useRunSizes } from '../run/RunFrame';
import { nth, ownWords as w } from './ownWords';

const light = lineColors.light;
const pressed = ({ pressed: down }: { pressed: boolean }) => (down ? frame.pressed : null);

interface Press { words: string; onPress: () => void; testID: string; colors?: LineColors }
/** The name of the exercise, or of the day: one line where it fits. */
export function Name({ text, colors = light, small = false }: { text: string; colors?: LineColors; small?: boolean }): React.ReactElement {
  const { col, grow } = useRunSizes();
  return <Text allowFontScaling={false} accessibilityRole="header" testID="own-name" style={serif(fitTitle(text, Math.round((small ? 30 : 42) * grow), col), colors.ink, 1.16)}>{text}</Text>;
}
/** Under the dark button: as high as a thumb, no box round it. */
export function Plain({ words, onPress, testID, colors = light }: Press): React.ReactElement {
  const { label } = useRunSizes();
  return <Pressable onPress={onPress} accessibilityRole="button" testID={testID} style={(s) => [styles.plain, pressed(s)]}><Text allowFontScaling={false} style={[inter(label, colors.ink), frame.center]}>{words}</Text></Pressable>;
}
export function Outline({ words, onPress, testID, colors = light }: Press): React.ReactElement {
  const { grow } = useRunSizes();
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={words} testID={testID} style={(s: { pressed: boolean }) => [styles.outline, { borderColor: colors.edge }, pressed(s)]}>
      <Text allowFontScaling={false} numberOfLines={1} style={[inter(Math.round(19 * Math.min(grow, 1.3)), colors.ink), frame.bold]}>{words}</Text>
    </HapticPressable>
  );
}
const Marked = ({ children, thick = 2, colors = light }: { children: React.ReactNode; thick?: number; colors?: LineColors }) => <View style={{ borderBottomWidth: thick, borderBottomColor: colors.mark, alignSelf: 'flex-start' }}>{children}</View>;
/** Words to tap, with the green line that says so. `large`: in the letters of a name. */
export function Link({ words, spoken, onPress, testID, colors = light, large }: Press & { spoken?: string; large?: number }): React.ReactElement {
  const { label } = useRunSizes();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={spoken ?? words} testID={testID} style={(s) => [styles.link, pressed(s)]}>
      <Marked colors={colors} thick={large ? 3 : 2}><Text allowFontScaling={false} style={large ? serif(large, colors.ink, 1.16) : inter(label, colors.ink)}>{words}</Text></Marked>
    </Pressable>
  );
}

/** "35 lb, 12 and 12 times" with every number to tap; one without a number asks for it. Of a run each answer. */
export function Said({ rounds, at, system, onNumber, colors = light }: {
  rounds: readonly Round[]; at: readonly number[]; system: UnitSystem; onNumber: (what: Asked, i: number) => void; colors?: LineColors;
}): React.ReactElement {
  const { grow, small } = useRunSizes();
  const size = Math.round(28 * grow);
  const letters = { ...serif(size, colors.ink, 1.16), fontFamily: 'CormorantGaramond_600SemiBold' };
  const word = (text: string, key: string) => (text ? <Text key={key} allowFontScaling={false} style={letters}>{text.replace(/ /g, '\u00a0')}</Text> : null);
  /** One figure is narrower than a finger: it is heard beside it too, and between commas it has room of its own. */
  const tap = (key: string, text: string, spoken: string, onPress: () => void, comma = false) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityLabel={spoken} testID={`own-${key}`} hitSlop={{ left: 14, right: comma ? 0 : 16 }} style={(s) => [styles.number, comma && styles.roomy, pressed(s)]}>
      <View style={styles.line}>
        <Marked colors={colors}>{text ? <Text allowFontScaling={false} style={letters}>{text}</Text> : <View style={{ width: 30, height: Math.round(size * 0.9) }} />}</Marked>
        {comma ? <Text allowFontScaling={false} style={[letters, styles.top]}>,</Text> : null}
      </View>
    </Pressable>
  );
  const note = at.map((i) => rounds[i].note).filter(Boolean).join(' ');
  const sec = unitOf(rounds[at[0]].x) === 'sec';
  const unit = sec ? 'sec' : 'n';
  const lines = rounds[at[0]].run ? at.map((i) => {
    const { x, run } = rounds[i];
    const kind = runKind(x);
    if (!run || !kind) return [];
    const far = run.meters && tap(`far-${i}`, farText(run.meters, unitFor(kind, system)), 'How far. Change', () => onNumber('fixFar', i));
    const long = run.seconds && tap(`long-${i}`, longText(run.seconds), 'How long. Change', () => onNumber('fixLong', i));
    const add = (words: string, what: 'fixLong' | 'fixFar') => <Link key={words} words={words} onPress={() => onNumber(what, i)} testID={`own-add-${what === 'fixLong' ? 'long' : 'far'}-${i}`} colors={colors} />;
    return [far || null, far ? word(', ', 'and') : null, long || add(w.addHeld, 'fixLong'), !far && kind.way ? <React.Fragment key="far">{word(', ', 'then')}{add(w.addFar, 'fixFar')}</React.Fragment> : null];
  }) : byWeight(rounds, at).map(({ lb, at: own }, g) => {
    const out = [word(g ? 'then ' : '', 'then')];
    if (lb !== null) out.push(tap(`lb-${own[0]}`, String(lb), `${lb} pounds. Change`, () => onNumber('fixLb', own[0])), word(' lb, ', 'lb'));
    const open = own.filter((i) => rounds[i].n === null);
    if (open.length === own.length) {
      const add = sec ? w.addHeld : w.addMany;
      return [...out, word(own.length > 1 ? `${often(own.length)}, ` : '', 'often'), <Link key="add" words={add} onPress={() => onNumber('fixN', open[0])} testID={`own-add-${open[0]}`} colors={colors} />];
    }
    own.forEach((i, p) => {
      const { n } = rounds[i];
      if (p && p === own.length - 1) out.push(word(' and ', 'and'));
      out.push(tap(`n-${i}`, n === null ? '' : String(n), `The ${nth(at.indexOf(i))} time, ${n ?? 'empty'}. Change`, () => onNumber('fixN', i), p < own.length - 2));
    });
    return [...out, word(` ${unitWord(unit, own.length > 1 ? 2 : rounds[own[0]].n)}`, 'unit')];
  });
  return (
    <View testID="own-said" accessibilityLabel={and(at.map((i) => String(rounds[i].n ?? '')))}>
      {lines.map((line, g) => <View key={g} style={styles.line}>{line}</View>)}
      {note ? <Text allowFontScaling={false} style={inter(small, colors.soft)}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  plain: { minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  outline: { height: 60, borderRadius: radius.chip, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, marginTop: 12 },
  link: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  number: { minHeight: 48, justifyContent: 'center' },
  roomy: { minWidth: 38, paddingRight: 8 },
  top: { alignSelf: 'flex-start' },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
});
