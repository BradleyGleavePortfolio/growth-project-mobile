/**
 * What the privacy, data and support pages add to StyleCYouPage.tsx (PRIVACY-C-M; MOCKUP3/C9/style-c C_delete, C_export,
 * C_coach): the page put together, the cream card with an edge, a list with dots, the page's buttons and the answer to a
 * press. The green top, the white card and the row are StyleCYouPage's own. These parts hold no words, data or requests.
 */
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Keyboard, Platform, Pressable, StyleSheet, Text, View, type HostInstance, type ScrollView, type StyleProp, type ViewProps, type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable, { type HapticPressableProps } from '../../components/HapticPressable';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, gold, layout, radius, schemeCard, typography } from '../../theme/tokens';
import { HapticService } from '../haptics/haptics.service';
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

/** For StyleCAnswer: the page's scroll area, and whether the phone asks for less motion. */
const PageRef = createContext<{ area: React.RefObject<ScrollView | null>; calm: React.RefObject<boolean> } | null>(null);

/**
 * The whole page: Back on the green, the title and its line, the body. `scroll` false: the page's own list brings the
 * masthead. A field on it stays over the keyboard: the scroll area ends there, or with a `footer` the page rises
 * (fixed for the life of the page: give each view a `key` when only one of them has a footer).
 */
export function StyleCYouScreen({ navigation, backLabel, backTap = false, title, line, masthead, children, scroll = true, ...screen }: Omit<ScreenProps, 'edges' | 'header' | 'contentStyle' | 'scrollRef' | 'keyboardAware' | 'scrollClearsKeyboard'> & {
  navigation?: object | null; backLabel?: string; /** Back gives a light tap. */ backTap?: boolean; title?: string; line?: string; /** What stands on the green under the title. */ masthead?: React.ReactNode;
}) {
  const nav = navigation as Nav | null | undefined;
  const bottom = useScreenInsets().bottom;
  const tabs = underTabs(nav);
  const area = useRef<ScrollView>(null);
  const calm = useRef(false);
  calm.current = useReducedMotion();
  const page = useMemo(() => ({ area, calm }), []);
  const back = () => { if (backTap) void HapticService.softImpact(); nav?.goBack?.(); };
  return (
    <Screen {...screen} scroll={scroll} scrollRef={area} scrollClearsKeyboard={!screen.footer} edges={tabs ? ['top'] : ['top', 'bottom']} contentStyle={styleCYouContent}
      header={<StyleCYouBar onBack={nav ? back : undefined} backLabel={backLabel} />}>
      {scroll ? (
        <PageRef.Provider value={page}>
          <StyleCYouMasthead title={title ?? ''} line={line}>{masthead}</StyleCYouMasthead>
          <StyleCYouBody style={tabs || screen.footer ? undefined : { paddingBottom: footerBottomPadding(bottom) }}>{children}</StyleCYouBody>
        </PageRef.Provider>
      ) : children}
    </Screen>
  );
}

/** The room between an answer that was brought into sight and the edge of the page. */
const AIR = 12;
/** Moves the page just enough to show all of `box` over the keyboard, or its start when it is taller. `later`: only while its start is in sight. */
function bringIntoSight(area: ScrollView | null, box: View | null, later: boolean, animated: boolean) {
  // React Native 0.85 has getInnerViewRef on every ScrollView, but not in its types.
  const inner = (area as unknown as { getInnerViewRef: () => HostInstance } | null)?.getInnerViewRef();
  box?.measureLayout(inner as HostInstance, (_x, top, _w, tall) => box.measureInWindow((_bx, at) => area?.getNativeScrollRef()?.measureInWindow((_px, from, _pw, room) => {
    const keyboard = Platform.OS === 'ios' && Keyboard.isVisible() ? Keyboard.metrics()?.screenY : undefined; // Android's page is shorter already
    const to = Math.min(from + room, keyboard ?? Infinity);
    if (later && (at < from || at > to)) return;
    const over = at - AIR - from;
    const move = over < 0 ? over : Math.max(0, Math.min(over, at + tall + AIR - to));
    if (move !== 0) area.scrollTo({ y: Math.max(0, top - (at - from) + move), animated });
  })));
}

const SECOND_TAP_MS = 400;
/** Over a button that has just come up where the finger is: a touch that starts here is not the button's. Nothing is drawn, and a screen reader does not meet it. */
export function StyleCSecondTap() {
  const [there, setThere] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setThere(false), SECOND_TAP_MS);
    return () => clearTimeout(id);
  }, []);
  return there ? <View testID="second-tap" style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" /> : null;
}

/**
 * What a press answers (on its way, done, failed): the phone shows it without a scroll. Each new `to` moves the page just
 * enough; null while nothing was pressed, so a page that opens stays at its top. `later`: this answer came by itself after
 * a wait, so the page moves only for a reader who is still there.
 */
export function StyleCAnswer({ to, later = false, children, ...view }: ViewProps & { to: string | number | null; later?: boolean }) {
  const page = useContext(PageRef);
  const box = useRef<View>(null);
  const cameLater = useRef(later);
  cameLater.current = later;
  useEffect(() => {
    if (to === null || !page) return undefined;
    const id = setTimeout(() => bringIntoSight(page.area.current, box.current, cameLater.current, !page.calm.current), 0);
    return () => clearTimeout(id);
  }, [to, page]);
  return (
    <View {...view} ref={box} collapsable={false}>
      {children}
      {to === null ? null : <StyleCSecondTap key={to} />}
    </View>
  );
}

/** A mail handle whose presses are counted. `told`: its outcome for StyleCAnswer, new at each press, so that the same one given twice comes into sight twice. */
export function useToldEachTime<Mail extends { state: string; open: () => Promise<void>; copy: () => Promise<void> }>(mail: Mail) {
  const [presses, setPresses] = useState(0);
  const counted = (act: () => Promise<void>) => () => { setPresses((n) => n + 1); return act(); };
  return { ...mail, open: counted(mail.open), copy: counted(mail.copy), told: mail.state === 'idle' ? null : `${mail.state} ${presses}` };
}

/** A button on a cream card stands 12 pt under its words (C_export); the words themselves 8 pt apart. */
const OnEdgeCard = createContext(false);
/** The scheme's cream card with a forest edge (owner 203-D40), where the frames draw a pale green one; `gold` for what went wrong. Its icon only decorates. */
export function StyleCEdgeCard({ edge = 'forest', icon, style, children, ...view }: ViewProps & { edge?: 'forest' | 'gold'; icon?: IconName }) {
  return (
    <View {...view} style={[schemeCard, s.edge, edge === 'gold' && { borderLeftColor: gold[500] }, style]}>
      {icon ? <View style={s.edgeIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Ionicons name={icon} size={22} color={colors.forest} /></View> : null}
      <View style={[s.fill, s.edgeWords]}><OnEdgeCard.Provider value>{children}</OnEdgeCard.Provider></View>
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

/** The page's buttons: one filled in forest (ink for a deletion, C_delete_auth), a second one outlined, a quiet one underlined. `tap` false: the phone gives no tap. */
export function StyleCButton({ label, look = 'forest', icon, busy = false, disabled = false, tap = true, ...press }: Omit<HapticPressableProps, 'style' | 'children' | 'disabled'> & {
  label: string; look?: 'forest' | 'ink' | 'outline' | 'inkOutline' | 'link'; icon?: IconName; busy?: boolean; disabled?: boolean; tap?: boolean;
}) {
  const sc = useTheme().semanticColors;
  const under = useContext(OnEdgeCard) && look !== 'link' && s.underWords;
  const Press = tap ? HapticPressable : Pressable;
  const own = look === 'ink' || look === 'inkOutline' ? sc.textPrimary : sc.accentText;
  const filled = look === 'forest' || look === 'ink';
  const words = disabled ? sc.textOnDisabled : filled ? sc.textOnAccent : own;
  const box = look === 'link' ? s.link : [s.button, under, filled ? { backgroundColor: disabled ? sc.disabledBg : own } : { borderWidth: 1, borderColor: disabled ? sc.border : own }];
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} {...press} disabled={disabled || busy} accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }: { pressed: boolean }) => [box, !tap && pressed && s.pressed]}>
      {busy ? <ActivityIndicator color={words} /> : (
        <>
          {icon ? <Ionicons name={icon} size={20} color={words} /> : null}
          <Text maxFontSizeMultiplier={1.6} style={[s.label, look === 'link' && s.underline, { color: words }]}>{label}</Text>
        </>
      )}
    </Press>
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
  underWords: { marginTop: 4 },
  pressed: { opacity: 0.6 },
  link: { alignSelf: 'center', minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 12 },
  label: { ...typography.bodyMd, lineHeight: 22, flexShrink: 1, textAlign: 'center' },
  underline: { textDecorationLine: 'underline' },
});
