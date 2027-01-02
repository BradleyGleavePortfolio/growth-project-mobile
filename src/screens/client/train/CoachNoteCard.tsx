/**
 * The coach's note on a day, on the scheme's cream card: on Train and on the workout's own page (CLIENT-SEES-CHANGE-M;
 * moved out of TrainToday.tsx as it stood). `author`: the first name of who wrote it; without one the note stands unsigned.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CormorantGaramond_400Regular_Italic } from '@expo-google-fonts/cormorant-garamond/400Regular_Italic';
import { useFonts } from '@expo-google-fonts/cormorant-garamond/useFonts';
import { readUserCacheSync } from '../../../lib/userCache';
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, schemeCard, typography } from '../../../theme/tokens';

/** Train's first-day card has the same shape. */
export const noteCardStyles = {
  flex: { flex: 1, minWidth: 0 },
  card: { flexDirection: 'row', gap: 14, padding: 20, borderRadius: radius.card, marginBottom: 16 },
  avatar: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  note: { ...typography.h3, lineHeight: 26, marginBottom: 6 },
  italic: { fontFamily: 'CormorantGaramond_400Regular_Italic', fontWeight: '400' },
} as const;
const s = StyleSheet.create(noteCardStyles);

export function CoachNoteCard({ note, author }: { note: string; author: string | null }) {
  const sc = useTheme().semanticColors;
  const ink = { color: sc.textPrimary };
  const [italic] = useFonts({ CormorantGaramond_400Regular_Italic });
  return (
    <View style={[s.card, schemeCard]} testID="train-coach-note" accessible>
      {author ? (
        <MonogramBadge personId={readUserCacheSync()?.coach_id} name={author} tile={s.avatar}>
          <View style={[s.avatar, { backgroundColor: sc.surface.masthead }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Text maxFontSizeMultiplier={1.15} style={[typography.h3, { color: sc.textOnAccent }]}>{author.charAt(0).toUpperCase()}</Text>
          </View>
        </MonogramBadge>
      ) : null}
      <View style={s.flex}>
        <Text style={[s.note, italic && s.italic, ink]}>{note}</Text>
        {author ? <Text style={[typography.bodySmall, ink]} testID="train-coach-note-author">{author}</Text> : null}
      </View>
    </View>
  );
}
