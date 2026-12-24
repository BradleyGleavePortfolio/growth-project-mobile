/**
 * PLAN-DAY-SEND-M: the coach's note for one day of a client, shown above the workout. Over the tabs, mounted for one visit.
 * Done, Back and Android's Back are the same: the words are in the day's draft, nothing is sent. The box keeps them as
 * typed; every letter is laid on the draft the page was opened with, so a visit is one step for "Undo last change".
 */
import React, { useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import HapticPressable from '../../../components/HapticPressable';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography } from '../../../theme/tokens';
import { PrimaryButton, Screen, useWindowInsets } from '../../../ui';
import { NOTE_MAX } from '../../../utils/coach/exerciseNote';
import { useCoachItalic } from '../../client/workouts/workoutStyleC';
import { setNote, type PlanDraft } from './planDraft';
import { dayLine, workoutName } from './planWeek';

export interface PlanNotePageProps {
  draft: PlanDraft;
  first: string | null; // the client's first name
  still: boolean; // the phone wants less motion
  onChange: (next: PlanDraft) => void;
  onClose: () => void;
}

export default function PlanNotePage({ draft, first, still, onChange, onClose }: PlanNotePageProps) {
  const { semanticColors: sc } = useTheme();
  const windowTop = useWindowInsets().top;
  const { height } = useWindowDimensions();
  const italic = useCoachItalic();
  const [opened] = useState(draft);
  const [text, setText] = useState(draft.note ?? '');
  const green = { backgroundColor: sc.surface.masthead };
  const muted = { color: sc.textOnMastheadMuted };
  const title = `Your note to ${first ?? 'your client'}`;
  const bar = ( // it does not scroll, so its words stop growing at 160 percent
    <View style={[s.bar, green, { paddingTop: windowTop + spacing.xs }]}>
      <HapticPressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={s.back} testID="plan-note-back">
        <Ionicons name="chevron-back" size={26} color={sc.textOnAccent} />
      </HapticPressable>
      <View style={s.flex}>
        <Text numberOfLines={2} maxFontSizeMultiplier={1.6} style={[typography.h4, s.name, { color: sc.textOnAccent }]}>{workoutName(opened.day)}</Text>
        <Text maxFontSizeMultiplier={1.6} style={[typography.bodySmall, s.day, muted]}>{dayLine(opened.day.day, '')}</Text>
      </View>
    </View>
  );
  return (
    <Modal visible animationType={still ? 'none' : 'slide'} presentationStyle="fullScreen" statusBarTranslucent
      backdropColor={sc.bgPrimary} onRequestClose={onClose} testID="plan-note">
      <StatusBar style="light" />
      <Screen inModal edges={['bottom']} header={bar} contentStyle={s.content} testID="plan-note-page"
        footer={null && <PrimaryButton label="Done" onPress={onClose} testID="plan-note-done" />}>
        <View style={[s.top, green]}>
          <View style={[s.pulled, green]} />
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[typography.h1, s.title, { color: sc.textOnAccent }]}>{title}</Text>
          <Text maxFontSizeMultiplier={1.6} style={[typography.bodySmall, s.under, muted]}>Shown above the workout</Text>
        </View>
        <TextInput
          accessibilityLabel={title} value={text} maxLength={NOTE_MAX} multiline autoFocus testID="plan-note-box" selectionColor={sc.accent}
          onChangeText={(words) => { setText(words); onChange(setNote(opened, words)); }}
          style={[typography.h3, s.box, italic, { color: sc.textPrimary, backgroundColor: sc.bgSurface, borderColor: sc.accent, maxHeight: Math.max(BOX, height * 0.32) }]}
        />
      </Screen>
    </Modal>
  );
}

const BOX = 168; // the design's; a longer note grows it, then scrolls in it, so that it ends above the keyboard
const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  // As the name and the plan at the top of the day (PlanTop.tsx).
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 20 },
  day: { fontSize: 13, lineHeight: 16 },
  under: { lineHeight: 20, marginTop: 3 },
  content: { paddingHorizontal: 0 },
  // Back stands where it stands on the page of the day.
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingLeft: layout.gutter - 14, paddingRight: layout.gutter, paddingBottom: spacing.xs },
  back: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  top: { paddingHorizontal: layout.gutter, paddingTop: spacing.xs, paddingBottom: 20, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  pulled: { position: 'absolute', top: -600, height: 601, left: 0, right: 0 }, // an iPhone page can be pulled down past its top
  title: { fontFamily: 'CormorantGaramond_500Medium', fontWeight: '500', letterSpacing: -0.2 },
  box: { minHeight: BOX, borderWidth: 1, borderRadius: radius.card, margin: layout.gutter, paddingHorizontal: 18, paddingVertical: 16, fontSize: 24, lineHeight: 32, letterSpacing: 0.2, textAlignVertical: 'top' },
});
