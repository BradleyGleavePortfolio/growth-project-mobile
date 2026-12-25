/**
 * First-day pages in the owner's picked look (SIGNIN-C-M; C7 Style B: B_verify, B_invite, B_loading, BJ_invite_expired,
 * BJ_join_code, BJ_home_sheet): the full-forest page, the forest hero card, the round disc, the forest coach row, the
 * cream notice and the words' styles. Drawing only: every word, handler and testID stays in its page. The coach's
 * initial is CoachMark and the green over the status bar is MastheadBand, both as built.
 */
import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View, type ViewProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CoachMark } from '../../components/purchase/PlanActiveMoment';
import { MastheadBand } from '../client/workouts/workoutStyleC';
import { useTheme } from '../../theme/ThemeProvider';
import { colors as palette, layout, lightTokens, radius, typography, type SemanticTokens } from '../../theme/tokens';
import { Screen } from '../../ui';

/** The one place of these pages' green (the sign-in pages' own, as Welcome). */
export const firstDayGreen = (sc: SemanticTokens): string => sc.surface.forestBand;

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** A page that is green from edge to edge, its words centred and its buttons pinned (B_invite, B_loading). */
export function ForestPage({ testID, children, footer }: { testID?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const { semanticColors: sc = lightTokens } = useTheme();
  const green = firstDayGreen(sc);
  return (
    <Screen testID={testID} centerContent style={{ backgroundColor: green }} contentStyle={s.forest} footer={footer}>
      <MastheadBand color={green} />
      {children}
    </Screen>
  );
}

/** The round disc over a title: an icon, or a spinner while the page waits. On the green it wears the gold ring. */
export function StyleBDisc({ icon, busy = false, onForest = false }: { icon?: IconName; busy?: boolean; onForest?: boolean }) {
  const { semanticColors: sc = lightTokens } = useTheme();
  return (
    <View style={[s.disc, { backgroundColor: palette.cream, borderColor: sc.border }, onForest && [s.ringed, { backgroundColor: sc.bgSurface }]]}>
      {busy ? <ActivityIndicator size="large" color={sc.accentText} /> : (
        <Ionicons name={icon} size={30} color={onForest ? sc.accentText : palette.graphite} accessible={false} />
      )}
    </View>
  );
}

/** The forest hero card (B_verify): a white line icon over the page's serif title and its first line. */
export function StyleBHero({ icon, children, testID }: { icon: IconName; children: React.ReactNode; testID?: string }) {
  const { semanticColors: sc = lightTokens } = useTheme();
  return (
    <View style={[s.hero, { backgroundColor: firstDayGreen(sc) }]} testID={testID}>
      <Ionicons name={icon} size={32} color={sc.textOnAccent} accessible={false} />
      {children}
    </View>
  );
}

/**
 * The coach a code belongs to, once the server names one (BJ_home_sheet): the initial, the page's own line, a check.
 * A name with a word too long for the space between the two goes under them, so it never breaks inside the word.
 */
export function StyleBCoachRow({ name, children }: { name: string | null; children: React.ReactNode }) {
  const { semanticColors: sc = lightTokens } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const longest = Math.max(...(name ?? '').split(/[\s-]+/).map((word) => word.length));
  const under = longest * NAME_LETTER * fontScale > width - AROUND_NAME;
  return (
    <View style={[s.coach, { backgroundColor: firstDayGreen(sc) }, under && s.coachUnder]}>
      <CoachMark name={name} size={36} />
      {under ? null : <View style={s.fill}>{children}</View>}
      {name ? <Ionicons name="checkmark" size={22} color={sc.textOnAccent} accessible={false} /> : null}
      {under ? <View style={s.under}>{children}</View> : null}
    </View>
  );
}

/** A cream notice (BJ_join_invalid): the line icon beside the page's own words and links. */
export function StyleBNotice({ children, icon = 'information-circle-outline', ...view }: ViewProps & { icon?: IconName }) {
  const { semanticColors: sc = lightTokens } = useTheme();
  return (
    <View {...view} style={[s.notice, { borderColor: sc.border }]}>
      <Ionicons name={icon} size={20} color={palette.graphite} style={s.noticeIcon} accessible={false} />
      <View style={s.fill}>{children}</View>
    </View>
  );
}

/** The words of these pages: graphite body and small text on light, cream and its muted tone on the green. */
export function useFirstDayText() {
  const { semanticColors: sc = lightTokens } = useTheme();
  return useMemo(() => makeText(sc), [sc]);
}

const makeText = (sc: SemanticTokens) =>
  StyleSheet.create({
    title: { ...typography.h1, color: sc.textPrimary },
    body: { ...typography.body, color: palette.graphite },
    small: { ...typography.bodySmall, color: palette.graphite },
    strong: { ...typography.bodyMd, lineHeight: 24, color: sc.textPrimary },
    eyebrow: { ...typography.eyebrow, color: palette.graphite },
    link: { ...typography.body, color: sc.accentText, textDecorationLine: 'underline' },
    // Its 44 pt touch height reaches into the tile's own bottom padding.
    noticeLink: { ...typography.body, color: sc.accentText, textDecorationLine: 'underline', minHeight: layout.touchMin, paddingVertical: 11, marginBottom: -11 },
    peakTitle: { ...typography.h1, fontSize: 36, lineHeight: 45, color: sc.textOnAccent, textAlign: 'center' },
    // Never wider than its card or page: an address or a name at the largest text wraps instead of running over the edge.
    onForest: { ...typography.body, color: sc.textOnAccent, textAlign: 'center', maxWidth: '100%' },
    onForestStrong: { ...typography.bodyMd, color: sc.textOnAccent },
    onForestMuted: { ...typography.bodySmall, color: sc.textOnMastheadMuted, textAlign: 'center' },
    onForestEyebrow: { ...typography.eyebrow, color: sc.textOnMastheadMuted, textAlign: 'center' },
    centre: { textAlign: 'center' },
  });

const DISC = 72;
/** A letter of the 24 pt serif at most, and what stands beside the name: page and row margins, the initial, the check. */
const NAME_LETTER = 12;
const AROUND_NAME = 2 * layout.gutter + 24 + 48 + 34;
const s = StyleSheet.create({
  forest: { alignItems: 'center', gap: 12, paddingVertical: 24 },
  disc: { width: DISC, height: DISC, borderRadius: DISC / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  ringed: { borderWidth: 2, borderColor: palette.romanAccent },
  hero: { borderRadius: radius.sheet, paddingHorizontal: 16, paddingVertical: 32, alignItems: 'center', gap: 12 },
  coach: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.card, paddingHorizontal: 12, paddingVertical: 10, minHeight: 56 },
  coachUnder: { flexWrap: 'wrap', justifyContent: 'space-between' },
  under: { width: '100%' },
  notice: { flexDirection: 'row', gap: 12, borderRadius: radius.card, borderWidth: 1, padding: 15, backgroundColor: palette.cream },
  noticeIcon: { marginTop: 2 },
  fill: { flex: 1, minWidth: 0 },
});
