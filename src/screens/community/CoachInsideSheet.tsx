/**
 * COACH-SPACE-LAYERS-M: New space's Inside picker, in the look of C6CHAT-S-V2 l3's Move sheet (the row's ruling): one
 * white sheet with 24 pt top corners and a grab (SpaceMessageSheet's), the "Put it inside" eyebrow, then radio rows with a
 * folder, Top level first and each section a space can sit in (coachSpaceTree.insideChoices): a top-level section level
 * with Top level, a second-level one stepped in 18 pt (l3 draws them so; FIX-CSLM-1, LS C1). A
 * pick closes the sheet; so do the scrim, Android's Back and the screen reader's escape. It reads the area's bottom inset
 * only (screenAreaCensus.test.ts lists Modals that read a top).
 */
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticPressable from '../../components/HapticPressable';
import { HapticService } from '../../ui/haptics/haptics.service';
import { colors, forestPop as fp, neutral, radius, spacing, typography, withAlpha } from '../../theme/tokens';
import { INDENT, type TreeRow } from './coachSpaceTree';

export const TOP_LEVEL = 'Top level';

export default function CoachInsideSheet({ choices, value, onPick, onClose }: {
  choices: TreeRow[];
  /** The picked section's id, or null for the top level. */
  value: string | null;
  onPick: (id: string | null) => void;
  onClose: () => void;
}): React.ReactElement {
  const insets = useSafeAreaInsets();
  const option = (id: string | null, name: string, level: number) => {
    const on = id === value;
    return (
      <HapticPressable key={id ?? 'top'} intent="light" accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={name}
        onPress={() => { void HapticService.selection(); onPick(id); }} style={[s.row, { paddingLeft: INDENT * (level - 1) }]}
        testID={`new-space-inside-${id ?? 'top'}`}>
        <Ionicons name="folder-outline" size={22} color={fp.forest} />
        <Text style={s.name} numberOfLines={2}>{name}</Text>
        <View style={[s.radio, on && s.radioOn]}>{on ? <View style={s.dot} /> : null}</View>
      </HapticPressable>
    );
  };
  return (
    <Modal transparent visible animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" testID="new-space-inside-scrim" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + spacing.md }]} accessibilityViewIsModal onAccessibilityEscape={onClose} testID="new-space-inside-sheet">
          <View style={s.grab} />
          <Text style={s.eyebrow} accessibilityRole="header">Put it inside</Text>
          <ScrollView style={s.list} accessibilityRole="radiogroup">
            {option(null, TOP_LEVEL, 1)}
            {choices.map((r) => option(r.cohort.id, r.cohort.name, r.level))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.4) },
  sheet: { maxHeight: '80%', backgroundColor: neutral[0], borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 8 },
  grab: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 14, backgroundColor: fp.sageLine },
  eyebrow: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, color: fp.forest, marginBottom: 4 },
  list: { flexGrow: 0 },
  // l3's rows: a 22 pt forest folder, 17 pt words, the radio at the end, 52 pt tall (44 is the floor).
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 17, lineHeight: 22, color: fp.ink },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: fp.brand400, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: fp.forest },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: fp.forest },
});
