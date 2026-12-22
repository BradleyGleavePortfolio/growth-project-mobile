/**
 * CHECKIN-BOTH-M: what the client sent in one check-in, as the coach reads it on the Timeline row and on Roman's reply
 * sheet: the note, then the numbers under it. A long note stops at four lines, so the numbers stay in sight on a narrow
 * phone and at large text; a tap opens all of it. A screen reader hears all of it either way, once.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeProvider';
import type { CheckInDraftFields } from './types';
import { checkInSubtitle } from './useClientDetailData';

const NOTE_LINES = 4;
/** About four lines at 100 percent text, fewer letters as the text grows. Counted, not measured: iPhone reports only the lines it drew. */
const NOTE_LETTERS = 200;

export function CheckInSent({ sent, style }: { sent: CheckInDraftFields; style: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const { note } = sent;
  const scores = { mood: sent.mood, energy: sent.energy, sleep_hours: sent.sleepHours };
  const all = checkInSubtitle({ notes: note, ...scores });
  if (!note) return <Text style={style}>{all}</Text>;

  const long = note.length * fontScale > NOTE_LETTERS || note.split('\n').length > NOTE_LINES;
  const words = (
    <View style={s.words}>
      <Text style={style} numberOfLines={long && !open ? NOTE_LINES : undefined}>{note}</Text>
      {all === note ? null : <Text style={style}>{checkInSubtitle(scores)}</Text>}
    </View>
  );
  if (!long) return <View accessible accessibilityLabel={all}>{words}</View>;
  return (
    <TouchableOpacity
      style={s.row} onPress={() => setOpen(!open)}
      accessibilityRole="button" accessibilityLabel={all} accessibilityState={{ expanded: open }}
    >
      {words}
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  words: { flex: 1, minWidth: 0 },
});
