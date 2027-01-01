/**
 * COACH-EDIT-LAYOUT-M: the Move sheet (C6CHAT-S-V2 l3), the way of Edit layout for a screen reader, for switch control and
 * for one hand: everything a drag will do. A white sheet titled "Move {space}", which takes the screen reader's focus. The
 * space's section now is picked first and marked "(now)"; Top level and each section it may move into follow, a top-level
 * section level with Top level and each level 18 further in. Position holds Move up and Move down, which act at once among
 * its siblings; the sage line says its visibility stays; Move here puts it last in the picked section and closes. The
 * scrim, Android's Back and the screen reader's escape close it and leave the picked section alone. It reads the area's bottom inset only
 * (screenAreaCensus.test.ts lists Modals that read a top).
 *
 * FIX-CELM-1 (OPERATOR RULING 7420864780): on iOS the page keeps the sheet while it slides away (`open` false) until
 * the Modal reports it gone (onGone, LO C2), and the title takes the screen reader's focus once the sheet is on screen
 * (onShow), not as it mounts mid slide-in (LO N2).
 */
import React, { useRef, useState } from 'react';
import { AccessibilityInfo, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, findNodeHandle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticPressable from '../../components/HapticPressable';
import type { CoachCohort } from '../../api/coachCommunityApi';
import { brand, forestPop as fp, layout, radius, typography, voiceShades } from '../../theme/tokens';
import { INDENT, type TreeRow } from './coachSpaceTree';
import { Sign } from './CoachSpaceTag';
import { keepsVisibilityLine } from './coachLayout';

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
        accessibilityLabel={here ? `${name} (now)` : name} onPress={() => setPicked(id)}
        style={[s.row, { paddingLeft: 20 + INDENT * (level - 1) }]} testID={`move-sheet-${id ?? 'top'}`}>
        <Sign name="folder" />
        <Text style={s.name}>
          {name}
          {here ? <Text style={s.now}> (now)</Text> : null}
        </Text>
        <View style={[s.radio, on && s.radioOn]}>{on ? <View style={s.dot} /> : null}</View>
      </HapticPressable>
    );
  };
  const step = (label: string, sign: 'up' | 'down', enabled: boolean, onPress: () => void, testID: string) => (
    <HapticPressable intent="light" accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !enabled }}
      disabled={!enabled} onPress={onPress} containerStyle={s.half} style={[s.step, !enabled && s.off]} testID={testID}>
      <Sign name={sign} />
      {/* l3 at 130% draws "Move down" over two lines in its half; one line would cut the word on a 320 pt phone. */}
      <Text style={s.stepText} numberOfLines={2}>{label}</Text>
    </HapticPressable>
  );

  return (
    <Modal transparent visible={open} animationType="slide" statusBarTranslucent onRequestClose={onClose} onShow={focusTitle} onDismiss={onGone}>
      <View style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" testID="move-sheet-scrim" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 8 }]} accessibilityViewIsModal onAccessibilityEscape={onClose} testID="move-sheet">
          <View style={s.handle} />
          {/* With many sections the list scrolls; Move here stays in sight under it. */}
          <ScrollView style={s.scroll}>
            <Text ref={title} style={s.title} accessibilityRole="header" testID="move-sheet-title">{`Move ${space.name}`}</Text>
            <Text style={s.eyebrow} accessibilityRole="header">Put it inside</Text>
            <View accessibilityRole="radiogroup">
              {option(null, 'Top level', 1)}
              {targets.map((r) => option(r.cohort.id, r.cohort.name, r.level))}
            </View>
            <Text style={[s.eyebrow, s.position]} accessibilityRole="header">Position</Text>
            <View style={s.steps}>
              {step('Move up', 'up', canUp, onUp, 'move-sheet-up')}
              {step('Move down', 'down', canDown, onDown, 'move-sheet-down')}
            </View>
            {line ? <Text style={s.note} testID="move-sheet-note">{line}</Text> : null}
          </ScrollView>
          <HapticPressable intent="light" accessibilityRole="button" accessibilityLabel="Move here" onPress={() => onMove(picked)}
            containerStyle={s.hereRoom} style={s.here} testID="move-sheet-here">
            <Text style={s.hereText}>Move here</Text>
          </HapticPressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: voiceShades.scrim },
  sheet: { maxHeight: '86%', paddingTop: 8, backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  handle: { width: 36, height: 5, borderRadius: 3, marginBottom: 10, alignSelf: 'center', backgroundColor: fp.sageLine },
  scroll: { flexGrow: 0, flexShrink: 1 },
  title: { paddingTop: 4, paddingHorizontal: 20, paddingBottom: 2, fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 24, color: fp.ink },
  eyebrow: { ...typography.eyebrow, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 2, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.1, color: brand[500] },
  position: { paddingTop: 10, paddingBottom: 4 },
  row: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingRight: 20 },
  name: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 21, color: fp.ink },
  now: { fontSize: 13, color: fp.brand400 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: fp.brand400, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: fp.forest },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: fp.forest },
  steps: { flexDirection: 'row', gap: 8, paddingHorizontal: 20 },
  // HapticPressable's wrapper takes the half (containerStyle); the button fills it.
  half: { flex: 1 },
  step: {
    minHeight: layout.touchMin, flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.button,
    borderWidth: 1.5, borderColor: fp.forest, paddingHorizontal: 8, paddingVertical: 8,
  },
  off: { opacity: 0.4 },
  stepText: { flexShrink: 1, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.forest },
  note: {
    marginTop: 12, marginHorizontal: 16, marginBottom: 4, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, overflow: 'hidden',
    backgroundColor: fp.sage, fontFamily: 'Inter_400Regular', fontSize: 13.5, lineHeight: 20, color: fp.ink,
  },
  hereRoom: { marginTop: 8, marginHorizontal: 16 },
  here: { minHeight: 52, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 16, borderRadius: radius.button, backgroundColor: fp.forest },
  hereText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.onDeep, textAlign: 'center' },
});
