/**
 * CHECKIN-C-M: the page the daily check-in stands on (planning/MOCKUP3/C8/style-c C_checkin, C_sent, C_loading, C_error).
 * The deep forest masthead of the Habits tab beside it (surface.masthead), with the coach's initial, "Daily check-in
 * for Sam" and the greeting; the paper overlaps it; Save is pinned at the foot and rises with the keyboard. The look only: the answers,
 * the reads and the save stay in HabitsScreen.
 */
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Keyboard, Platform, StyleSheet, Text, useWindowDimensions, View, type GestureResponderEvent, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type RefreshControlProps, type ScrollView, type TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavigationContext, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { readUserCacheSync } from '../../../lib/userCache';
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import HapticPressable from '../../../components/HapticPressable';
import { useCoachlessClient } from '../../../hooks/useCoachlessClient';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useMyCoaches } from '../../../hooks/useCalendar';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { colors, layout, lightTokens, radius, typography, type SemanticTokens } from '../../../theme/tokens';
import { Screen } from '../../../ui';
import { KeyboardAvoidingView } from '../../../ui/layout/KeyboardAvoidingView';
import { placeOnPage } from '../../../ui/layout/keepInView';
import { getGreeting } from '../../../utils/date';
import { firstNameFor, firstNameOrNull } from '../../../utils/userName';
import type { HabitsStyles } from './styles';
import { PaperPage, PlanMasthead } from '../mealplan/planStyleC';
import { RING_COPY } from './ring/ringModel';

/** The Habits masthead's roles; the same in both schemes. */
const mast = { ground: lightTokens.surface.masthead, ink: lightTokens.textOnAccent, muted: lightTokens.textOnMastheadMuted } as const;
/** The masthead's words and the two tabs grow with the phone's text size up to here; the answers grow without a limit. */
const MAST_SCALE = 1.3;
/** On the narrowest phones a little less, so "Good morning," stays on one line beside the coach's initial. */
const mastScale = (width: number) => (width < 360 ? 1.1 : MAST_SCALE);
/** How far in the phone's own bar starts its left button and ends its right one (react-native-screens: the same on both sides); the web bar goes to the edge. */
const barInset = (width: number) => (Platform.OS === 'web' ? 0 : Platform.OS === 'ios' && width >= 414 ? 20 : 16);

/** Back on the phone's bar, the same on both tabs: the sign of the phone it is on, on the page's left margin (C_checkin). */
export function BackArrow({ onBack, testID }: { onBack: () => void; testID: string }) {
  const { width } = useWindowDimensions();
  // With the sign, its own empty space at its left, so the drawn arrow stands on the margin and not its box.
  const [sign, pad] = Platform.OS === 'android' ? (['arrow-back', 3] as const) : (['chevron-back', 7] as const);
  return (
    <HapticPressable
      intent="light" disableAnimation onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" testID={testID}
      style={({ pressed }) => [s.back, { marginLeft: layout.gutter - pad - barInset(width) }, pressed && s.pressed]}
    >
      <Ionicons name={sign} size={24} color={mast.ink} />
    </HapticPressable>
  );
}

/** The row of the two tabs at the right of the phone's bar, on the page's right margin: the same on both pages. */
export function BarTabs({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  return <View style={[s.tabs, { marginRight: layout.gutter - barInset(width) }]} accessibilityRole="tablist" testID="habits-bar-tabs">{children}</View>;
}

/** The Habits and Check-in tabs, as the Habits tab draws them on the same bar. `daily`: the longer label, under a title. */
function CheckInTabs({ onHabits, daily }: { onHabits: () => void; daily?: boolean }) {
  return (
    <BarTabs>
      <HapticPressable
        intent="light" disableAnimation onPress={onHabits} accessibilityRole="tab" accessibilityState={{ selected: false }} testID="habits-tab-habits"
        style={({ pressed }) => [s.tab, pressed && s.pressed]}
      >
        <Text style={[s.tabText, s.muted]} maxFontSizeMultiplier={MAST_SCALE}>{RING_COPY.habits}</Text>
      </HapticPressable>
      <View style={s.tab} accessible accessibilityRole="tab" accessibilityLabel="Daily check-in" accessibilityState={{ selected: true }} testID="habits-tab-checkin">
        <Text style={[s.tabText, s.light]} maxFontSizeMultiplier={MAST_SCALE}>{daily ? 'Daily check-in' : RING_COPY.checkIn}</Text>
        <View style={s.underline} />
      </View>
    </BarTabs>
  );
}

/**
 * The phone's own back bar in the masthead's green, as the Habits tab sets it. Going from tab to tab, the page that leaves
 * and the page that comes set it in one commit, so the bar never shows its bone colour between them.
 */
function ForestBar({ navigation, tabs, onHabits }: { navigation: NavigationProp<ParamListBase>; tabs: boolean; onHabits: () => void }) {
  const habits = useRef(onHabits);
  habits.current = onHabits;
  useLayoutEffect(() => {
    navigation.setOptions({
      headerStyle: { backgroundColor: mast.ground },
      headerTintColor: mast.ink,
      headerLeft: navigation.canGoBack?.() ? () => <BackArrow onBack={() => navigation.goBack()} testID="checkin-back" /> : undefined,
      headerRight: tabs ? () => <CheckInTabs onHabits={() => habits.current()} /> : undefined,
    });
    return () => navigation.setOptions({ headerStyle: { backgroundColor: colors.bone }, headerTintColor: colors.ink, headerLeft: undefined, headerRight: undefined });
  }, [navigation, tabs]);
  return null;
}

/**
 * The coach's first name, from the same read and by the same rule as the Habits, Progress and Train pages; none with no coach.
 * `waiting`: that read is still on its way for the first time, so the page keeps the name's place and does not move when it comes.
 */
function useCoachFirst(): { coach: string | null; waiting: boolean } {
  const user = useCurrentUser();
  const coachless = useCoachlessClient();
  const { data: coaches, isLoading } = useMyCoaches(!!user?.id && !coachless);
  if (coachless) return { coach: null, waiting: false };
  return { coach: firstNameOrNull(coaches?.find((c) => c.coach_id === user?.coach_id)?.name), waiting: isLoading };
}

/** A box a client writes in, the question it belongs to (what stands over it), and how far down in it the finger was. */
interface BoxInUse { box: RefObject<TextInput | null>; question?: RefObject<View | null>; tapped: number }
/** For what stands on the page: the coach's first name (null with no coach, or no name to say), the note's own box, and who has the keyboard. */
const OnPage = createContext<{ coach: string | null; note?: RefObject<TextInput | null>; touch?: (now: BoxInUse) => void; use?: (now: Omit<BoxInUse, 'tapped'>) => void; show?: (now: Omit<BoxInUse, 'tapped'>) => void }>({ coach: null });
export const useCheckInPage = () => useContext(OnPage);

/** What a box on this page needs to be brought over the keyboard. `question`: the part that is shown with it, if there is room. */
export function usePageBox(box: RefObject<TextInput | null> | undefined, question?: RefObject<View | null>) {
  const { touch, use } = useCheckInPage();
  return {
    ref: box,
    onPressIn: (e: GestureResponderEvent) => { if (box) touch?.({ box, question, tapped: e.nativeEvent.locationY }); },
    onFocus: () => { if (box) use?.({ box, question }); },
  };
}

/** The small line over the greeting: with the coach's name while that stands on one line, else without it. */
function useSmallLine(coach: string | null, daily: boolean) {
  const { width, fontScale } = useWindowDimensions();
  const what = daily ? 'Daily check-in' : 'Check-in';
  const full = coach ? `${what} for ${coach}` : null;
  const drawn = `${full}|${width}|${fontScale}`;
  const [tooLong, setTooLong] = useState<string | null>(null);
  const line = (typography.eyebrow.lineHeight ?? typography.eyebrow.fontSize * 1.4) * Math.min(fontScale, mastScale(width));
  const onLayout = (e: LayoutChangeEvent) => {
    if (e.nativeEvent.layout.height > line * 1.5) setTooLong(drawn);
  };
  return { words: full && tooLong !== drawn ? full : what, onLayout };
}

export interface CheckInPageProps {
  /** The tabs sit on the phone's back bar, beside the Habits tab's own; without it they sit on the masthead. */
  tabsOnBar: boolean;
  onHabits: () => void;
  refreshControl: React.ReactElement<RefreshControlProps>;
  /** Just after a save: the page shows its top, where it says so. */
  justSaved: boolean;
  /** CHECKIN-KEPT-M: it asks the daily four and nothing else; if not, its small line leaves out "Daily". */
  daily?: boolean;
  footer?: React.ReactNode;
  sc: SemanticTokens;
  children: React.ReactNode;
}

/** Over Save, as the drawing has it: who sees this. The server sends the coach every check-in while they coach the client. No name yet: its room. */
function CoachSees({ coach, sc }: { coach: string | null; sc: SemanticTokens }) {
  return (
    <View style={[s.sees, !coach && s.kept]} accessibilityElementsHidden={!coach} importantForAccessibility={coach ? 'auto' : 'no-hide-descendants'} testID="checkin-coach-sees">
      <MonogramBadge personId={readUserCacheSync()?.coach_id} name={coach ?? ''} tile={s.seesMark}>
        <View style={[s.seesMark, { backgroundColor: sc.accent }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text style={[s.seesInitial, { color: sc.textOnAccent }]} maxFontSizeMultiplier={1}>{coach?.charAt(0).toUpperCase()}</Text>
        </View>
      </MonogramBadge>
      <Text style={[s.seesText, { color: sc.textMuted }]}>{coach ? `${coach} sees check-ins` : '\u00A0'}</Text>
    </View>
  );
}

export function CheckInPage({ tabsOnBar, onHabits, refreshControl, justSaved, daily = true, footer, sc, children }: CheckInPageProps) {
  const navigation = useContext(NavigationContext) as NavigationProp<ParamListBase> | undefined;
  const onBar = tabsOnBar && !!navigation;
  const name = firstNameFor(useCurrentUser());
  const { coach, waiting } = useCoachFirst();
  const small = useSmallLine(coach, daily);
  const { width, height, fontScale } = useWindowDimensions();
  // Large text, or larger text on a short phone: the line ends the page, so what is pinned leaves room for the answers.
  const seesPinned = fontScale <= (height < 600 ? 1 : MAST_SCALE);
  const sees = (coach || waiting) && footer ? <CoachSees coach={coach} sc={sc} /> : null;

  // iPhone: React Native's keyboard view counts from its parent, so what stands above the page (the back bar, the offline
  // band) is measured and handed to it. Android's asks for its own place.
  const page = useRef<View>(null);
  const [above, setAbove] = useState(0);
  const place = useCallback(() => {
    if (Platform.OS === 'ios') page.current?.measure((_x, _y, _w, _h, _pageX, pageY) => setAbove(pageY || 0));
  }, []);
  // The note is the last box on the page: once its keyboard is up and the page has shortened, it stands over Save. In a note
  // longer than the room there, the line that was tapped does (iPhone itself stops at the end of the page). A question of the
  // coach's own (CHECKIN-KEPT-M) stands at the top with its words, or in a long answer the line that was tapped.
  const scroll = useRef<ScrollView>(null);
  const note = useRef<TextInput>(null);
  const inUse = useRef<BoxInUse>({ box: note, tapped: 0 });
  const area = useRef({ y: 0, room: 0, end: 0 }); // end: of the box in use, on the page
  const bring = useCallback(() => {
    const { box, question, tapped } = inUse.current;
    if (Platform.OS !== 'ios' || !box.current?.isFocused()) return; // Android brings it by itself; or it is a field on another page
    const at = placeOnPage(scroll.current, box.current);
    if (!at) { if (box === note) scroll.current?.scrollToEnd({ animated: false }); return; }
    area.current.end = at.top + at.height;
    const line = at.top + Math.min(tapped, at.height) - layout.touchMin;
    const from = question ? placeOnPage(scroll.current, question.current) : null;
    const whole = from && line + 2 * layout.touchMin - from.top <= area.current.room;
    scroll.current?.scrollTo({ y: whole ? from.top - 12 : line, animated: false });
  }, []);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', bring);
    return () => shown.remove();
  }, [bring]);
  const scrollArea = useMemo(() => ({
    onLayout: (e: LayoutChangeEvent) => { area.current.room = e.nativeEvent.layout.height; },
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { area.current.y = e.nativeEvent.contentOffset.y; },
    // A box that grows as it is typed in keeps its end in sight, if that is where the client was.
    onContentSizeChange: () => {
      const { box } = inUse.current;
      const at = Platform.OS === 'ios' && box.current?.isFocused() ? placeOnPage(scroll.current, box.current) : null;
      if (!at) return;
      const { y, room, end } = area.current;
      area.current.end = at.top + at.height;
      if (area.current.end > y + room && end > 0 && end <= y + room + 1) scroll.current?.scrollTo({ y: area.current.end - room, animated: false });
    },
  }), []);
  const boxes = useMemo(() => ({
    note,
    touch: (now: BoxInUse) => { inUse.current = now; },
    use: ({ box, question }: Omit<BoxInUse, 'tapped'>) => {
      if (inUse.current.box !== box) inUse.current = { box, question, tapped: 0 };
      if (Keyboard.isVisible()) bring(); // from one box to the next: the keyboard is up already and says nothing
    },
    // A box with a wrong answer takes the keyboard, and stands so that the line under it is in sight, also with no keyboard on the glass.
    show: (now: Omit<BoxInUse, 'tapped'>) => {
      inUse.current = { ...now, tapped: Infinity };
      now.box.current?.focus();
      bring();
    },
  }), [bring]);
  const still = useReducedMotion();
  useEffect(() => {
    if (!justSaved) return;
    inUse.current.box.current?.blur(); // on a short phone the keyboard would leave no room to see it
    scroll.current?.scrollTo({ y: 0, animated: !still });
  }, [justSaved, still]);

  return (
    <View ref={page} style={s.fill} onLayout={place}>
      {navigation ? <ForestBar navigation={navigation} tabs={onBar} onHabits={onHabits} /> : null}
      <KeyboardAvoidingView style={s.fill} keyboardVerticalOffset={above}>
        <Screen edges={[]} keyboardAware={false} testID="habits-screen" contentStyle={s.page} scrollRef={scroll} scrollArea={scrollArea} refreshControl={refreshControl} footer={footer ? <>{seesPinned ? sees : null}{footer}</> : undefined}>
          <PlanMasthead
            ground={mast.ground} foot="short" eyebrow={small.words} onEyebrowLayout={small.onLayout} title={name ? `${getGreeting()}, ${name}` : getGreeting()}
            titleStyle={s.title} maxScale={mastScale(width)} testID="checkin-masthead"
            leading={coach || waiting ? (
              <MonogramBadge personId={readUserCacheSync()?.coach_id} name={coach ?? ''} tile={s.avatar}>
                <View style={[s.avatar, !coach && s.kept]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="checkin-coach-initial">
                  <Text style={s.initial} maxFontSizeMultiplier={1}>{coach?.charAt(0).toUpperCase()}</Text>
                </View>
              </MonogramBadge>
            ) : undefined}
          >
            {onBar ? null : <CheckInTabs daily onHabits={onHabits} />}
          </PlanMasthead>
          <PaperPage bg={sc.bgPrimary} testID="checkin-paper"><OnPage.Provider value={{ coach, ...boxes }}>{children}</OnPage.Provider>{seesPinned ? null : sees}</PaperPage>
        </Screen>
      </KeyboardAvoidingView>
    </View>
  );
}

/** C_sent's look for today's saved lines: a forest tick beside the words, over the gold hairline. */
export function CheckInSaved({ children, live, styles, sc }: { children: string; live?: boolean; styles: HabitsStyles; sc: SemanticTokens }) {
  return (
    <View style={styles.saved}>
      <View style={styles.savedRow} accessibilityLiveRegion={live ? 'polite' : undefined}>
        <View style={styles.savedMark}><Ionicons name="checkmark" size={24} color={sc.textOnAccent} /></View>
        <Text style={styles.savedText}>{children}</Text>
      </View>
    </View>
  );
}

/** C_loading: still blocks in the page's own shape (two rows of answers, the hours box, the note); nothing moves. */
export function CheckInLoading({ sc }: { sc: SemanticTokens }) {
  const fill = { backgroundColor: sc.data.trackLight };
  return (
    <View accessible accessibilityLabel="Loading check-in" testID="checkin-loading" style={s.bones}>
      {[[58, 48, 54, 56, 56], [92, 52, 72, 54, 88]].map((widths, i) => (
        <View key={i} style={s.boneSection}>
          <View style={[s.boneLine, fill]} />
          <View style={s.boneRow}>{widths.map((width, j) => <View key={j} style={[s.boneChip, { width }, fill]} />)}</View>
        </View>
      ))}
      <View style={s.boneSection}><View style={[s.boneLine, fill]} /><View style={[s.boneBox, fill]} /></View>
    </View>
  );
}

/** C_error: what did not load, in words beside a quiet mark, over the outlined Try again. */
export function CheckInError({ message, onRetry, retrying, sc }: { message: string; onRetry: () => void; retrying: boolean; sc: SemanticTokens }) {
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" testID="checkin-error" style={s.error}>
      <View style={s.errorRow}>
        <Ionicons name="alert-circle-outline" size={24} color={sc.textPrimary} />
        <Text style={[s.errorText, { color: sc.textPrimary }]}>{message}</Text>
      </View>
      <HapticPressable
        intent="light" disableAnimation onPress={onRetry} disabled={retrying} accessibilityRole="button" accessibilityLabel="Try again" accessibilityState={{ disabled: retrying }} testID="checkin-error-retry"
        style={({ pressed }) => [s.outlined, { borderColor: sc.accentText, opacity: retrying ? 0.5 : pressed ? 0.6 : 1 }]}
      >
        <Text style={[s.outlinedText, { color: sc.accentText }]} maxFontSizeMultiplier={1.6}>Try again</Text>
      </HapticPressable>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  page: { paddingHorizontal: 0, paddingBottom: 0 },
  light: { color: mast.ink },
  muted: { color: mast.muted },
  pressed: { opacity: 0.7 },
  kept: { opacity: 0 },
  back: { width: layout.touchMin, height: layout.touchMin, justifyContent: 'center' },
  sees: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 12 },
  seesMark: { width: 20, height: 20, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  seesInitial: { ...typography.h2, fontSize: 13, lineHeight: 18, letterSpacing: 0 },
  seesText: { ...typography.bodySmall, flexShrink: 1 },
  tabs: { flexDirection: 'row', gap: 20 },
  tab: { minHeight: layout.touchMin, justifyContent: 'center' },
  tabText: { ...typography.bodyMd },
  underline: { height: 3, borderRadius: radius.chip, backgroundColor: lightTokens.data.leaf },
  title: { ...typography.h1, letterSpacing: 0, color: mast.ink },
  avatar: { width: 40, height: 40, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', backgroundColor: mast.ink },
  initial: { ...typography.h2, fontSize: 22, lineHeight: 28, letterSpacing: 0, color: colors.ink },
  bones: { gap: 24 },
  boneSection: { gap: 12 },
  boneLine: { height: 20, width: '52%', borderRadius: radius.control },
  boneRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  boneChip: { height: layout.touchMin, borderRadius: radius.button },
  boneBox: { height: 56, borderRadius: radius.input },
  error: { gap: 16 },
  errorRow: { flexDirection: 'row', gap: 12 },
  errorText: { ...typography.body, flex: 1 },
  outlined: { minHeight: layout.buttonHeight, borderRadius: radius.button, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: layout.gutter },
  outlinedText: { ...typography.bodyMd, lineHeight: 22 },
});
