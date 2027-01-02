/**
 * SpaceListButton + drawer (C6-M1S; C6CHAT-S-V2 x1): "Open space list" on a
 * space page opens a deep forest drawer with the same tree as Community Home;
 * the open space has a leaf edge. "Jump to a space or person" filters the rows
 * by name on the phone (a match inside the coach's sections keeps the sections
 * above it). It slides in 250 ms (decel); with Reduce Motion it
 * fades. A tap on the scrim or the system Back closes it. The open state lives
 * here, so the space page under it never re-renders.
 * CLIENT-COMMUNITY-HOME-M (goal picture client_5_drawer): its first row is Home, which leads to Community Home on its Home
 * tab from any space, one a push opened too; then Home's own list.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StackActions, useNavigation, useRoute } from '@react-navigation/native';
import { useWindowInsets } from '../../ui/layout/ScreenArea';
import HapticPressable from '../HapticPressable';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { fitShare } from '../../ui/text/FitText';
import { forestPop as fp, layout, lightTokens, motion } from '../../theme/tokens';
import SpaceGlyph from './SpaceGlyph';
import { Monogram, SpaceTree, useOpenSpaceTarget, useSpaceTree, type SpaceTarget } from './SpaceTree';
import { filterSections } from './spaceLayers';

const JUMP = 'Jump to a space or person';

/** `icon`: the space chat's deep header passes 05b's drawn glyph (FX-871, FR-871); light headers keep the forest icon.
 * `label` (SPACE-STATES-M, a closed space's Back to spaces): the same drawer behind an underlined forest text link. */
export function SpaceListButton({ icon, label, testID = 'space-list-open' }: { icon?: React.ReactNode; label?: string; testID?: string } = {}): React.ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <HapticPressable
        intent="light"
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={label ?? 'Open space list'}
        style={label ? s.textTrigger : s.trigger}
        testID={testID}
      >
        {label ? <Text style={s.textLabel}>{label}</Text> : icon ?? <Ionicons name="menu-outline" size={24} color={fp.forest} />}
      </HapticPressable>
      {open ? <SpaceDrawer onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function SpaceDrawer({ onClose }: { onClose: () => void }): React.ReactElement {
  const activeId = (useRoute().params as { cohortId?: string } | undefined)?.cohortId;
  const tree = useSpaceTree();
  const openTarget = useOpenSpaceTarget(true);
  const reduce = useReducedMotion();
  // OFFLINE-BAND-ROOT-M: a Modal draws from the window's top, over the band: the window's insets, not the area's.
  const insets = useWindowInsets();
  const phone = useWindowDimensions();
  const width = Math.min(phone.width * 0.86, 360);
  // The field's words stand whole beside their icon at every text size (32 around the field, 28 in it, 30 for the icon).
  const jumpSize = s.input.fontSize * fitShare(width - 90, phone.fontScale, [[JUMP, s.input]]);
  const shown = useRef(new Animated.Value(0)).current;
  const [query, setQuery] = useState('');
  const navigation = useNavigation();

  const run = (to: 0 | 1, done?: () => void) =>
    Animated.timing(shown, {
      toValue: to,
      duration: reduce ? 150 : to ? 250 : 200,
      easing: Easing.bezier(...motion.easing.decel),
      useNativeDriver: true,
    }).start(done);
  useEffect(() => run(1), []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => run(0, onClose);
  const pick = (t: SpaceTarget) => {
    close();
    openTarget(t);
  };
  // `tab` is a new wish each time, so Home shows its Home tab also when Activity was open under this space.
  const home = () => {
    close();
    navigation.dispatch(StackActions.popTo('CommunityTab', { tab: 'home' }));
  };

  const sections = query.trim() ? filterSections(tree.sections, query) : tree.sections;
  const slide = reduce ? 0 : shown.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] });

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={close}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: lightTokens.overlay, opacity: shown }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close" testID="space-list-scrim" />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={close}
        style={[s.panel, { width, paddingTop: insets.top + 8, opacity: reduce ? shown : 1, transform: [{ translateX: slide }] }]}
        testID="space-list"
      >
        <View style={s.head}>
          {tree.naming ? null : (
            <>
              <Monogram name={tree.name} size={36} well />
              <Text accessibilityRole="header" style={s.name} maxFontSizeMultiplier={1.3}>{tree.name}</Text>
            </>
          )}
        </View>
        <View style={s.jump}>
          <SpaceGlyph name="search" size={20} color={fp.onDeepMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={JUMP}
            placeholderTextColor={fp.onDeepMuted}
            accessibilityLabel={JUMP}
            style={[s.input, { fontSize: jumpSize }]}
            autoCorrect={false}
            returnKeyType="search"
            testID="space-list-jump"
          />
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
          {query.trim() ? null : (
            <HapticPressable intent="light" onPress={home} accessibilityRole="button" accessibilityLabel="Home" style={s.home} testID="space-list-home">
              <SpaceGlyph name="home" size={20} color={fp.onDeepMuted} />
              <Text style={s.homeText}>Home</Text>
            </HapticPressable>
          )}
          <SpaceTree deep sections={sections} activeId={activeId} onOpen={pick} />
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const s = StyleSheet.create({
  trigger: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  textTrigger: { minHeight: layout.touchMin, minWidth: layout.touchMin, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  textLabel: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 15, lineHeight: 20, color: fp.forest, textDecorationLine: 'underline' },
  panel: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: fp.deep },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40, paddingHorizontal: 16, paddingBottom: 4 },
  name: { fontFamily: 'CormorantGaramond_400Regular', fontSize: 22, lineHeight: 28, color: fp.onDeep, flex: 1 },
  jump: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, marginTop: 6, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 14, borderRadius: 12, backgroundColor: fp.well },
  input: { fontFamily: 'Inter_400Regular', fontSize: 15, flex: 1, minWidth: 0, minHeight: 44, color: fp.onDeep, paddingVertical: 8 },
  // SpaceTree's row, in the drawer's colours.
  home: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  homeText: { fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.onDeepMuted },
});
