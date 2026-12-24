/**
 * PayPage (PAYPAGES-C-M): the one page of the payment trouble and plan pages (Update your card, Your plan is paused,
 * the return from a checkout, Membership, and Your plans while it loads or without a coach), as MOCK-C5 style C draws them (C_fixcard, C_declined, C_locked, C_success,
 * C_plans, C_ending, C_loading). The masthead is the built plan pages' own (PlanMasthead). Presentation only: no words,
 * no requests and no haptics live here, and no part of it decides what a page shows.
 */
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import type { RefreshControlProps, ScrollView, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useStatusBarBandWhile } from '../../../components/StatusBarBand';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, gold, layout, radius, typography, type SemanticTokens } from '../../../theme/tokens';
import { Screen, TextLink, useScreenInsets } from '../../../ui';
import { StyleCLoadingLines } from '../../../ui/layout/StyleCPage';
import { MastheadBand, useCoachItalic } from '../workouts/workoutStyleC';
import { PlanMasthead } from './ClientPlanPresentation';

/** The green of the four pay pages, the status bar included. The one place that names it. */
export const payGreen = (sc: SemanticTokens): string => sc.surface.masthead;

/** The masthead stays put above the page, so its words stop growing here; everything on the paper grows freely. */
const MASTHEAD_MAX_SCALE = 1.3;
/** Room a pinned footer needs, in points of the reader's own text size; with less, the actions follow the page. */
const PIN_MIN_HEIGHT = 600;

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Body and small grey words on the light page (owner #168-13). */
export function payInk({ semanticColors: sc, colorScheme }: Pick<ReturnType<typeof useTheme>, 'semanticColors' | 'colorScheme'>): { body: string; quiet: string } {
  return colorScheme === 'dark' ? { body: sc.textPrimary, quiet: sc.textMuted } : { body: colors.graphite, quiet: colors.graphite };
}
export const usePayInk = () => payInk(useTheme());

function OverlayBand({ color }: { color: string }) {
  useStatusBarBandWhile(color, true);
  return null;
}

export function PayPage({ title, eyebrow, coach = null, onBack, backTestID, testID, overlay = false, topGap = 0, refreshControl, scrollRef, footer, children }: {
  title: string;
  eyebrow?: string;
  coach?: string | null;
  onBack?: () => void;
  backTestID?: string;
  testID?: string;
  /** Drawn over the whole app and its tab bar (the paused page): it has no focus of its own and clears the gesture bar. */
  overlay?: boolean;
  /** Extra room over the masthead, for a page that becomes one that starts lower (Your plans while it loads). */
  topGap?: number;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  /** The part that scrolls: a page whose pinned action answers on the page brings that answer into view. */
  scrollRef?: React.Ref<ScrollView>;
  /** The page's actions and nothing else: pinned under a hairline, or after the page when the text is too large for the phone. What an action answers stands in the page. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const { top } = useScreenInsets();
  const { height, fontScale } = useWindowDimensions();
  const pinned = height / Math.max(1, fontScale || 1) >= PIN_MIN_HEIGHT;
  const ground = payGreen(sc);
  return (
    <Screen
      testID={testID}
      edges={overlay ? ['bottom'] : []}
      keyboardAware={false}
      refreshControl={refreshControl}
      scrollRef={scrollRef}
      contentStyle={s.content}
      header={
        <>
          {overlay ? <OverlayBand color={ground} /> : <MastheadBand color={ground} />}
          <View style={[s.head, { backgroundColor: ground, paddingTop: top + topGap }]}>
            <PlanMasthead title={title} eyebrow={eyebrow} coach={coach} onBack={onBack} backTestID={backTestID} ground={ground} maxScale={MASTHEAD_MAX_SCALE} />
          </View>
        </>
      }
      footer={footer && pinned ? <><View style={[s.footerLine, { backgroundColor: sc.border }]} />{footer}</> : undefined}
    >
      {children}
      {footer && !pinned ? <View style={s.flowing}>{footer}</View> : null}
    </Screen>
  );
}

/** A card on the page: a gold rule on its top (C_fixcard) or a gold left edge (C_plans), or a plain warm one (C_declined). */
export function PayCard({ edge, children, testID, role, style }: {
  edge: 'top' | 'left' | 'none'; children: React.ReactNode; testID?: string; role?: 'alert'; style?: StyleProp<ViewStyle>;
}) {
  const { semanticColors: sc } = useTheme();
  return (
    <View testID={testID} accessibilityRole={role}
      style={[s.card, edge === 'left' && s.cardLeft, edge === 'none' && s.cardWarm,
        { backgroundColor: sc.bgSurface, borderColor: edge === 'none' ? gold.border : sc.border, ...(edge === 'left' && { borderLeftColor: colors.camel }) }, style]}>
      {edge === 'top' ? <View style={s.cardRule} /> : null}
      {children}
    </View>
  );
}

/** The dashed line between two facts of a card. RN draws dashes only on a full border, so half of it is clipped. */
export function PayDash() {
  return <View style={s.dashClip}><View style={[s.dash, { borderColor: useTheme().semanticColors.border }]} /></View>;
}

/** A quiet section head in the coach's italic with a gold line to the margin (C_locked, C_plans). */
export function PaySection({ children, header = false }: { children: string; header?: boolean }) {
  const italic = useCoachItalic();
  return (
    <View style={s.section}>
      <Text style={[s.sectionText, italic, { color: usePayInk().body }]} accessibilityRole={header ? 'header' : undefined}>{children}</Text>
      <View style={s.sectionLine} />
    </View>
  );
}

/** A thin-line row with its icon and a chevron (C_locked). */
export function PayRow({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <TouchableOpacity style={[s.row, { borderBottomColor: sc.border }]} onPress={onPress} accessibilityRole="button" testID={testID}>
      <PayRowFace icon={icon} label={label} />
    </TouchableOpacity>
  );
}

/** What a PayRow draws, for a page whose row keeps its own pressable. */
export function PayRowFace({ icon, label }: { icon: IconName; label: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <>
      <Ionicons name={icon} size={20} color={sc.accentText} style={s.rowIcon} />
      <Text style={[s.rowText, { color: sc.textPrimary }]}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={sc.textPrimary} />
    </>
  );
}

/** The outlined second button. */
export function PaySecondary({ label, onPress, disabled = false, loading = false, testID }: {
  label: string; onPress: () => void; disabled?: boolean; loading?: boolean; testID?: string;
}) {
  const { semanticColors: sc } = useTheme();
  return (
    <TouchableOpacity style={[s.secondary, { borderColor: disabled ? sc.border : sc.accent }]} onPress={onPress} disabled={disabled}
      accessibilityRole="button" accessibilityLabel={label} testID={testID}>
      {loading ? <ActivityIndicator color={sc.accentText} />
        : <Text style={[s.secondaryText, { color: disabled ? sc.textOnDisabled : sc.accentText }]}>{label}</Text>}
    </TouchableOpacity>
  );
}

/** The quiet links under the button, side by side while they fit. */
export function PayLinks({ children }: { children: React.ReactNode }) {
  return <View style={s.links}>{children}</View>;
}

/** One quiet link; while its own request runs a small spinner stands beside it. */
export function PayLink({ label, onPress, disabled = false, busy = false, testID }: {
  label: string; onPress: () => void; disabled?: boolean; busy?: boolean; testID?: string;
}) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={s.link}>
      <TextLink label={label} onPress={onPress} disabled={disabled} tone="accent" testID={testID} style={s.linkText} labelStyle={payText.center} />
      {busy ? <ActivityIndicator size="small" color={sc.accentText} /> : null}
    </View>
  );
}

/** The round seal of C_success with a mark for the state in place of the coach's initial; filled for good news (a12). */
export function PaySeal({ icon, filled = false }: { icon: IconName; filled?: boolean }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={[s.seal, { backgroundColor: filled ? sc.accent : sc.bgSurface }, filled && { borderColor: sc.accent }]}>
      <Ionicons name={icon} size={36} color={filled ? sc.textOnAccent : sc.accentText} />
    </View>
  );
}

/** The still card shown while a plan (C_loading) or a payment's answer (a05, no edge) is read: nothing in it moves. */
export function PayLoadingCard({ testID, rows = 2, edge = 'left' }: { testID?: string; rows?: number; edge?: 'left' | 'none' }) {
  return <PayCard edge={edge} testID={testID}><StyleCLoadingLines rows={rows} /></PayCard>;
}

/** Words on the paper. */
export const payText = StyleSheet.create({
  body: { ...typography.body, lineHeight: 24, letterSpacing: 0 },
  small: { ...typography.bodySmall, lineHeight: 20, letterSpacing: 0 },
  cardTitle: { ...typography.h2 },
  figure: { ...typography.h2, fontVariant: ['tabular-nums'] },
  center: { textAlign: 'center' },
});

const s = StyleSheet.create({
  content: { paddingTop: 2, gap: 12 },
  head: { paddingHorizontal: layout.gutter },
  footerLine: { height: StyleSheet.hairlineWidth, marginHorizontal: -layout.gutter, marginTop: -layout.footerTopGap, marginBottom: 4 },
  flowing: { gap: layout.footerItemGap, marginTop: 8 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: 16, overflow: 'hidden', gap: 8 },
  cardLeft: { borderLeftWidth: 3, borderTopLeftRadius: 0, borderBottomLeftRadius: 0 },
  cardWarm: { borderWidth: 1 },
  cardRule: { position: 'absolute', top: 0, left: 16, right: 16, height: 2, backgroundColor: colors.romanAccent },
  dashClip: { height: 1, overflow: 'hidden' },
  dash: { height: 2, borderWidth: 1, borderStyle: 'dashed' },
  section: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  sectionText: { ...typography.h3, fontWeight: '400', letterSpacing: 0, flexShrink: 1 },
  sectionLine: { flex: 1, minWidth: 16, height: 1, backgroundColor: gold[300] },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: layout.rowMinHeight, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  rowIcon: { width: 24, marginRight: 12 },
  rowText: { ...typography.bodyMd, lineHeight: 22, letterSpacing: 0, flex: 1 },
  secondary: { minHeight: layout.buttonHeight, borderWidth: 1, borderRadius: radius.button, paddingHorizontal: layout.gutter, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { ...typography.bodyMd, lineHeight: 22, letterSpacing: 0.1, textAlign: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 20 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
  linkText: { flexShrink: 1 },
  seal: { alignSelf: 'center', width: 76, height: 76, borderRadius: radius.chip, borderWidth: 2, borderColor: colors.romanAccent, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
});
