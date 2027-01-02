/**
 * CoachHomeSheets (COACH-COMMUNITY-HOME-M; goal picture coach_8_menu, #ALM-E202): the sheet the coach's Community Home slides
 * up from the bottom. Two use it: a tap on the community's name (Inbox, Direct messages, Events, Start a challenge, Reports,
 * Edit layout) and a
 * press and hold on a space (its settings, who has access, a public one's invite). A row is an icon, a name and at most one
 * number. Community name (COACH-COMMUNITY-NAME-M) stands first behind the name and has the name of today at its right.
 *
 * What a row opens waits until the sheet has gone (useNextWindow): an iPhone refuses a second window over one that leaves.
 * The page beside the sheet, Android's Back and a screen reader's escape close it.
 */
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticPressable from '../../HapticPressable';
import CoachGlyph, { type CoachGlyphName } from './CoachGlyph';
import { NewBadge } from './CoachSpaceRow';
import type { useNextWindow } from '../../../hooks/useNextWindow';
import { forestPop as fp, radius, voiceShades } from '../../../theme/tokens';

export type SheetRow = { key: string; icon: CoachGlyphName; words: string; count?: number; /** What it is set to, at the right. */ value?: string };

/** Everything behind the community's name, and the page each opens. */
const MENU = [
  { key: 'inbox', icon: 'mail', words: 'Inbox', to: 'CoachCommunityInbox' },
  { key: 'dms', icon: 'chat', words: 'Direct messages', to: 'CoachCommunityDmList' },
  { key: 'events', icon: 'calendar', words: 'Events', to: 'CoachCommunityEvents' },
  { key: 'challenge', icon: 'trophy', words: 'Start a challenge', to: 'CoachChallengeEdit' },
  // Apple 1.2: Reports always stands here, also while none waits.
  { key: 'reports', icon: 'flag', words: 'Reports', to: 'CoachCommunityModeration' },
  { key: 'layout', icon: 'layers', words: 'Edit layout', to: 'CoachCommunityEditLayout' },
] as const;

/** The rows whose page this phone has (a switch can leave one out), with the numbers that wait. `name`: what the community is
 * called, only for the coach who can change it; its row opens a sheet of its own (no `to`). `starts`: a challenge can be
 * started here (useChallengesPlace). */
export const homeMenu = (pages: readonly string[], waiting: { inbox: number; reports: number }, name?: string, starts = false): (SheetRow & { to?: string })[] => [
  ...(name === undefined ? [] : [{ key: 'name', icon: 'edit', words: 'Community name', value: name } as const]),
  ...MENU.filter((m) => pages.includes(m.to) && (m.key !== 'challenge' || starts)).map((m) => ({ ...m, count: m.key === 'inbox' || m.key === 'reports' ? waiting[m.key] : 0 })),
];

export function CoachHomeSheet<T, R extends SheetRow>({ id, sheet, title, rows, onPick }: {
  id: string; sheet: ReturnType<typeof useNextWindow<T>>; title?: string; rows: readonly R[]; onPick: (row: R) => void;
}): React.ReactElement {
  const insets = useSafeAreaInsets();
  const close = () => sheet.close();
  return (
    <Modal key={sheet.opening} visible={sheet.visible} onDismiss={sheet.onGone} transparent animationType="slide" statusBarTranslucent
      onRequestClose={close} testID={`${id}-window`}>
      <View style={s.room}>
        <Pressable style={[StyleSheet.absoluteFill, s.scrim]} onPress={close} accessibilityRole="button" accessibilityLabel="Close" testID={`${id}-scrim`} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 8 }]} accessibilityViewIsModal onAccessibilityEscape={close} testID={id}>
          <View style={s.handle} />
          {title ? <Text style={s.title} accessibilityRole="header">{title}</Text> : null}
          {rows.map((r) => (
            <HapticPressable key={r.key} intent="light" onPress={() => sheet.close(() => onPick(r))} accessibilityRole="button"
              accessibilityLabel={r.value ? `${r.words}, ${r.value}` : r.count ? `${r.words}, ${r.count > 99 ? '99+' : r.count} new` : r.words} style={s.row} testID={`${id}-${r.key}`}>
              <CoachGlyph name={r.icon} size={22} color={fp.forest} />
              <Text style={[s.words, !!r.count && s.bold, !!r.value && s.beside]}>{r.words}</Text>
              {r.value ? <Text numberOfLines={1} style={s.value}>{r.value}</Text> : null}
              <NewBadge count={r.count ?? 0} testID={`${id}-${r.key}-badge`} />
            </HapticPressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  room: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: voiceShades.scrim },
  sheet: { paddingTop: 8, backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  handle: { width: 36, height: 5, borderRadius: 3, marginBottom: 8, alignSelf: 'center', backgroundColor: fp.sageLine },
  title: { paddingHorizontal: 20, paddingBottom: 4, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.n700 },
  row: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 20 },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 0, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink },
  bold: { fontFamily: 'Inter_600SemiBold' },
  // The words of a row with a value keep their own width; the value has the rest, and 72 of it at the largest text. A `flex`
  // in `words` would win over this basis on a phone and leave them no width.
  beside: { flexGrow: 0, flexShrink: 1, flexBasis: 'auto' },
  value: { flex: 1, minWidth: 72, textAlign: 'right', fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.n700 },
});
