/**
 * C4 Style C parts for booking and the session page (BOOK-C-M; planning/MOCKUP3/C4/style-c, C_book to C_missed).
 * The masthead and the paper are the food pages' own (planStyleC); this file adds the gold-edged card, the day line,
 * the time buttons, the icon rows and the sheet those frames draw. Gold is a rule, an edge or a ring, never text.
 * These parts hold no words: every string comes from the screen.
 */
import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, gold, layout, lightTokens, radius, spacing, typography } from '../../../theme/tokens';
import { Screen } from '../../../ui';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { StyleCCheck, StyleCThumb } from '../../../ui/layout/StyleCPage';
import { MastLine, PaperPage, PlanMasthead, mast, planStyleC, useCoachItalic } from '../mealplan/planStyleC';

/**
 * The green of booking and the session page, for the Back bar, the status bar and the masthead: the Calendar's own.
 * This is the one line to change for the other green (surface.forestBand).
 */
const GROUND = lightTokens.surface.masthead;

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const HIDDEN = { importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true } as const;

/**
 * The stack's native Back bar in the masthead's green while this page is open; the stack's own colours come back when
 * the page (or the access gate around it) takes it away.
 */
function useForestBar(): void {
  const navigation = useContext(NavigationContext);
  useLayoutEffect(() => {
    if (!navigation) return undefined;
    navigation.setOptions({ headerStyle: { backgroundColor: GROUND }, headerTintColor: mast.ink });
    return () => navigation.setOptions({ headerStyle: { backgroundColor: colors.bone }, headerTintColor: colors.ink });
  }, [navigation]);
}

interface PageProps {
  title: string;
  eyebrow?: string;
  /** Under the title: a MastNote or the status. */
  under?: React.ReactNode;
  /**
   * C_booked: this mark in a gold ring over a centred title. Such a page takes the place of the one before it: give it a
   * `key` of its own, so it opens at its top; a screen reader starts at its title.
   */
  ring?: IconName;
  /** Nothing to name yet: still bones in place of the title. */
  bones?: boolean;
  /** Pinned under the page. */
  footer?: React.ReactNode;
  testID: string;
  children: React.ReactNode;
}

/** One page: forest masthead, paper, pinned footer. The stack's bar owns the top inset and the tab bar the bottom. */
export function CalendarPage({ title, eyebrow, under, ring, bones, footer, testID, children }: PageProps) {
  const { semanticColors: sc } = useTheme();
  useForestBar();
  const titleRef = useRef<Text>(null);
  const done = !!ring;
  useEffect(() => {
    if (done && Platform.OS !== 'web' && titleRef.current) AccessibilityInfo.sendAccessibilityEvent(titleRef.current, 'focus');
  }, [done]);
  return (
    // keyboardAware off: no field here, and a footer that comes and goes must not remount (and rewind) the page.
    <Screen edges={[]} footer={footer} keyboardAware={false} contentStyle={s.bare} testID={testID}>
      <PlanMasthead
        testID="calendar-masthead"
        ground={GROUND}
        eyebrow={eyebrow}
        title={title}
        bones={bones}
        above={ring ? (
          <View style={s.ring} testID="calendar-ring" {...HIDDEN}><Ionicons name={ring} size={38} color={mast.ink} /></View>
        ) : undefined}
        titleStyle={ring ? [s.title, s.titleCentred] : s.title}
        maxScale={1.6}
        titleRef={titleRef}
      >
        {under}
      </PlanMasthead>
      <PaperPage bg={sc.bgPrimary} testID="calendar-paper">{children}</PaperPage>
    </Screen>
  );
}

/** Small text's line: a mark beside it stays level with the first line at every text size. */
const LINE_HEIGHT = typography.bodySmall.lineHeight;

/** The masthead's small line. */
export function MastNote({ text, testID }: { text: string; testID?: string }) {
  return <MastLine muted testID={testID}>{text}</MastLine>;
}

/** C_session: the status on the green, its dot gold when confirmed, a ring otherwise. */
export function MastStatus({ text, confirmed, testID }: { text: string; confirmed: boolean; testID?: string }) {
  const { fontScale } = useWindowDimensions();
  return (
    <View style={s.status}>
      <View style={[s.markBox, { height: LINE_HEIGHT * fontScale }]}>
        <View style={[s.dot, { borderColor: confirmed ? mast.rule : mast.muted }, confirmed && { backgroundColor: mast.rule }]} />
      </View>
      <MastLine testID={testID} style={s.statusText}>{text}</MastLine>
    </View>
  );
}

/** The drawings' card: a gold left edge, and a forest outline when it is the chosen one. */
export function GoldCard({ chosen, children, testID }: { chosen?: boolean; children: React.ReactNode; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={s.card} testID={testID}>
      <View style={s.edge} testID="gold-edge" />
      <View testID="gold-card-body" style={[s.cardBody, { backgroundColor: sc.bgSurface, borderColor: chosen ? sc.accent : sc.border, borderWidth: chosen ? 2 : StyleSheet.hairlineWidth }]}>
        {children}
      </View>
    </View>
  );
}

/** C_book: one session type. With onPress it is a choice; without, the one being booked. */
export function TypeCard({ title, note, words, hint, chosen, onPress, testID }: {
  title: string; note?: string; words?: string | null; hint?: string | null; chosen?: boolean; onPress?: () => void; testID?: string;
}) {
  const { semanticColors: sc } = useTheme();
  const italic = useCoachItalic();
  const card = (
    <GoldCard chosen={chosen} testID={testID}>
      <View style={s.cardHead}>
        <Text style={[s.cardTitle, s.grow, { color: sc.textPrimary }]} accessibilityRole={onPress ? undefined : 'header'}>{title}</Text>
        {chosen ? <View {...HIDDEN}><StyleCCheck checked /></View> : null}
      </View>
      {note ? <Text style={s.small} accessibilityLiveRegion="polite">{note}</Text> : null}
      {words ? <Text style={[s.words, italic]}>{words}</Text> : null}
    </GoldCard>
  );
  if (!onPress) return card;
  return (
    <HapticPressable disableAnimation onPress={onPress} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={hint ?? undefined} accessibilityState={{ disabled: false }}
      style={({ pressed }) => (pressed ? s.pressed : null)}>
      {card}
    </HapticPressable>
  );
}

/** C_booked: the time, the session, its day and the coach's clock, then the coach's words for it. */
export function BookedCard({ time, title, day, coachClock, words }: {
  time: string; title: string; day: string; coachClock: string | null; words?: string | null;
}) {
  const { semanticColors: sc } = useTheme();
  const italic = useCoachItalic();
  return (
    <GoldCard>
      <Text style={[s.bookedTime, { color: sc.accentText }]}>{time}</Text>
      <Text style={[s.cardTitle, { color: sc.textPrimary }]}>{title}</Text>
      <SmallLine text={day} />
      {coachClock ? <SmallLine text={coachClock} /> : null}
      {words ? <Text style={[s.words, italic]}>{words}</Text> : null}
    </GoldCard>
  );
}

/** C_book: the day in the italic serif with a thin line to the edge. */
export function DayLine({ label }: { label: string }) {
  const { semanticColors: sc } = useTheme();
  const italic = useCoachItalic();
  return (
    <View style={s.dayRow}>
      <Text style={[s.dayLabel, italic]} accessibilityRole="header">{label}</Text>
      <View style={[s.dayRule, { backgroundColor: sc.border }]} />
    </View>
  );
}

/** Look of one open time; the screen keeps the button itself. Three fit a row at 320, 360 and 390. */
export function useTimeLook(): (chosen: boolean) => { box: object; text: object } {
  const { semanticColors: sc } = useTheme();
  const { width } = useWindowDimensions();
  const minWidth = Math.min(92, Math.floor((width - 2 * layout.gutter - 2 * spacing.sm) / 3));
  return (chosen) => ({
    box: StyleSheet.flatten([s.time, { minWidth, borderColor: sc.accent, backgroundColor: chosen ? sc.accent : sc.bgSurface }]),
    text: StyleSheet.flatten([s.timeText, { color: chosen ? sc.textOnAccent : sc.accentText }]),
  });
}

/** C_confirm's sheet, pinned under the times: gold top line, rounded corners; it scrolls itself when the text is very large. */
export function ConfirmSheet({ children, testID }: { children: React.ReactNode; testID?: string }) {
  const { semanticColors: sc } = useTheme();
  const { height } = useWindowDimensions();
  return (
    <View style={[s.sheet, { backgroundColor: sc.bgSurface }]} testID={testID}>
      <ScrollView style={{ maxHeight: height * 0.6 }} contentContainerStyle={s.sheetBody} alwaysBounceVertical={false}>{children}</ScrollView>
    </View>
  );
}

/** Two taps up to 300 ms apart are one double tap to a phone; the rest is for the finger to lift. Less than it takes to read and aim. */
const SECOND_TAP_MS = 400;

/**
 * Over a button that has just come up where the finger is. What counts is where a finger comes down: on this cover, the
 * press is not the button's, however long it is held. Nothing is drawn, and a screen reader does not meet it.
 */
export function SecondTapCover() {
  const [there, setThere] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setThere(false), SECOND_TAP_MS);
    return () => clearTimeout(timer);
  }, []);
  return there ? <View style={s.cover} onStartShouldSetResponder={() => true} {...HIDDEN} /> : null;
}

/** A letterspaced head over a part of the page. */
export function PartHead({ text, first }: { text: string; first?: boolean }) {
  return <Text style={[planStyleC.stopEyebrow, s.partHead, first && s.partFirst]} accessibilityRole="header">{text}</Text>;
}

/** Day and time, large, as the drawings set them. `cap` holds their growth on the sheet, so its button stays in view. */
export function DayAndTime({ day, time, timeTestID, cap }: { day: string; time: string; timeTestID?: string; cap?: number }) {
  const { semanticColors: sc } = useTheme();
  return (
    <>
      <Text maxFontSizeMultiplier={cap} style={[s.day, { color: sc.textPrimary }]}>{day}</Text>
      <Text maxFontSizeMultiplier={cap} style={[s.range, { color: sc.textPrimary }]} testID={timeTestID}>{time}</Text>
    </>
  );
}

/** A small line, with a line icon before it when the drawing has one; `strong`: the head of its box. Read out when it changes, as before. */
export function SmallLine({ text, icon, testID, cap, strong }: { text: string; icon?: IconName; testID?: string; cap?: number; strong?: boolean }) {
  const { semanticColors: sc } = useTheme();
  const { fontScale } = useWindowDimensions();
  const line = <Text maxFontSizeMultiplier={cap} style={[s.small, strong && [s.strong, { color: sc.textPrimary }], icon ? s.grow : null]} testID={testID} accessibilityLiveRegion="polite">{text}</Text>;
  if (!icon) return line;
  return (
    <View style={s.iconLine}>
      <View style={[s.markBox, s.lineIcon, { height: LINE_HEIGHT * fontScale }]} {...HIDDEN}><Ionicons name={icon} size={18} color={sc.accentText} testID="line-icon" /></View>
      {line}
    </View>
  );
}

/** C_locked, C_missed: a quiet warm box for something to know. */
export function NoteBox({ children, testID }: { children: React.ReactNode; testID?: string }) {
  return <View style={s.noteBox} testID={testID}>{children}</View>;
}

/** The answer to a pinned button, over it in the foot. A long one at large text scrolls in itself: the buttons stay in view. */
export function FootNote({ text, testID }: { text: string; testID?: string }) {
  const { height } = useWindowDimensions();
  return (
    <ScrollView style={{ flexGrow: 0, maxHeight: height * 0.4 }} alwaysBounceVertical={false} testID="calendar-foot-note">
      <NoteBox><SmallLine icon="information-circle-outline" text={text} testID={testID} /></NoteBox>
    </ScrollView>
  );
}

export function PageText({ children, centred, testID }: { children: React.ReactNode; centred?: boolean; testID?: string }) {
  return <Text style={[s.text, centred && s.centred]} testID={testID}>{children}</Text>;
}

/** C_error: the ring with the mark, then what failed in the serif. */
export function FailedNote({ message, testID }: { message: string; testID: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={s.middle} accessibilityRole="alert" accessibilityLiveRegion="polite" testID={testID}>
      <Ionicons name="alert-circle-outline" size={40} color={sc.accentText} {...HIDDEN} />
      <Text style={[s.failed, { color: sc.textPrimary }]}>{message}</Text>
    </View>
  );
}

/** Nothing to choose from: the food pages' line drawing over the sentence. */
export function QuietEmpty({ icon, text }: { icon: IconName; text: string }) {
  return <View style={s.empty}><StyleCThumb icon={icon} size={88} /><PageText centred>{text}</PageText></View>;
}

/** Every action beside the one filled button: outlined, or an underlined line of text. */
export function SideAction({ label, onPress, kind = 'outline', icon, disabled, testID }: {
  label: string; onPress: () => void; kind?: 'outline' | 'link'; icon?: IconName; disabled?: boolean; testID?: string;
}) {
  const { semanticColors: sc } = useTheme();
  const link = kind === 'link';
  return (
    <HapticPressable disableAnimation onPress={disabled ? undefined : onPress} disabled={disabled}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} testID={testID}
      style={({ pressed }) => [link ? s.link : [s.outline, { borderColor: sc.accent }], disabled ? s.off : pressed ? s.pressed : null]}>
      {icon ? <Ionicons name={icon} size={20} color={sc.accentText} {...HIDDEN} /> : null}
      <Text maxFontSizeMultiplier={1.8} style={[s.sideText, link && s.underlined, { color: sc.accentText }]}>{label}</Text>
    </HapticPressable>
  );
}

/** C_session: icon, words, chevron and a thin line; pressed as QuietRow is. */
export function ActionRow({ icon, label, onPress, chevron = true, accessibilityHint, testID }: {
  icon: IconName; label: string; onPress: () => void; chevron?: boolean; accessibilityHint?: string; testID?: string;
}) {
  const { semanticColors: sc } = useTheme();
  return (
    <Pressable onPress={() => { void HapticService.selection(); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
      accessibilityHint={accessibilityHint} testID={testID}
      style={({ pressed }) => [s.row, { borderBottomColor: sc.border }, pressed ? s.pressed : null]}>
      <Ionicons name={icon} size={22} color={sc.accentText} testID="row-icon" {...HIDDEN} />
      <Text style={[s.rowText, { color: sc.textPrimary }]}>{label}</Text>
      {chevron ? <Ionicons name="chevron-forward" size={18} color={sc.textPrimary} {...HIDDEN} /> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  bare: { paddingHorizontal: 0, paddingBottom: 0 },
  title: { ...typography.h1, letterSpacing: 0.2 },
  titleCentred: { fontSize: 40, lineHeight: 50, textAlign: 'center' },
  ring: { width: 84, height: 84, borderRadius: radius.chip, borderWidth: 2, borderColor: mast.rule, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  status: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: radius.chip, borderWidth: 1.5 },
  markBox: { justifyContent: 'center' },
  statusText: { flex: 1, marginTop: 0, lineHeight: LINE_HEIGHT, fontFamily: 'Inter_500Medium', fontWeight: '500' },
  card: { flexDirection: 'row', marginBottom: spacing.md },
  edge: { width: 3, backgroundColor: gold[500] },
  cardBody: { flex: 1, minWidth: 0, borderTopRightRadius: radius.card, borderBottomRightRadius: radius.card, paddingHorizontal: 14, paddingVertical: 14 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  cardTitle: { ...typography.h2, lineHeight: 30, letterSpacing: 0 },
  grow: { flex: 1, minWidth: 0 },
  bookedTime: { ...typography.bodyMd, lineHeight: 22, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  words: { ...typography.h2, fontSize: 19, lineHeight: 25, letterSpacing: 0, color: colors.graphite, marginTop: spacing.sm },
  small: { ...typography.bodySmall, color: colors.graphite, marginTop: spacing.xs },
  strong: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: typography.bodyMd.fontSize },
  text: { ...typography.body, color: colors.graphite },
  centred: { textAlign: 'center' },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.lg, marginBottom: 10 },
  dayLabel: { ...typography.h2, fontSize: 19, lineHeight: 25, letterSpacing: 0, color: colors.graphite, flexShrink: 1 },
  dayRule: { flex: 1, minWidth: spacing.lg, height: StyleSheet.hairlineWidth },
  time: { minHeight: 44, borderWidth: 1, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  timeText: { ...typography.bodySmall, fontFamily: 'Inter_600SemiBold', fontWeight: '600', lineHeight: 20, fontVariant: ['tabular-nums'], textAlign: 'center' },
  // Screen's footer sits on the 24 gutter with 12 above and 24 below: the sheet runs to the edges.
  sheet: { marginHorizontal: -layout.gutter, marginTop: -layout.footerTopGap, marginBottom: -layout.gutter, borderTopWidth: 3, borderTopColor: gold[500], borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'hidden' },
  sheetBody: { paddingHorizontal: layout.gutter, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  partHead: { color: colors.graphite, marginTop: spacing.xl, marginBottom: spacing.sm },
  partFirst: { marginTop: spacing.xs },
  day: { ...typography.h1, fontSize: 30, lineHeight: 38, letterSpacing: 0 },
  range: { ...typography.h2, lineHeight: 30, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  iconLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: spacing.sm },
  lineIcon: { marginTop: spacing.xs },
  noteBox: { backgroundColor: colors.cream, borderColor: gold.border, borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14, paddingTop: 2, paddingBottom: 14, marginBottom: spacing.sm },
  middle: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, paddingVertical: spacing['3xl'] },
  failed: { ...typography.h2, fontSize: 22, lineHeight: 29, letterSpacing: 0, textAlign: 'center' },
  empty: { alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.xl },
  outline: { alignSelf: 'stretch', flexDirection: 'row', gap: 10, minHeight: layout.buttonHeight, borderWidth: 1, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  link: { alignSelf: 'center', flexDirection: 'row', gap: 10, minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs },
  sideText: { ...typography.bodyMd, lineHeight: 22, letterSpacing: 0, textAlign: 'center', flexShrink: 1 },
  underlined: { textDecorationLine: 'underline' },
  off: { opacity: 0.5 },
  pressed: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: layout.rowMinHeight, paddingVertical: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth },
  rowText: { ...typography.bodyMd, lineHeight: 22, flex: 1 },
});
