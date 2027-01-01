/**
 * CoachSpaceRow (COACH-COMMUNITY-HOME-M; goal picture coach_1_home, #ALM-E202): the three parts the coach's Community Home
 * is made of, the client's list in the coach's hands. A row is an icon, a name and at most one number; a section line is a
 * chevron and small green capitals, with "{n} new" once it is folded; the number is a round leaf badge.
 */
import React from 'react';
import { StyleSheet, Text, View, type AccessibilityActionInfo } from 'react-native';
import HapticPressable from '../../HapticPressable';
import CoachGlyph, { type CoachGlyphName } from './CoachGlyph';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { brand, forestPop as fp, typography } from '../../../theme/tokens';

/** The page's sides; the leaf edge of a new row stands inside them, so a row never moves when it comes or goes. */
const SIDE = 20, EDGE = 4;

/** Something new: its number, "99+" over 99. */
export function NewBadge({ count, testID }: { count: number; testID: string }): React.ReactElement | null {
  return count > 0 ? (
    <View style={s.badge} testID={testID}>
      <Text style={s.badgeText} maxFontSizeMultiplier={1.15}>{count > 99 ? '99+' : count}</Text>
    </View>
  ) : null;
}

/** `count` above 0 draws the number and the name bold; `bold` alone the name. `wrap`: fixed words, never cut. */
export function CoachRow({ icon, name, count = 0, label, indent = 0, wrap, fresh, onPress, onHold, actions, onAction, testID }: {
  icon: CoachGlyphName; name: string; count?: number; label: string; indent?: number; wrap?: boolean; fresh?: boolean; testID: string;
  onPress: () => void; onHold?: () => void; actions?: AccessibilityActionInfo[]; onAction?: (name: string) => void;
}): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={onPress} onLongPress={onHold ? () => { void HapticService.mediumImpact(); onHold(); } : undefined}
      accessibilityRole="button" accessibilityLabel={label} accessibilityActions={actions}
      onAccessibilityAction={onAction ? (e) => onAction(e.nativeEvent.actionName) : undefined}
      style={[s.row, { paddingLeft: SIDE - EDGE + indent }, fresh && s.fresh]} testID={testID}>
      <CoachGlyph name={icon} color={fp.forest} />
      <Text numberOfLines={wrap ? undefined : 1} style={[s.name, count > 0 && s.bold]}>{name}</Text>
      <NewBadge count={count} testID={`${testID}-badge`} />
    </HapticPressable>
  );
}

/** One tap folds it, a second opens it; folded, it says how many are new under it. `clear`: room at its right end. */
export function SectionLine({ title, open, hidden, indent = 0, clear = 0, onPress, testID }: {
  title: string; open: boolean; hidden: number; indent?: number; clear?: number; onPress: () => void; testID: string;
}): React.ReactElement {
  const news = !open && hidden > 0 ? `${hidden > 99 ? '99+' : hidden} new` : null;
  return (
    <HapticPressable intent="light" onPress={() => { void HapticService.selection(); onPress(); }} accessibilityRole="button"
      accessibilityLabel={news ? `${title}, ${news}` : title} accessibilityState={{ expanded: open }}
      style={[s.section, { paddingLeft: SIDE + indent, paddingRight: SIDE + clear }]} testID={testID}>
      <CoachGlyph name={open ? 'down' : 'right'} size={14} weight={2.2} color={brand[500]} />
      <Text style={s.sectionText}>{title}</Text>
      {news ? <Text style={s.news}>{news}</Text> : null}
    </HapticPressable>
  );
}

const s = StyleSheet.create({
  row: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingRight: SIDE, borderLeftWidth: EDGE, borderLeftColor: 'transparent' },
  fresh: { borderLeftColor: fp.leaf },
  name: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink },
  bold: { fontFamily: 'Inter_600SemiBold' },
  badge: { minWidth: 24, minHeight: 24, borderRadius: 12, paddingHorizontal: 5, backgroundColor: fp.leaf, borderWidth: 1, borderColor: fp.moss, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 16, color: fp.ink },
  section: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 12, paddingBottom: 4 },
  sectionText: { ...typography.eyebrow, flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, textTransform: 'uppercase', color: brand[500] },
  news: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.n700, fontVariant: ['tabular-nums'] },
});
