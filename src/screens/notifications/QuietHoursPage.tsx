/**
 * QUIET-PICK (the owner's pick, style C, #DYN-E128): quiet hours as the sign on a hotel door. Off, its back says Come in; on,
 * it says Do not disturb with the two times, each a button that brings nine ready hours and, for any other, the phone's own
 * picker. This is how they look; what they do is useQuietHours. Drawn over Settings, without the tabs, like the coach's note.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import HapticPressable from '../../components/HapticPressable';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../theme/ThemeProvider';
import { brand, colors as palette, gold, layout, lightTokens, neutral, radius, shadows, spacing, typography } from '../../theme/tokens';
import { PrimaryButton, TextLink } from '../../ui/buttons/PrimaryButton';
import { useWindowInsets } from '../../ui/layout/ScreenArea';
import { PhonePicker } from '../../ui/pickers/PhonePicker';
import { timeWord, toWheels } from '../coach/calendar/pickHours';
import { GROUND } from './ground';
import type { QuietTime, useQuietHours } from './useQuietHours';

export const QUIET_HOURS_COPY = {
  title: 'Quiet hours',
  off: 'Quiet hours are off',
  offText: 'Messages can ring at any hour.\nQuiet hours keep your phone silent.',
  onNight: 'Every night. Messages still arrive while your phone stays silent.',
  onDay: 'Every day. Messages still arrive while your phone stays silent.',
  rings: 'A reminder an hour before a session still rings.',
  tap: 'Tap a time to change it.',
  same: 'From and To are the same. Pick two different times.',
  noun: 'quiet hours',
};
const ENDS = { startTime: 'From', endTime: 'To' } as const;

const MINUTE_MS = 60_000;
const DAY_MINUTES = 1440;
/** The first of the nine ready hours of each end; the others follow every half hour. */
const READY_FROM = { startTime: 21 * 60, endTime: 5 * 60 };
const readyHours = (end: QuietTime) => Array.from({ length: 9 }, (_, i) => (READY_FROM[end] + i * 30) % DAY_MINUTES);

const SIGN = 252;
const SIGN_TURNS_MS = 260;
const LINE = 290; // the sentence under the sign breaks into two even lines
const HINT_LINE = 316; // the reminder fills the first small line, Tap a time begins the second
const SHORT = 800; // a lower window gives the door less room, so the button under it stays in sight
const DECOR = { pointerEvents: 'none', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/** "Starts in 19 minutes", "Ends in 5 hr 20 min": real time on this phone's clock, over midnight and a change of the clocks. */
export function untilWords(start: string, end: string, now: Date): string {
  const next = (at: string) => {
    const [h, m] = at.split(':').map(Number);
    const on = (day: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, h, m).getTime();
    return on(0) > now.getTime() ? on(0) : on(1);
  };
  const ends = next(end) < next(start);
  const left = Math.ceil((next(ends ? end : start) - now.getTime()) / MINUTE_MS);
  const [hours, minutes] = [Math.floor(left / 60), left % 60];
  const long = hours === 0 ? `${minutes} minute${minutes === 1 ? '' : 's'}` : `${hours} hr${minutes ? ` ${minutes} min` : ''}`;
  return `${ends ? 'Ends' : 'Starts'} in ${long}`;
}

/** Hours that touch the night: over midnight, from 6 PM on, or over by 9 AM. */
const atNight = (from: number, to: number) => from > to || from >= 18 * 60 || to <= 9 * 60;

/** Now, again at every full minute while the page is open. */
function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const next = setTimeout(() => setNow(new Date()), MINUTE_MS - (now.getTime() % MINUTE_MS));
    return () => clearTimeout(next);
  }, [now]);
  return now;
}

/** The row's picture in Settings: a small door with its sign. */
export function SmallDoor({ on }: { on: boolean }) {
  return (
    <View {...DECOR}>
      <Svg width={48} height={60} viewBox="0 0 48 60">
        <Rect width={48} height={60} rx={8} fill={GROUND} />
        <Rect x={11} y={9} width={26} height={42} rx={4} fill={on ? palette.bone : brand[500]} />
        <Circle cx={24} cy={19.5} r={5.5} fill={GROUND} />
        <Circle cx={24} cy={17} r={4.8} fill={gold[400]} />
        <Circle cx={24} cy={16.7} r={3} fill={gold[300]} />
        <Path d="M17 33H31M19.5 39H28.5" stroke={on ? GROUND : lightTokens.textOnAccent} strokeWidth={1.5} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

const Knob = () => (
  <View {...DECOR} style={styles.knob}>
    <Svg width={68} height={74} viewBox="0 0 68 74">
      <Ellipse cx={34} cy={41} rx={25} ry={25} fill={palette.ink} opacity={0.22} />
      <Circle cx={34} cy={34} r={25} fill={gold[700]} />
      <Circle cx={34} cy={33.4} r={24} fill={gold[400]} />
      <Circle cx={34} cy={32.5} r={16.5} fill={gold[300]} />
      <Path d="M23.5 28.5a12.5 12.5 0 0 1 9-7.2" stroke={gold[100]} strokeWidth={1.8} fill="none" strokeLinecap="round" />
    </Svg>
  </View>
);

/** The sign turns over when the hours go on or off; with Reduce Motion it is simply the other side. */
function Sign({ on, short, children }: { on: boolean; short: boolean; children: React.ReactNode }) {
  const still = useReducedMotion();
  const [turn] = useState(() => new Animated.Value(1));
  const was = useRef(on);
  useLayoutEffect(() => {
    if (was.current === on) return;
    was.current = on;
    if (still) return;
    turn.setValue(0);
    Animated.timing(turn, { toValue: 1, duration: SIGN_TURNS_MS, useNativeDriver: true }).start();
  }, [on, still, turn]);
  const scaleX = turn.interpolate({ inputRange: [0, 1], outputRange: [0.06, 1] });
  return (
    <Animated.View testID="quiet-hours-sign" style={[styles.paper, short && styles.paperShort, !on && styles.paperBack, { transform: [{ scaleX }] }]}>
      <View {...DECOR} style={[styles.frame, !on && styles.frameBack]} />
      <View {...DECOR} style={styles.hole} />
      {children}
    </Animated.View>
  );
}

/** The hours to pick from for one end. On an iPhone the wheels take their place; a Samsung's clock opens over them. */
function Hours({ end, quiet }: { end: QuietTime; quiet: ReturnType<typeof useQuietHours> }) {
  const { semanticColors: sc } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [other, setOther] = useState(false);
  const basis = { flexBasis: 98 * Math.min(Math.max(fontScale, 1), HOUR_MAX) };
  return (
    <View style={styles.hoursPage}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={HEAD_MAX} style={[styles.head, styles.hoursHead, { color: GROUND }]}>{ENDS[end]}</Text>
      {other && Platform.OS === 'ios' ? null : (
        <>
          <View style={styles.hours}>
            {readyHours(end).map((minute) => {
              const chosen = quiet.minute(end) === minute;
              return (
                <HapticPressable key={minute} onPress={() => quiet.pick(end, minute)} accessibilityRole="button" accessibilityLabel={timeWord(minute)}
                  accessibilityState={{ selected: chosen }} testID="quiet-hours-ready" containerStyle={[styles.hourBox, basis]}
                  style={[styles.hour, { borderColor: sc.border }, chosen && { backgroundColor: sc.accent, borderColor: sc.accent }]}>
                  <Text maxFontSizeMultiplier={HOUR_MAX} numberOfLines={1} style={[styles.hourWord, { color: chosen ? sc.textOnAccent : GROUND }]}>{timeWord(minute)}</Text>
                </HapticPressable>
              );
            })}
          </View>
          <TextLink label="Another time" tone="accent" onPress={() => setOther(true)} style={styles.other} labelStyle={styles.otherWord} testID="quiet-hours-other" />
        </>
      )}
      {other ? (
        <PhonePicker mode="time" value={toWheels(quiet.minute(end))} onPicked={(time) => quiet.turn(end, time)} onClose={quiet.close} testID="quiet-hours-wheels" />
      ) : null}
    </View>
  );
}

export function QuietHoursPage({ quiet, notice, onClose }: {
  quiet: ReturnType<typeof useQuietHours>;
  /** What to say of a save that failed. */
  notice: React.ReactNode;
  onClose: () => void;
}) {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation();
  const insets = useWindowInsets();
  const { height, fontScale } = useWindowDimensions();
  const short = height < SHORT;
  const still = useReducedMotion();
  const now = useMinute();
  // A tapped notification opens its page under this one: the door gives way.
  useEffect(() => navigation.addListener('blur', onClose), [navigation, onClose]);

  const time = (end: QuietTime) => (
    <HapticPressable onPress={() => quiet.toggle(end)} accessibilityRole="button" accessibilityLabel={`${ENDS[end]}, ${timeWord(quiet.minute(end))}`}
      accessibilityState={{ expanded: quiet.open === end }} testID={`quiet-hours-${ENDS[end].toLowerCase()}`}
      style={[styles.time, quiet.open === end && { backgroundColor: sc.surface.sage }]}>
      <View>
        <Text maxFontSizeMultiplier={TIME_MAX} numberOfLines={1} style={styles.timeWord}>{timeWord(quiet.minute(end))}</Text>
        {quiet.open === end ? null : <View style={styles.timeLine} />}
      </View>
    </HapticPressable>
  );
  const head = (words: string) => <Text accessibilityRole="header" maxFontSizeMultiplier={HEAD_MAX} style={[styles.head, { color: GROUND }]}>{words}</Text>;
  const wide = (line: number) => ({ maxWidth: line * Math.max(1, fontScale) });
  const text = (words: string) => <Text style={[styles.text, { color: palette.charcoal }, wide(LINE)]}>{words}</Text>;

  return (
    <Modal visible animationType={still ? 'none' : 'slide'} presentationStyle="fullScreen" statusBarTranslucent backdropColor={GROUND}
      onRequestClose={quiet.open ? quiet.close : onClose} testID="quiet-hours-page">
      <StatusBar style="light" />
      <View style={[styles.page, { paddingTop: insets.top }]}>
        <View style={styles.bar}>
          <HapticPressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Go back" testID="quiet-hours-back" containerStyle={styles.back} style={styles.backTap}>
            <Ionicons name="chevron-back" size={26} color={sc.textOnAccent} />
          </HapticPressable>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={styles.title}>{QUIET_HOURS_COPY.title}</Text>
        </View>
        <ScrollView bounces={false} overScrollMode="never" showsVerticalScrollIndicator={false} contentContainerStyle={styles.grow}>
          {/* A tap beside the hours puts them away. */}
          <Pressable accessible={false} onPress={quiet.open ? quiet.close : undefined} style={[styles.door, short && styles.doorShort]}>
            <View {...DECOR} style={styles.panel}><View style={styles.panelIn} /></View>
            <View>
              <Sign on={quiet.on} short={short}>
                {quiet.on ? (
                  <>
                    <Text maxFontSizeMultiplier={HEAD_MAX} style={styles.disturb}>{'Do not\ndisturb'}</Text>
                    <View style={styles.rule} />
                    {time('startTime')}
                    <Text style={[styles.to, { color: sc.textMuted }]}>to</Text>
                    {time('endTime')}
                  </>
                ) : (
                  <>
                    <Text allowFontScaling={false} style={styles.comeIn}>Come in</Text>
                    <View style={[styles.rule, styles.ruleBack]} />
                    <Text maxFontSizeMultiplier={HEAD_MAX} style={styles.anyHour}>at any hour</Text>
                  </>
                )}
              </Sign>
              <Knob />
            </View>
          </Pressable>
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.lg }]}>
            {quiet.open ? (
              <>
                <Pressable onPress={quiet.close} accessibilityRole="button" accessibilityLabel="Close" style={styles.grab} testID="quiet-hours-grab">
                  <View style={styles.grabBar} />
                </Pressable>
                <Hours key={quiet.open} end={quiet.open} quiet={quiet} />
                {notice}
              </>
            ) : (
              <>
                <View style={[styles.say, short && styles.sayShort]}>
                  {quiet.same ? text(QUIET_HOURS_COPY.same) : quiet.on ? (
                    <>
                      {head(untilWords(quiet.hours.startTime, quiet.hours.endTime, now))}
                      {text(atNight(quiet.minute('startTime'), quiet.minute('endTime')) ? QUIET_HOURS_COPY.onNight : QUIET_HOURS_COPY.onDay)}
                      <Text style={[styles.hint, { color: sc.textMuted }, wide(HINT_LINE)]}>{`${QUIET_HOURS_COPY.rings} ${QUIET_HOURS_COPY.tap}`}</Text>
                    </>
                  ) : (
                    <>
                      {head(QUIET_HOURS_COPY.off)}
                      {text(QUIET_HOURS_COPY.offText)}
                    </>
                  )}
                  {notice}
                </View>
                <PrimaryButton wrap label={quiet.on ? 'Turn off' : 'Turn on quiet hours'} tone={quiet.on ? 'outline' : 'forest'} onPress={() => quiet.flip(!quiet.on)}
                  style={quiet.on ? styles.turnOff : undefined} testID="quiet-hours-turn" />
              </>
            )}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

// How far the large letters grow: the sign keeps its size, what stands under it grows further.
const HEAD_MAX = 1.15;
const TIME_MAX = 1.1;
const HOUR_MAX = 1.6;

/** Cormorant with numbers that all stand on the line: an hour is read at a glance. */
const serif: TextStyle = { ...typography.display, letterSpacing: 0, fontVariant: ['lining-nums'] };
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: GROUND },
  bar: { height: 56, alignItems: 'center', justifyContent: 'center' },
  back: { position: 'absolute', left: spacing.sm, top: 6 },
  backTap: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  title: { ...typography.eyebrow, fontFamily: typography.micro.fontFamily, fontSize: 12, lineHeight: 18, letterSpacing: 2.2, color: gold[300] },
  grow: { flexGrow: 1 },
  door: { alignItems: 'center', paddingTop: spacing.lg, paddingBottom: 50, backgroundColor: GROUND },
  doorShort: { paddingTop: spacing.sm, paddingBottom: 40 },
  panel: { position: 'absolute', left: spacing.lg, right: spacing.lg, top: spacing.xs, bottom: 0, borderWidth: 1, borderBottomWidth: 0, borderColor: brand[600], borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  panelIn: { position: 'absolute', left: 6, right: 6, top: 6, bottom: 0, borderWidth: 1, borderBottomWidth: 0, borderColor: brand[600], borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  paper: { ...shadows.lg, width: SIGN, minHeight: 380, borderRadius: 20, backgroundColor: palette.bone, paddingTop: 88, paddingBottom: spacing.xl, paddingHorizontal: 18, justifyContent: 'center' },
  paperShort: { minHeight: 360, paddingTop: 84, paddingBottom: spacing.md },
  paperBack: { backgroundColor: brand[600] },
  frame: { position: 'absolute', left: 9, right: 9, top: 9, bottom: 9, borderWidth: 1, borderRadius: 12, borderColor: lightTokens.border },
  frameBack: { borderColor: brand[400] },
  // The hole shows the door behind the paper, so it has the door's color.
  hole: { position: 'absolute', top: 20, left: SIGN / 2 - 30, width: 60, height: 60, borderRadius: 30, backgroundColor: GROUND },
  knob: { position: 'absolute', top: 2, left: SIGN / 2 - 34 },
  // No letter here reaches under the line, so the two lines may stand close.
  disturb: { ...serif, fontSize: 46, lineHeight: 48, textAlign: 'center', color: GROUND },
  comeIn: { ...serif, fontSize: 60, lineHeight: 75, textAlign: 'center', color: lightTokens.textOnAccent },
  anyHour: { ...serif, fontSize: 34, lineHeight: 44, textAlign: 'center', color: lightTokens.textOnAccent },
  rule: { width: 36, height: 1, alignSelf: 'center', marginTop: spacing.lg, marginBottom: 10, backgroundColor: gold[400] },
  ruleBack: { marginTop: 10, marginBottom: 14 },
  time: { minHeight: 56, borderRadius: radius.input, alignItems: 'center', justifyContent: 'center' },
  timeWord: { ...serif, color: GROUND },
  timeLine: { position: 'absolute', bottom: 7, left: -2, right: -2, height: 1, backgroundColor: lightTokens.surface.forestBandLine },
  to: { ...typography.body, fontSize: 15, lineHeight: 20, letterSpacing: 0, textAlign: 'center' },
  sheet: { flexGrow: 1, marginTop: -radius.sheet, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: layout.gutter, backgroundColor: palette.bone },
  say: { flexGrow: 1, paddingTop: 26, paddingBottom: 20, gap: spacing.sm },
  sayShort: { paddingTop: 18, paddingBottom: spacing.sm + spacing.xs },
  head: { ...serif, fontSize: 32, lineHeight: 40, textAlign: 'center' },
  text: { ...typography.body, lineHeight: 25, letterSpacing: 0, textAlign: 'center', alignSelf: 'center' },
  hint: { ...typography.bodySmall, lineHeight: 20, textAlign: 'center', alignSelf: 'center', marginTop: spacing.xs },
  turnOff: { borderColor: brand[300] },
  grab: { position: 'absolute', zIndex: 1, top: 0, alignSelf: 'center', width: 88, height: layout.touchMin, alignItems: 'center', paddingTop: 9 },
  grabBar: { width: 40, height: 5, borderRadius: 3, backgroundColor: neutral[400] },
  hoursPage: { paddingTop: 18 },
  hoursHead: { fontSize: 30, lineHeight: 38, textAlign: 'left' },
  hours: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: 10 },
  hourBox: { flexGrow: 1 },
  hour: { minHeight: 50, borderWidth: 1, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center' },
  hourWord: { ...serif, fontSize: 23, lineHeight: 30 },
  other: { marginTop: spacing.xs, minHeight: 48, paddingHorizontal: 20 },
  otherWord: { ...typography.bodyMd, lineHeight: 24, textDecorationColor: lightTokens.surface.forestBandLine },
});
