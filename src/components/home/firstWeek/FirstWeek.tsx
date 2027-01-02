/**
 * FIRST-WEEK-HOME: the heading over Home's one button in a client's first seven days, and that button while it asks for the
 * day's new thing. The marks count days, not what was done: nothing here says what was missed. With nothing new today, and
 * outside the week, Home's own button (`children`) stands as ever.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, typography } from '../../../theme/tokens';
import { PrimaryButton, TextLink } from '../../../ui';
import { QuietLoading } from '../../../ui/states/QuietStates';
import { TILE_PROMPT } from '../rings/homeTiles';
import { WEEK_DAYS, type WeekAsk } from './firstWeek';
import type { FirstWeek as Week } from './useFirstWeek';

const SAYS = {
  workout: 'Today, your workout.', meal: 'Today, one meal.', weight: 'Today, one weigh-in.', checkin: 'Today, a short check-in.',
  connect: 'Today, one connection.', habits: 'Today, one small habit.', done: "Today's step is done.",
} as const;

/** The button's words and the page it opens: the page of the tile it stands for (HomeTiles). */
const ASKS: Record<WeekAsk, { label: string; open: (to: NavigationProp<ParamListBase>) => void }> = {
  weight: { label: TILE_PROMPT.weight, open: (to) => to.navigate('Progress', { logWeightAt: Date.now() }) },
  checkin: { label: TILE_PROMPT.checkIn, open: (to) => to.navigate('Habits', { initialTab: 'checkin' }) },
  connect: { label: 'Connect sleep and steps', open: (to) => to.navigate('Connections') },
  habits: { label: 'Choose a habit', open: (to) => to.navigate('Habits') },
};

export default function FirstWeek({ week: { day, step, tile, notNow }, quiet, outline, children }: {
  week: Week;
  /** Another line stands over the button already (the physician's OK): the day's words give way. */
  quiet?: boolean;
  /** Something above asks first: the button is in outline, as Home's own is. */
  outline?: boolean;
  children: React.ReactNode;
}) {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  if (!day) return <>{children}</>;
  // While it is read the words have their line already, so nothing jumps when they come.
  const words = !step || quiet ? null : step === 'reading' ? ' ' : SAYS[step];
  const ask = tile && ASKS[tile];
  return (
    <>
      <View accessible accessibilityRole="header" accessibilityLabel={`Your first week, day ${day} of ${WEEK_DAYS}`} testID="home-week-heading">
        <View style={styles.row}>
          <Text style={[typography.eyebrow, { color: sc.textPrimary }]} maxFontSizeMultiplier={GROWS}>Your first week</Text>
          <Text style={[typography.eyebrow, { color: sc.textMuted }]} maxFontSizeMultiplier={GROWS}>{`Day ${day} of ${WEEK_DAYS}`}</Text>
        </View>
        <View style={styles.marks}>
          {Array.from({ length: WEEK_DAYS }, (_, i) => <View key={i} style={[styles.mark, { backgroundColor: i < day ? sc.accent : sc.border }]} />)}
        </View>
      </View>
      {words ? <Text testID="home-week-say" accessibilityLiveRegion="polite" style={[styles.say, { color: sc.textPrimary }]} maxFontSizeMultiplier={GROWS}>{words}</Text> : null}
      <View style={words ? styles.button : styles.alone}>
        {step === 'reading' ? <QuietLoading label="Loading" rows={1} testID="home-week-reading" /> : ask ? (
          <>
            <PrimaryButton label={ask.label} wrap onPress={() => ask.open(navigation)} tone={outline ? 'outline' : 'forest'} testID="home-week-cta" />
            <TextLink label="Not now" onPress={notNow} hitSlop={REACH} style={styles.off} testID="home-week-off" />
          </>
        ) : children}
      </View>
    </>
  );
}

/** As far as the numbers of the tiles, so that the whole button stays over the tab bar at the largest letters. */
const GROWS = 1.3;
/** The finger's reach past "Not now": nothing on the upper side, toward the button. */
const REACH = { top: 0, bottom: 8, left: 8, right: 8 };

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, rowGap: 4 },
  marks: { flexDirection: 'row', gap: 6, marginTop: 12 },
  mark: { flex: 1, height: 3, borderRadius: radius.chip },
  say: { ...typography.h2, marginTop: 16 },
  button: { marginTop: 14 },
  alone: { marginTop: 18 }, // straight under the marks
  off: { marginTop: 3, marginBottom: -11 }, // as "I have the OK" stands under the workout's button
});
