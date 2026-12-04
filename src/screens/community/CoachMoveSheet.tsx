/**
 * COACH-EDIT-LAYOUT-M: the Move sheet (C6CHAT-S-V2 l3), the screen reader and switch control path of Edit layout and
 * the full alternative to dragging. One white sheet in the Inside picker's look (CoachInsideSheet: 24 pt top corners,
 * the grab, the "Put it inside" eyebrow, folder radio rows), titled "Move {space}" with focus moved to the title. The
 * space's section now is picked first and marked "(now)"; Top level and each section it may move into follow, a
 * top-level section level with Top level and each level in 18 pt (l3). Position holds Move up and Move down, which act
 * at once among its siblings; the cream line says its visibility stays; Move here puts it last in the picked section
 * and closes. The scrim, Android's Back and the screen reader's escape close it with nothing moved. It reads the area's
 * bottom inset only (screenAreaCensus.test.ts lists Modals that read a top).
 *
 * FIX-CELM-1 (OPERATOR RULING 7420864780): on iOS the page keeps the sheet while it slides away (`open` false) until
 * the Modal reports it gone (onGone, LO C2), and the title takes the screen reader's focus once the sheet is on screen
 * (onShow), not as it mounts mid slide-in (LO N2).
 */
import React, { useRef, useState } from 'react';
import { AccessibilityInfo, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, findNodeHandle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticPressable from '../../components/HapticPressable';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import type { CoachCohort } from '../../api/coachCommunityApi';
import { colors, forestPop as fp, layout, neutral, radius, schemeCard, spacing, typography, withAlpha } from '../../theme/tokens';
import { INDENT, type TreeRow } from './coachSpaceTree';
import { TOP_LEVEL } from './CoachInsideSheet';
import { keepsVisibilityLine } from './coachLayout';

type Arrow = 'arrow-up' | 'arrow-down';

export default function CoachMoveSheet({ open, space, now, targets, canUp, canDown, onUp, onDown, onMove, onClose, onGone }: {
  /** False while it slides away (iOS); the page drops it at onGone. */
  open: boolean;
  space: CoachCohort;
  /** Its section now, or null at the top level. */
  now: string | null;
  /** The sections it may move into (coachLayout.moveTargets), in tree order. */
  targets: TreeRow[];
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
  /** Move here: the picked section, or null for the top level. */
  onMove: (parent: string | null) => void;
  onClose: () => void;
  /** iOS: the sheet has gone (the Modal's onDismiss). */
  onGone: () => void;
}): React.ReactElement {
  const insets = useSafeAreaInsets();
  const [picked, setPicked] = useState<string | null>(now);
  const title = useRef<Text>(null);
  const focusTitle = () => {
    // react-native-web throws from findNodeHandle (importJourneyUI.tsx); the web preview does not move focus.
    if (Platform.OS === 'web') return;
    const tag = title.current && findNodeHandle(title.current);
    if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
  };
  const line = keepsVisibilityLine(space);

  const option = (id: string | null, name: string, level: number) => {
    const on = id === picked;
    const here = id === now;
    return (
      <HapticPressable key={id ?? 'top'} intent="light" accessibilityRole="radio" accessibilityState={{ checked: on }}
        accessibilityLabel={here ? `${name} (now)` : name} onPress={() => { void HapticService.selection(); setPicked(id); }}
        style={[s.row, { paddingLeft: INDENT * (level - 1) }]} testID={`move-sheet-${id ?? 'top'}`}>
        <Ionicons name="folder-outline" size={22} color={fp.forest} />
        <Text style={s.name} numberOfLines={2}>
          {name}
          {here ? <Text style={s.now}> (now)</Text> : null}
        </Text>
        <View style={[s.radio, on && s.radioOn]}>{on ? <View style={s.dot} /> : null}</View>
      </HapticPressable>
    );
  };
  const step = (label: string, icon: Arrow, enabled: boolean, onPress: () => void, testID: string) => (
    <HapticPressable intent="light" accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !enabled }}
      disabled={!enabled} onPress={() => { void HapticService.selection(); onPress(); }} containerStyle={s.half} style={[s.step, !enabled && s.off]} testID={testID}>
      <Ionicons name={icon} size={20} color={fp.forest} />
      {/* l3 at 130% draws "Move down" over two lines in its half; one line would cut the word on a 320 pt phone. */}
      <Text style={s.stepText} numberOfLines={2}>{label}</Text>
    </HapticPressable>
  );

  return (
    <Modal transparent visible={open} animationType="slide" statusBarTranslucent onRequestClose={onClose} onShow={focusTitle} onDismiss={onGone}>
      <View style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" testID="move-sheet-scrim" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + spacing.md }]} accessibilityViewIsModal onAccessibilityEscape={onClose} testID="move-sheet">
          <View style={s.grab} />
          <ScrollView style={s.scroll} contentContainerStyle={s.content}>
            <Text ref={title} style={s.title} accessibilityRole="header" testID="move-sheet-title">{`Move ${space.name}`}</Text>
            <Text style={s.eyebrow} accessibilityRole="header">Put it inside</Text>
            <View accessibilityRole="radiogroup">
              {option(null, TOP_LEVEL, 1)}
              {targets.map((r) => option(r.cohort.id, r.cohort.name, r.level))}
            </View>
            <Text style={[s.eyebrow, s.gap]} accessibilityRole="header">Position</Text>
            <View style={s.steps}>
              {step('Move up', 'arrow-up', canUp, onUp, 'move-sheet-up')}
              {step('Move down', 'arrow-down', canDown, onDown, 'move-sheet-down')}
            </View>
            {line ? <Text style={[s.note, schemeCard]} testID="move-sheet-note">{line}</Text> : null}
            <PrimaryButton label="Move here" onPress={() => onMove(picked)} style={s.here} testID="move-sheet-here" />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.4) },
  sheet: { maxHeight: '86%', backgroundColor: neutral[0], borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 8 },
  grab: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 14, backgroundColor: fp.sageLine },
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: 20 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 22, lineHeight: 28, color: fp.ink, marginBottom: 6 },
  eyebrow: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, color: fp.forest, marginBottom: 4 },
  gap: { marginTop: 16, marginBottom: 10 },
  // l3's rows, as the Inside picker's: a 22 pt forest folder, 17 pt words, the radio at the end, 52 pt tall.
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 17, lineHeight: 22, color: fp.ink },
  now: { fontSize: 15, color: fp.n700 },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: fp.brand400, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: fp.forest },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: fp.forest },
  steps: { flexDirection: 'row', gap: 12 },
  // HapticPressable's wrapper takes the half (containerStyle); the button fills it.
  half: { flex: 1 },
  step: { minHeight: layout.touchMin + 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, borderWidth: 1.5, borderColor: fp.forest, paddingHorizontal: 8 },
  off: { opacity: 0.4 },
  stepText: { fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.forest, flexShrink: 1 },
  // l3 draws the line on sage; a panel is the scheme's one cream card (203-D40, schemePanels994.test.tsx).
  note: { ...typography.body, color: fp.ink, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 18, marginTop: 16, overflow: 'hidden' },
  here: { marginTop: 16 },
});
