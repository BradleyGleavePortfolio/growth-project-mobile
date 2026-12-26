/**
 * CHECKIN-BOTH-M: what the client sent in one check-in, as the coach reads it on the Timeline row and on Roman's reply
 * sheet: the note, then the numbers under it. A long note stops at four lines, so the numbers stay in sight on a narrow
 * phone and at large text; a tap anywhere opens all of it. A screen reader hears all of it either way, once.
 * CHECKIN-FINISH-M: once open only its arrow closes it, which stays where it is: a second quick tap lands on the arrow or on
 * words, never on the "Mark reviewed" that a closing note pulls up under the finger.
 * CHECKIN-KEPT-M: a check-in that holds answers to the coach's own questions stands as questions and answers, each question
 * small over its answer: the coach's own first, then in the same way what the client gave of the daily four.
 */
import React, { useState, type ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, typography } from '../../../theme/tokens';
import type { OwnAnswer } from '../../client/habits/checkInPayload';
import { ENERGY_LABELS, MOOD_LABELS } from '../../client/habits/constants';
import type { CheckInDraftFields } from './types';
import { checkInSubtitle } from './useClientDetailData';

const NOTE_LINES = 4;
/** About four lines at 100 percent text, fewer letters as the text grows. Counted, not measured: iPhone reports only the lines it drew. */
const NOTE_LETTERS = 200;
/** The numbers can turn onto a new line between two values and never inside one ("Energy" over "3/5"). */
const whole = (numbers: string) => numbers.replace(/ (?=[\d\u00B7]|h\b)/g, '\u00A0');

export function CheckInSent({ sent, style }: { sent: CheckInDraftFields; style: StyleProp<TextStyle> }) {
  const { note, own } = sent;
  if (own) return <Answers sent={sent} own={own} />;
  const scores = { mood: sent.mood, energy: sent.energy, sleep_hours: sent.sleepHours };
  const all = checkInSubtitle({ notes: note, ...scores });
  if (!note) return <Text style={style}>{whole(all)}</Text>;
  return <Words text={note} all={all} style={style} under={all === note ? null : <Text style={style}>{whole(checkInSubtitle(scores))}</Text>} />;
}

/** An answer as the coach reads it. Only null is no answer: 0, No and 1 of 5 are. */
const said = ({ kind, value }: OwnAnswer) => (value === null ? 'Left empty' : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : kind === 'scale' ? `${value} of 5` : String(value));

function Answers({ sent: { note, mood, energy, sleepHours }, own }: { sent: CheckInDraftFields; own: OwnAnswer[] }) {
  const { semanticColors: sc } = useTheme();
  const pairs: Array<[question: string, answer: string | null, empty?: boolean]> = [
    ...own.map((q): [string, string, boolean] => [q.text, said(q), q.value === null]),
    ['Mood', mood === null ? null : MOOD_LABELS[mood] || String(mood)],
    ['Energy', energy === null ? null : ENERGY_LABELS[energy] || String(energy)],
    ['Sleep', sleepHours === null ? null : `${sleepHours}\u00A0h`],
    ['A line for you', note],
  ];
  return (
    <View style={s.answers}>
      {pairs.map(([question, answer, empty], i) => (answer === null ? null : (
        <Words
          key={i} text={answer} all={`${question}\n${answer}`} style={[s.answer, { color: empty ? sc.textMuted : sc.textPrimary }]}
          over={<Text style={[s.question, { color: sc.textMuted }]}>{question}</Text>}
        />
      )))}
    </View>
  );
}

/** The client's words, with what is read together with them over and under; `all`: what a screen reader hears. */
function Words({ text, all, style, over, under }: { text: string; all: string; style: StyleProp<TextStyle>; over?: ReactNode; under?: ReactNode }) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const long = text.length * fontScale > NOTE_LETTERS || text.split('\n').length > NOTE_LINES;
  const words = (
    <>
      {over}
      <Text style={style} numberOfLines={long && !open ? NOTE_LINES : undefined}>{text}</Text>
      {under}
    </>
  );
  if (!long) return <View accessible accessibilityLabel={all}>{words}</View>;
  return (
    <View>
      {/* The same part open and closed, so a screen reader stays on it; open it is text and takes no tap. */}
      <TouchableOpacity
        style={s.words} activeOpacity={open ? 1 : undefined} onPress={open ? undefined : () => setOpen(true)}
        accessibilityRole={open ? undefined : 'button'} accessibilityLabel={all} accessibilityState={{ expanded: open }}
      >
        {words}
      </TouchableOpacity>
      <TouchableOpacity
        style={s.arrow} onPress={() => setOpen(!open)}
        accessibilityRole="button" accessibilityLabel="Show less" accessibilityState={{ expanded: open }}
        accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      >
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={ARROW} color={colors.textMuted} />
      </TouchableOpacity>
    </View>
  );
}

const ARROW = 18;
/** How far the arrow's button reaches past the arrow on each side. */
const REACH = (layout.touchMin - ARROW) / 2;
const s = StyleSheet.create({
  answers: { gap: 10, marginTop: 4, marginBottom: 4 },
  question: { ...typography.bodySmall, lineHeight: 20 },
  answer: { ...typography.body, lineHeight: 23 },
  words: { paddingRight: ARROW + REACH },
  arrow: { position: 'absolute', top: -REACH, right: -REACH, width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
});
