/**
 * New space's Inside picker (COACH-NEW-SPACE-M, from mobile#1053), in the look of C6CHAT-S-V2 l3's Move sheet: one sheet on
 * the page colour with 24 pt top corners and a handle, the "Put it inside" line, then round choices with a folder, Top level
 * first and each section a space can sit in (coachSpaceTree.insideChoices): a top-level section level with Top level, a
 * second-level one stepped in 18 pt. A pick closes the sheet; so do the scrim, Android's Back and the screen reader's
 * escape. It reads the area's bottom inset only (screenAreaCensus.test.ts lists Modals that read a top).
 *
 * New space's line signs and its round choice live here too, the drawing's own paths (GOAL 13): the page and its public
 * step read them from this file.
 */
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import HapticPressable from '../../components/HapticPressable';
import { HapticService } from '../../ui/haptics/haptics.service';
import { brand, colors, forestPop as fp, radius, spacing, typography, withAlpha } from '../../theme/tokens';
import { INDENT, type TreeRow } from './coachSpaceTree';

export const TOP_LEVEL = 'Top level';

const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0-${2 * r} 0z`;
/** C6CHAT-S-V2's line signs: a 24 grid, round ends, no fill. */
const SIGNS = {
  hash: 'M5 9h14M5 15h14M10 4 8 20M16 4l-2 16',
  speaker: 'M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1zM16 9a4 4 0 0 1 0 6',
  layers: 'M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 12.5L12 17l8.5-4.5M3.5 16l8.5 4.5 8.5-4.5',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  people: `${ring(9, 9, 3.2)}M3.5 19a5.5 5.5 0 0 1 11 0${ring(16.5, 9.5, 2.6)}M15.5 14.2A4.6 4.6 0 0 1 21 19`,
  globe: `${ring(12, 12, 8.5)}M3.5 12h17M12 3.5c2.5 2.6 3.6 5.4 3.6 8.5S14.5 17.9 12 20.5C9.5 17.9 8.4 15.1 8.4 12S9.5 6.1 12 3.5z`,
  folder: 'M4 6h6l2 2h8v10H4z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  chevron: 'M15 5l-7 7 7 7',
  arrow: 'M20 12H5M11 6l-6 6 6 6',
  right: 'M9 5l7 7-7 7',
} as const;
export type SignName = keyof typeof SIGNS;

/** Each sign stands beside its own words or in a button with a spoken name, so none is spoken itself. */
export function Sign({ name, size, color, weight = 1.75 }: { name: SignName; size: number; color: string; weight?: number }): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={`glyph-${name}`}>
      <Path d={SIGNS[name]} stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function RoundChoice({ on }: { on: boolean }): React.ReactElement {
  return <View style={[s.round, on && s.roundOn]}>{on ? <View style={s.dot} /> : null}</View>;
}

export default function CoachInsideSheet({ choices, value, onPick, onClose }: {
  choices: TreeRow[];
  /** The picked section's id, or null for the top level. */
  value: string | null;
  onPick: (id: string | null) => void;
  onClose: () => void;
}): React.ReactElement {
  const insets = useSafeAreaInsets();
  const option = (id: string | null, name: string, level: number) => (
    <HapticPressable key={id ?? 'top'} intent="light" accessibilityRole="radio" accessibilityState={{ checked: id === value }} accessibilityLabel={name}
      onPress={() => { void HapticService.selection(); onPick(id); }} style={[s.row, { paddingLeft: INDENT * (level - 1) }]}
      testID={`new-space-inside-${id ?? 'top'}`}>
      <Sign name="folder" size={20} color={fp.forest} />
      <Text style={s.name} numberOfLines={2}>{name}</Text>
      <RoundChoice on={id === value} />
    </HapticPressable>
  );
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
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.45) },
  sheet: { maxHeight: '80%', backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 8 },
  grab: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 14, backgroundColor: fp.sageLine },
  eyebrow: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.1, color: brand[500], marginBottom: 2 },
  list: { flexGrow: 0 },
  row: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  name: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink },
  round: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: fp.brand400, alignItems: 'center', justifyContent: 'center' },
  roundOn: { borderColor: fp.forest },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: fp.forest },
});
