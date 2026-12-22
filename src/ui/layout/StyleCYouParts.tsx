/**
 * What the privacy, data and support pages add to StyleCYouPage.tsx (PRIVACY-C-M; MOCKUP3/C9/style-c C_delete, C_export,
 * C_coach): the page put together, the cream card with an edge, a list with dots and the page's buttons. The green top,
 * the white card and the row are StyleCYouPage's own. These parts hold no words, data or requests.
 */
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable, { type HapticPressableProps } from '../../components/HapticPressable';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, gold, layout, radius, schemeCard, typography } from '../../theme/tokens';
import { Screen, footerBottomPadding, useScreenInsets, type ScreenProps } from './Screen';
import { StyleCYouBar, StyleCYouBody, StyleCYouMasthead, styleCCard, styleCYouContent } from './StyleCYouPage';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
interface Nav { goBack?: () => void; getParent?: () => unknown; getState?: () => unknown }

/** Under the app's tab bar, which stands over the phone's own bar; the flows before it (age, name, sign-in) have none. */
function underTabs(navigation?: Nav | null): boolean {
  for (let n = navigation; n; n = n.getParent?.() as Nav | undefined) {
    if ((n.getState?.() as { type?: string } | undefined)?.type === 'tab') return true;
  }
  return false;
}

/** The whole page: Back on the green, the title and its line, the body. `scroll` false: the page's own list brings the masthead. */
export function StyleCYouScreen({ navigation, backLabel, title, line, masthead, children, scroll = true, ...screen }: Omit<ScreenProps, 'edges' | 'header' | 'contentStyle'> & {
  navigation?: object | null; backLabel?: string; title?: string; line?: string; /** What stands on the green under the title. */ masthead?: React.ReactNode;
}) {
  const nav = navigation as Nav | null | undefined;
  const bottom = useScreenInsets().bottom;
  const tabs = underTabs(nav);
  return (
    <Screen {...screen} scroll={scroll} edges={tabs ? ['top'] : ['top', 'bottom']} contentStyle={styleCYouContent}
      header={<StyleCYouBar onBack={nav ? () => nav.goBack?.() : undefined} backLabel={backLabel} />}>
      {scroll ? (
        <>
          <StyleCYouMasthead title={title ?? ''} line={line}>{masthead}</StyleCYouMasthead>
          <StyleCYouBody style={tabs || screen.footer ? undefined : { paddingBottom: footerBottomPadding(bottom) }}>{children}</StyleCYouBody>
        </>
      ) : children}
    </Screen>
  );
}

/** The scheme's cream card with a forest edge (owner 203-D40), where the frames draw a pale green one; `gold` for what went wrong. */
export function StyleCEdgeCard({ edge = 'forest', icon, style, children, ...view }: ViewProps & { edge?: 'forest' | 'gold'; icon?: IconName }) {
  return (
    <View {...view} style={[schemeCard, s.edge, edge === 'gold' && { borderLeftColor: gold[500] }, style]}>
      {icon ? <Ionicons name={icon} size={22} color={colors.forest} style={s.edgeIcon} /> : null}
      <View style={[s.fill, s.edgeWords]}>{children}</View>
    </View>
  );
}

/** One line of a list, with its forest dot (C_delete). */
export function StyleCBullet({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.item, style]}>
      <View style={[s.dot, { backgroundColor: useTheme().semanticColors.accent }]} />
      <Text style={[styleCWords.body, s.fill]}>{children}</Text>
    </View>
  );
}

/** A white card of such lines, a hairline between two; `lines` false leaves the hairlines out, for a long list. */
export function StyleCList({ items, lines = true }: { items: readonly string[]; lines?: boolean }) {
  const card = styleCCard(useTheme().semanticColors);
  return (
    <View style={[card, s.list]}>
      {items.map((item, i) => (
        <StyleCBullet key={item} style={[lines ? s.apart : s.close, lines && i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: card.borderColor }]}>{item}</StyleCBullet>
      ))}
    </View>
  );
}

/** The page's buttons: one filled in forest (ink for a deletion, C_delete_auth), a second one outlined, a quiet one underlined. */
export function StyleCButton({ label, look = 'forest', icon, busy = false, disabled = false, ...press }: Omit<HapticPressableProps, 'style' | 'children' | 'disabled'> & {
  label: string; look?: 'forest' | 'ink' | 'outline' | 'inkOutline' | 'link'; icon?: IconName; busy?: boolean; disabled?: boolean;
}) {
  const sc = useTheme().semanticColors;
  const own = look === 'ink' || look === 'inkOutline' ? sc.textPrimary : sc.accentText;
  const filled = look === 'forest' || look === 'ink';
  const words = disabled ? sc.textOnDisabled : filled ? sc.textOnAccent : own;
  const box = look === 'link' ? s.link : [s.button, filled ? { backgroundColor: disabled ? sc.disabledBg : own } : { borderWidth: 1, borderColor: disabled ? sc.border : own }];
  return (
    <HapticPressable accessibilityRole="button" accessibilityLabel={label} {...press} disabled={disabled || busy} accessibilityState={{ disabled: disabled || busy, busy }} style={box}>
      {busy ? <ActivityIndicator color={words} /> : (
        <>
          {icon ? <Ionicons name={icon} size={20} color={words} /> : null}
          <Text maxFontSizeMultiplier={1.6} style={[s.label, look === 'link' && s.underline, { color: words }]}>{label}</Text>
        </>
      )}
    </HapticPressable>
  );
}

/** Words on a card or on the page: graphite body and small text, ink for what counts. */
export const styleCWords = StyleSheet.create({
  body: { ...typography.body, lineHeight: 24, color: colors.graphite },
  strong: { ...typography.bodyMd, lineHeight: 24, color: colors.ink },
  small: { ...typography.bodySmall, lineHeight: 20, color: colors.graphite },
  title: { ...typography.h2, color: colors.ink },
});

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  edge: { flexDirection: 'row', gap: 12, borderRadius: radius.card, padding: 16 },
  edgeIcon: { marginTop: 1 },
  edgeWords: { gap: 8 },
  list: { paddingHorizontal: 16, paddingVertical: 4 },
  item: { flexDirection: 'row', gap: 12 },
  apart: { paddingVertical: 12 },
  close: { paddingVertical: 5 },
  dot: { width: 6, height: 6, borderRadius: radius.chip, marginTop: 9 },
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: layout.buttonHeight,
    borderRadius: radius.button, paddingHorizontal: 16, paddingVertical: 12,
  },
  link: { alignSelf: 'center', minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 12 },
  label: { ...typography.bodyMd, lineHeight: 22, flexShrink: 1, textAlign: 'center' },
  underline: { textDecorationLine: 'underline' },
});
