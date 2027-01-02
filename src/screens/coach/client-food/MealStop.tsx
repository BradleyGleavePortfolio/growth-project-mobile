/** One meal of the day: its time at the left, a dot on the line of the day, and what was eaten. A tap opens its foods. */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CoachMealPhoto } from '../../../api/coachFoodReviewApi';
import { SpacePhoto } from '../../../components/community/space-chat/SpaceChatRow';
import { PHOTO_WORD } from '../../../components/community/space-chat/SpaceReplyQuote';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, typography } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { eatenWords } from '../../../utils/coach/eatenWords';
import { kcalWords, type EatenMeal } from './clientFood';

const CAP = 1.3;
const TIME = 68; // the widest time at 13 points, "12:59 AM", and its space

/**
 * COACH-MEAL-PHOTO-M (203-D8): the client's meal photo, drawn exactly as a space photo (SpacePhoto). A picture that fails (its
 * signed link ran out) shows the empty frame and has the page ask for a fresh link; that link mounts this anew (key = url).
 */
function MealPhoto({ id, photo, onError }: { id: string; photo: CoachMealPhoto; onError: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={s.photo} testID={`coach-meal-photo-${id}`}>
      <SpacePhoto image={failed ? { ...photo, url: null } : photo} testID={`coach-meal-photo-box-${id}`}
        imageTestID={`coach-meal-photo-image-${id}`} onError={failed ? undefined : () => { setFailed(true); onError(); }} />
    </View>
  );
}

export function MealStop({ meal: { name, time, foods }, timed, last, onOpen, onPhotoError }: {
  meal: EatenMeal;
  /** A meal of this day has a time, so the page keeps the place for it. */
  timed: boolean;
  /** No meal comes after it: the line of the day ends. */
  last: boolean;
  onOpen: () => void; onPhotoError: () => void;
}) {
  const sc = useTheme().semanticColors;
  const grown = Math.min(Math.max(useWindowDimensions().fontScale, 1), CAP);
  const [kcal, eaten] = [kcalWords(foods), eatenWords(foods)];
  const notes = foods.flatMap((f) => (f.notes ? [{ id: f.id, words: `Client note: ${f.notes}` }] : []));
  const said = [`${[name, time, kcal].filter(Boolean).join(', ')}. ${eaten}`, foods.some((f) => f.photo) ? PHOTO_WORD : null, ...notes.map((n) => n.words)].filter(Boolean).join('. ');
  return (
    <Pressable
      onPress={() => { void HapticService.selection(); onOpen(); }} style={s.stop}
      accessibilityRole="button" accessibilityLabel={said}
    >
      {timed ? <Text maxFontSizeMultiplier={CAP} style={[s.time, { width: TIME * grown, color: sc.textMuted }]}>{time}</Text> : null}
      <View style={s.rail}>
        <View style={[s.dot, { marginTop: 10 * grown, backgroundColor: sc.accent }]} />
        {last ? null : <View style={[s.way, { backgroundColor: sc.border }]} />}
      </View>
      <View style={s.meal}>
        <View style={s.head}>
          <Text maxFontSizeMultiplier={CAP} style={[s.name, { color: sc.textPrimary }]}>{name}</Text>
          <Text maxFontSizeMultiplier={CAP} style={[s.kcal, { color: sc.textPrimary }]}>{kcal}</Text>
          <Ionicons name="chevron-forward" size={14} color={sc.textMuted} />
        </View>
        <Text maxFontSizeMultiplier={CAP} style={[s.eaten, { color: sc.textPrimary }]}>{eaten}</Text>
        {foods.map((food) => (food.photo ? <MealPhoto key={`${food.id}:${food.photo.url ?? 'none'}`} id={food.id} photo={food.photo} onError={onPhotoError} /> : null))}
        {notes.map((note) => <Text key={note.id} maxFontSizeMultiplier={CAP} style={[s.note, { color: sc.textMuted }]}>{note.words}</Text>)}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  stop: { flexDirection: 'row', minHeight: layout.touchMin },
  time: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', fontWeight: '500', fontSize: 13, lineHeight: 28, fontVariant: ['tabular-nums'] },
  rail: { width: 22, alignItems: 'flex-start', paddingLeft: 5 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  way: { flex: 1, width: 1, marginLeft: 4, marginTop: 4, marginBottom: -6 },
  meal: { flex: 1, minWidth: 0, paddingBottom: 20 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: -4 },
  name: { flex: 1, fontFamily: 'CormorantGaramond_500Medium', fontSize: 22, lineHeight: 28 },
  kcal: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', fontWeight: '500', fontVariant: ['tabular-nums'] },
  eaten: { ...typography.body, fontSize: 15, lineHeight: 22, letterSpacing: 0, opacity: 0.82 },
  photo: { marginTop: 8 },
  note: { ...typography.bodySmall, fontSize: 13, lineHeight: 19, marginTop: 4 },
});
