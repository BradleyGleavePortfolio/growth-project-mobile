/** RUN-LOG-M: "Saved" in plain words. What is underlined can be changed, what is missing can be added, each by its own question. */
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { capital, dayText, farText, feltWord, hourText, longText, paceText, unitFor, type SavedRun, type UnitSystem } from '../../../utils/run/runLog';
import type { Step } from '../../../utils/run/runAnswers';
import { inter, serif } from '../active-workout/line/LineRows';
import { lineColors } from '../active-workout/line/lineRules';
import { Lined, Question, RunFrame, styles as frame, useRunSizes } from './RunFrame';
import { runWords as w } from './runWords';

const c = lineColors.light;
/** 'sending': it is on this phone; the server has not answered yet. */
export type Sent = 'sending' | 'sent' | 'kept' | 'dead_letter';

export function RunSaved({ run, sent, coach, comment, system, onChange, onDone }: {
  run: SavedRun; sent: Sent;
  /** Null: no coach, and no line names one. */ coach: string | null;
  comment?: { coach: string; body: string } | null;
  system: UnitSystem; onChange: (step: Step) => void;
  /** With the client's own words, if they were changed. */ onDone: (words?: string) => void;
}): React.ReactElement {
  const { grow, label, small, low } = useRunSizes();
  const [words, setWords] = useState(run.words);
  const done = () => onDone(words.trim() === run.words ? undefined : words.trim());
  const back = useRef(done);
  useEffect(() => { back.current = done; });
  useEffect(() => {
    const heard = BackHandler.addEventListener('hardwareBackPress', () => { back.current(); return true; });
    return () => heard.remove();
  }, []);
  const unit = unitFor(run.kind, system);
  const pace = run.missing ? '' : paceText(run.kind, run.seconds, run.meters, unit);
  const correct = run.missing && run.meters ? w.missing(unit, longText(run.missing), farText(run.meters, unit)) : run.meters || run.seconds ? w.correct : '';
  const began = run.beganAt ?? (run.began === null ? null : hourText(run.began));
  const lit: TextStyle = { ...serif(Math.round(low ? 50 * Math.min(grow, 1.15) : 62 * Math.min(grow, 1.25)), c.ink, 1.13), fontFamily: 'CormorantGaramond_600SemiBold' };
  const line = serif(Math.round((low ? 25 : 29) * grow), c.ink, 1.2);
  const part = (step: Step, text: string, style: TextStyle, thick = 2) => (
    <Pressable key={step} onPress={() => onChange(step)} accessibilityRole="button" accessibilityLabel={`Change ${text}`} testID={`run-saved-${step}`} style={({ pressed }) => [styles.part, pressed && frame.pressed]}>
      <Lined thick={thick}><Text allowFontScaling={false} style={style}>{text}</Text></Lined>
    </Pressable>
  );
  const add = (step: Step, text: string) => (
    <Pressable key={step} onPress={() => onChange(step)} accessibilityRole="button" testID={`run-add-${step}`} style={({ pressed }) => [styles.own, pressed && frame.pressed]}>
      <Text allowFontScaling={false} style={inter(label, c.soft)}>{text}</Text>
    </Pressable>
  );
  const line2 = sent === 'sent' ? (coach ? w.sees(coach, run.kind.noun) : '') : sent === 'kept' ? w.kept(coach) : sent === 'dead_letter' ? w.refused : '';
  return (
    <RunFrame
      testID="run-saved" button={{ label: w.ok, onPress: done }}
      under={<Text allowFontScaling={false} style={[inter(small, c.soft), styles.sees]} accessibilityLiveRegion="polite" testID="run-sent">{line2 || ' '}</Text>}
    >
      <View style={styles.saved} accessible accessibilityRole="text" accessibilityLabel={w.saved}>
        <Ionicons name="checkmark" size={22} color={c.fill} />
        <Text allowFontScaling={false} style={inter(label)}>{w.saved}</Text>
      </View>
      <Question text={run.kind.word} short={38} />
      {run.meters ? part('far', farText(run.meters, unit), lit, 3) : null}
      {run.seconds ? part('long', longText(run.seconds), lit, 3) : null}
      {pace ? <Text allowFontScaling={false} style={[inter(small + 1, c.soft), styles.pace]}>{pace}</Text> : null}
      {correct ? <Text allowFontScaling={false} style={[inter(small + 1, c.soft), pace ? undefined : styles.pace]} testID="run-correct">{correct}</Text> : null}
      {part('hour', [capital(dayText(run.day)), began].filter(Boolean).join(', '), line)}
      {run.felt && feltWord(run.felt) ? part('felt', feltWord(run.felt) as string, line) : null}
      {comment ? <Text allowFontScaling={false} style={[inter(label), styles.comment]} testID="run-comment">{`${comment.coach}: ${comment.body}`}</Text> : null}
      <View style={styles.adds}>
        {!run.meters && run.kind.way !== null ? add('far', w.addFar) : null}
        {run.seconds ? null : add('long', w.addLong)}
        <TextInput
          value={words} onChangeText={setWords} placeholder={w.ownWords} placeholderTextColor={c.soft} multiline maxLength={1000} allowFontScaling={false}
          accessibilityLabel={w.ownWords} testID="run-words" selectionColor={c.mark} cursorColor={c.fill} style={[styles.own, styles.words, inter(label)]}
        />
      </View>
    </RunFrame>
  );
}

const styles = StyleSheet.create({
  saved: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  part: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start', marginTop: 2 },
  pace: { marginTop: 10 },
  comment: { marginTop: 12 },
  adds: { marginTop: 14 },
  own: { minHeight: 56, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: c.edge },
  words: { paddingVertical: 16, paddingHorizontal: 0 },
  sees: { marginBottom: 14 },
});
