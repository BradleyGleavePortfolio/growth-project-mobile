/**
 * CHECKIN-BOTH-M: what the client sent in one check-in, as the coach reads it on the Timeline row and on Roman's reply
 * sheet: the note, then the numbers under it. A long note stops at four lines, so the numbers stay in sight on a narrow
 * phone and at large text; a tap anywhere opens all of it. A screen reader hears all of it either way, once.
 * CHECKIN-FINISH-M: once open only its arrow closes it, which stays where it is: a second quick tap lands on the arrow or on
 * words, never on the "Mark reviewed" that a closing note pulls up under the finger.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout } from '../../../theme/tokens';
import type { CheckInDraftFields } from './types';
import { checkInSubtitle } from './useClientDetailData';

const NOTE_LINES = 4;
/** About four lines at 100 percent text, fewer letters as the text grows. Counted, not measured: iPhone reports only the lines it drew. */
const NOTE_LETTERS = 200;
/** The numbers can turn onto a new line between two values and never inside one ("Energy" over "3/5"). */
const whole = (numbers: string) => numbers.replace(/ (?=[\d\u00B7]|h\b)/g, '\u00A0');

export function CheckInSent({ sent, style }: { sent: CheckInDraftFields; style: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const { note } = sent;
  const scores = { mood: sent.mood, energy: sent.energy, sleep_hours: sent.sleepHours };
  const all = checkInSubtitle({ notes: note, ...scores });
  if (!note) return <Text style={style}>{whole(all)}</Text>;

  const long = note.length * fontScale > NOTE_LETTERS || note.split('\n').length > NOTE_LINES;
  const words = (
    <>
      <Text style={style} numberOfLines={long && !open ? NOTE_LINES : undefined}>{note}</Text>
      {all === note ? null : <Text style={style}>{whole(checkInSubtitle(scores))}</Text>}
    </>
  );
  if (!long) return <View accessible accessibilityLabel={all}>{words}</View>;
  return (
    <View>
      {/* The same part open and closed, so a screen reader stays on it; open it is text and takes no tap. */}
      <TouchableOpacity
        style={s.words} activeOpacity={open ? 1 : undefined} onPress={open ? undefined : () => setOpen(true)}
        accessibilityRole={open ? undefined : 'button'} accessibilityLabel={all} accessibilityState={open ? undefined : { expanded: false }}
      >
        {words}
      </TouchableOpacity>
      <TouchableOpacity
        style={[s.arrow, open && { top: 40 }]} onPress={() => setOpen(!open)}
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
  words: { paddingRight: ARROW + REACH },
  arrow: { position: 'absolute', top: -REACH, right: -REACH, width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
});
