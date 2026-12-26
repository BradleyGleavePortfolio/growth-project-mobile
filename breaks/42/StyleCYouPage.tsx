/**
 * The pages behind You in Style C (SETTINGS-C-M, owner #ALM-E182; MOCKUP3/C9/style-c C_profile, C_app, C_coach on the
 * built You page's masthead): the deep forest top with Back, a serif title and one small line, then white cards of
 * one-line rows on the page colour. Built from StyleCPage.tsx (the masthead's drawing, its words) and workoutStyleC.tsx
 * (the status-bar band). A screen keeps its Screen wrapper:
 *
 *   <Screen edges={['top']} contentStyle={styleCYouContent} header={<StyleCYouBar onBack={back} />}>
 *     <StyleCYouMasthead title="Settings" line="Account, privacy and this phone" />
 *     <StyleCYouBody><StyleCSection title="Support"><StyleCGroup><StyleCRow label="Support" /></StyleCGroup></StyleCSection></StyleCYouBody>
 *   </Screen>
 *
 * Back stays put while the page scrolls, as ScreenTopBar did. These parts hold no words, data or navigation.
 */
import React, { useState } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/ThemeProvider';
import { colors, gold, layout, radius, typography, type SemanticTokens } from '../../src/theme/tokens';
import { MastheadBand } from '../../src/screens/client/workouts/workoutStyleC';
import { HapticService } from '../../src/ui/haptics/haptics.service';
import { QuietOverline as Overline } from '../../src/ui/sections/QuietSection';
import { useScreenInsets } from '../../src/ui/layout/Screen';
import { StyleCBackRow, StyleCMastheadView, StyleCMastText } from '../../src/ui/layout/StyleCPage';

/** The one place this family's green is chosen: surface.masthead, as You; surface.forestBand is Food's. */
const ground = (sc: SemanticTokens) => sc.surface.masthead;

/** Row words grow to twice their size; past that a long word would break by letters on a 320 pt phone. */
const GROWS = 2;
/** From here a row's value goes under its label. */
const STACKS = 1.5;
/** Page width over text size, in pt. Below it (320 wide at 130 percent, 390 at 200) the words get the room: a row's icon,
 *  which only decorates, leaves, and a wide control goes under its label. */
const ROOM = 260;

/** The pt a letter takes in Inter Medium at 16 pt, rounded up: an m is more than three times as wide as an i. */
const letterWidth = (c: string) => (/[mw@]/i.test(c) ? 15 : /[A-Z]/.test(c) ? 11.5 : /[ijltfr.,' ]/.test(c) ? 6 : 9.9);
/** The width words take on one line in Inter Medium at 16 pt, on the wide side. */
const lineWidth = (text: string) => Math.max(text.length * 8 + 10, [...text].reduce((sum, c) => sum + letterWidth(c), 0));
/** The same for the widest word of `text`: a line may turn at a space or a hyphen. */
const wordWidth = (text: string, scale: number) => Math.max(...text.split(/[\s-]/).map(lineWidth)) * scale;

/** What a row of this page has room for at the phone's width and text size. */
export function useRowRoom() {
  const { width, fontScale } = useWindowDimensions();
  const scale = Math.min(fontScale, GROWS);
  const roomy = width / fontScale >= ROOM;
  return {
    roomy,
    /** Whether a value has to go under its label, so that no word of either breaks by letters. `share`: the part of the row it may take. */
    under: (label: string, value: string, share: number, icon = false) => {
      const row = width - 2 * layout.gutter - 2 * 16;
      const most = share * row;
      const beside = Math.min(most, lineWidth(value) * scale);
      return fontScale >= STACKS || wordWidth(value, scale) > most || beside + 12 + wordWidth(label, scale) + (icon && roomy ? 40 : 0) > row;
    },
    /** An email address wider than its line gets break points nobody sees, after "@" and after a dot before it: without them
     *  it breaks by letters. The caller keeps the plain address as the spoken label. `letter`: pt a letter takes at 100 percent (8.5 at 16 pt).
     *  The line is the one beside a row's icon (`icon` false: the card's own). In a sentence a point that is not needed
     *  would turn an address that fits on the next line. */
    address: (text: string, letter: number, icon = true) => (/^\S+@\S+$/.test(text) && lineWidth(text) * (letter / 8.5) * scale > width - 2 * layout.gutter - 2 * 16 - (icon && roomy ? 40 : 0)
      ? text.replace(/@|\.(?=.*@)/g, '$&\u200B') : text),
  };
}

/** contentStyle of the screen's Screen: the masthead reaches both edges, the body brings the gutter. */
export const styleCYouContent: ViewStyle = { flexGrow: 1, paddingHorizontal: 0, paddingBottom: 0 };

/** Screen's header: Back (and one optional control) on the green, from the very top edge; the status bar turns light. */
export function StyleCYouBar({ onBack, backLabel, backTestID, trailing }: { onBack?: () => void; backLabel?: string; backTestID?: string; trailing?: React.ReactNode }) {
  const color = { backgroundColor: ground(useTheme().semanticColors) };
  const inset = useScreenInsets().top;
  return (
    <View style={[s.top, color]}>
      <MastheadBand color={color.backgroundColor} />
      {/* The inset itself, green while the page slides in and the band is not its own yet; no higher (the offline band). */}
      <View testID="you-bar-inset" style={[s.overTop, color, { height: inset }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no" />
      <StyleCBackRow onBack={onBack} backLabel={backLabel} backTestID={backTestID} trailing={trailing} />
    </View>
  );
}

/** The serif title and one small line on the green; scrolls with the page. `eyebrow` sits over the title, `mark` (a round initial) over both. */
export function StyleCYouMasthead({ title, line, eyebrow, mark, children }: {
  title: string; line?: React.ReactNode; eyebrow?: string; mark?: React.ReactNode; children?: React.ReactNode;
}) {
  const sc = useTheme().semanticColors;
  const color = { backgroundColor: ground(sc) };
  return (
    <View>
      {/* A pull or a bounce shows more green over the masthead, never the page. */}
      <View style={[s.pull, color]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no" />
      <StyleCMastheadView compact foot="round" title={title} style={color}
        above={<>{mark}{eyebrow ? <StyleCMastText kind="eyebrow" style={s.eyebrow}>{eyebrow}</StyleCMastText> : null}</>}>
        {line ? <StyleCMastText style={{ color: sc.textOnMastheadMuted }}>{line}</StyleCMastText> : null}
        {children}
      </StyleCMastheadView>
    </View>
  );
}

/** What sits on the page colour under the masthead: 24 pt margins, 16 pt between cards. */
export function StyleCYouBody({ children, style }: { children?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.body, style]}>{children}</View>;
}

/** A small-caps title over one card or more. `heading` false: a label that is no heading for a screen reader. `trailing`: a 44 pt link beside the title. */
export function StyleCSection({ title, heading = true, trailing, testID, children }: {
  title: React.ReactNode; heading?: boolean; trailing?: React.ReactNode; testID?: string; children?: React.ReactNode;
}) {
  const head = <Overline accessibilityRole={heading ? 'header' : undefined} style={[s.sectionTitle, trailing ? s.besideTitle : null]}>{title}</Overline>;
  return (
    <View testID={testID} style={s.section}>
      {trailing ? <View style={s.titleRow}>{head}{trailing}</View> : head}
      <View style={s.cards}>{children}</View>
    </View>
  );
}

/** The white card: every child is a row, with a hairline between two. A row that draws nothing adds no second line. */
export function StyleCGroup({ children, note, testID, style }: { children?: React.ReactNode; /** Small words under the last row. */ note?: string; testID?: string; style?: StyleProp<ViewStyle> }) {
  const sc = useTheme().semanticColors;
  const line = { backgroundColor: sc.surface.sageLine };
  return (
    <View testID={testID} style={[styleCCard(sc), s.clip, style]}>
      {React.Children.toArray(children).map((row, i) => (
        <View key={(React.isValidElement(row) && row.key) || i}>
          {row}
          {i > 0 ? <View style={[s.hairline, line]} pointerEvents="none" /> : null}
        </View>
      ))}
      {note ? <Text maxFontSizeMultiplier={GROWS} style={[s.detail, s.note]}>{note}</Text> : null}
    </View>
  );
}

export interface StyleCRowProps {
  label: string;
  /** Second, smaller line. */
  detail?: string;
  /** At the right (tabular numerals); under the label with large text. */
  value?: string;
  icon?: string;
  onPress?: () => void;
  /** A choice in a radio group: the drawn ring at the left, no chevron. */
  checked?: boolean;
  haptic?: 'selection' | 'softImpact';
  /** The action is on its way: a spinner for the chevron, and no second press. */
  busy?: boolean;
  /** A control at the right; it brings its own label. */
  trailing?: React.ReactNode;
  /** That control is wide (a stepper): it goes under the label when the words need the room. */
  wide?: boolean;
  accessibilityHint?: string;
  testID?: string;
}

/** A row's icon. It only decorates, so it leaves when the words need its room. */
export function StyleCRowIcon({ name, color, testID }: { name: string; color?: string; testID?: string }) {
  const sc = useTheme().semanticColors;
  if (!useRowRoom().roomy) return null;
  return <View testID={testID} style={styleCRow.icon}><Ionicons name={name as React.ComponentProps<typeof Ionicons>['name']} size={22} color={color ?? sc.accentText} /></View>;
}

/** The drawn ring of a single choice (C_profile): forest, with its dot, on the one that is chosen. */
export function StyleCRing({ on }: { on: boolean }) {
  const sc = useTheme().semanticColors;
  return <View style={[s.ring, { borderColor: on ? sc.accent : sc.textMuted }]}>{on ? <View style={[s.dot, { backgroundColor: sc.accent }]} /> : null}</View>;
}

/** One row of a card. It reads as QuietRow does: "label, detail, value". */
export function StyleCRow({ label, detail, value, icon, onPress, checked, haptic = 'selection', busy = false, trailing, wide = false, accessibilityHint, testID }: StyleCRowProps) {
  const sc = useTheme().semanticColors;
  const room = useRowRoom();
  const under = !!value && room.under(label, value, 0.6, !!icon);
  const stacks = wide && !room.roomy;
  const radio = checked !== undefined;
  const valueText = value ? <Text maxFontSizeMultiplier={GROWS} style={[s.value, under ? s.valueUnder : s.valueRight]}>{value}</Text> : null;
  const body = (
    <>
      
      {icon ? <StyleCRowIcon name={icon} /> : null}
      <View style={stacks ? null : s.words}>
        <Text maxFontSizeMultiplier={GROWS} style={[styleCRow.label, { color: sc.textPrimary }]}>{label}</Text>
        {detail ? <Text maxFontSizeMultiplier={GROWS} style={s.detail}>{room.address(detail, 7.5)}</Text> : null}
        {under ? valueText : null}
      </View>
      {under ? null : valueText}
      {trailing}
      {busy ? <ActivityIndicator size="small" color={sc.accent} />
        : onPress && !radio ? <Ionicons name="chevron-forward" size={20} color={sc.textMuted} /> : null}
    </>
  );
  const says = [label, detail, value].filter(Boolean).join(', ');
  if (!onPress) return <View testID={testID} style={[styleCRow.row, stacks && s.stacks]} {...(trailing ? null : { accessible: true, accessibilityLabel: says })}>{body}</View>;
  return (
    <Pressable testID={testID} disabled={busy} onPress={() => { void HapticService[haptic](); onPress(); }}
      accessibilityRole={radio ? 'radio' : 'button'} accessibilityLabel={says} accessibilityHint={accessibilityHint}
      accessibilityState={radio ? { checked } : undefined} style={({ pressed }) => [styleCRow.row, pressed && s.pressed]}>
      {body}
    </Pressable>
  );
}

/** A row with a switch: forest when on, the warm border colour when off (C_app). */
export function StyleCSwitchRow({ label, detail, icon, on, onChange }: { label: string; detail?: string; icon?: string; on: boolean; onChange: (on: boolean) => void }) {
  const sc = useTheme().semanticColors;
  return (
    <StyleCRow label={label} detail={detail} icon={icon} trailing={(
      <Switch accessibilityRole="switch" accessibilityLabel={label} accessibilityHint={detail} value={on} onValueChange={onChange}
        trackColor={{ false: sc.border, true: sc.accent }} thumbColor={sc.textOnAccent} ios_backgroundColor={sc.border} />
    )} />
  );
}

/** A warm line with the gold edge (C_error) for what went wrong, read out when it appears (politely, or as `role` alert). */
export function StyleCProblem({ children, role, live = role ? undefined : 'polite', testID }: { children: React.ReactNode; live?: 'polite' | 'assertive'; role?: 'alert'; testID?: string }) {
  const sc = useTheme().semanticColors;
  return (
    <View style={s.problem}>
      <Text testID={testID} accessibilityRole={role} accessibilityLiveRegion={live} style={[typography.bodySmall, { color: sc.textPrimary }]}>{children}</Text>
    </View>
  );
}

/** The white card itself, for one that holds words and a button and not rows. */
export function styleCCard(sc: SemanticTokens): ViewStyle {
  return { backgroundColor: sc.bgSurface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: sc.surface.sageLine };
}

/** A text field on the page or in a sheet: white, 12 pt corners. Its placeholder is graphite too. */
export function styleCField(sc: SemanticTokens): TextStyle {
  return {
    ...typography.body, lineHeight: 22, minHeight: 52, paddingHorizontal: 16, paddingVertical: 14, borderRadius: radius.input,
    borderWidth: 1, borderColor: sc.border, backgroundColor: sc.bgSurface, color: sc.textPrimary,
  };
}

/** That field as a control: the drawn forest edge at the left while it is in use (C_join, C_profile). */
export function StyleCInput({ style, onFocus, onBlur, ...rest }: TextInputProps) {
  const sc = useTheme().semanticColors;
  const [inUse, setInUse] = useState(false);
  return (
    <TextInput placeholderTextColor={colors.graphite} {...rest}
      onFocus={(e) => { setInUse(true); onFocus?.(e); }} onBlur={(e) => { setInUse(false); onBlur?.(e); }}
      style={[styleCField(sc), style, inUse ? [s.inUse, { borderLeftColor: sc.accent }] : null]} />
  );
}

/** A card row's own styles, for a row that is a button of its own kind. */
export const styleCRow = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: layout.rowMinHeight, paddingVertical: 14, paddingHorizontal: 16, gap: 12 },
  icon: { width: 28, alignItems: 'center' },
  label: { ...typography.bodyMd, lineHeight: 22 },
});

const s = StyleSheet.create({
  // C_app: the Back row starts at the status bar's lower edge, so it rises over Screen's own gap.
  // The chevron's own 7 pt of air stands outside the margin, so it lines up with the title (C_app).
  top: { marginTop: -layout.statusBarGap, paddingLeft: layout.gutter - 7, paddingRight: layout.gutter },
  overTop: { position: 'absolute', left: 0, right: 0, bottom: '100%' },
  pull: { position: 'absolute', left: 0, right: 0, bottom: '100%', height: 1000 },
  eyebrow: { marginTop: 0, marginBottom: 6 },
  body: { flexGrow: 1, paddingHorizontal: layout.gutter, paddingTop: 16, paddingBottom: layout.gutter, gap: 16 },
  section: { marginTop: 8 },
  sectionTitle: { marginLeft: 4, marginBottom: 10, color: colors.graphite },
  // The 44 pt link grows into the gap over the title, so the title stands where every other one does.
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: -14 },
  besideTitle: { flex: 1, marginBottom: 0 },
  cards: { gap: 16 },
  clip: { overflow: 'hidden' },
  hairline: { position: 'absolute', top: 0, left: 0, right: 0, height: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
  ring: { width: 22, height: 22, borderRadius: radius.chip, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 11, height: 11, borderRadius: radius.chip },
  words: { flex: 1, minWidth: 0 },
  stacks: { flexDirection: 'column', alignItems: 'flex-start' },
  detail: { ...typography.bodySmall, lineHeight: 20, marginTop: 2, color: colors.graphite },
  note: { marginTop: 0, paddingHorizontal: 16, paddingBottom: 16 },
  value: { ...typography.body, lineHeight: 22, color: colors.graphite, fontVariant: ['tabular-nums'] },
  valueRight: { flexShrink: 0, maxWidth: '60%', textAlign: 'right' },
  valueUnder: { marginTop: 2 },
  inUse: { borderLeftWidth: 3, paddingLeft: 14 },
  problem: { backgroundColor: colors.cream, borderLeftWidth: 3, borderLeftColor: gold[500], borderRadius: radius.button, paddingHorizontal: 16, paddingVertical: 12 },
});
