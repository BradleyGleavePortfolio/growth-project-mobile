/**
 * SinceMonday — the first visit after a week away (SINCE-MONDAY). Over Home's one button: since when, and that there is
 * nothing to make up; under it, each only when it is true, that the coach wrote and the next workout to come. It never
 * says or counts what was missed. Once Home or the app was left, Home is as ever, so there is nothing to close.
 * Only the last time Home was open is kept, on this phone and under the person's id; a sign-out takes it (clearAllStorage).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useDunning } from '../../entitlements/dunning/DunningLockoutProvider';
import { useEntitlement } from '../../entitlements/EntitlementProvider';
import { TRAIN_COPY } from '../../screens/client/train/TrainToday';
import { homeDateLine } from '../../screens/client/homeDate';
import { prefsStorage } from '../../storage/mmkv';
import { useTheme } from '../../theme/ThemeProvider';
import { typography } from '../../theme/tokens';
import { QuietOverline, QuietRow } from '../../ui';
import { addDays, bucketDateLocal } from '../../utils/date';
import { assignmentPlanName } from '../../utils/workout/assignmentPrescription';
import { dayPlan } from '../../utils/workout/nextAssignment';
import { drawnPlanName } from '../../utils/workout/planDisplayName';
import { assignmentDay, dayInWords, dayStart } from '../../utils/workout/workoutDay';
import type { WorkoutsToday } from './rings/useWorkoutsToday';

const AWAY_DAYS = 7;
const homeSeenKey = (userId: string) => `home_seen:${userId}`;

/** The last time Home was open. */
function openedAt(kept: string | undefined): number | undefined {
  try {
    return (JSON.parse(kept ?? '{}') as { at?: number } | null)?.at;
  } catch {
    return undefined;
  }
}

/** The day Home was last open, for the one visit after AWAY_DAYS or more; else null. One thing at a time: null as well while
 *  Home asks for a step of its own about the plan, a failed payment or one that ended unpaid (DunningBanner), or "Renew now" (RenewalHome). */
export function useSince(userId: string | undefined): string | null {
  const [back, setBack] = useState<{ userId: string; since: string } | null>(null);
  const payment = useDunning()?.status;
  const { renewal } = useEntitlement();
  useEffect(() => {
    if (!userId) return undefined;
    let over = false;
    let here = false; // the same visit: an iPhone says 'active' again after a glance at its notifications
    const look = async () => {
      if (here || AppState.currentState === 'background') return; // a push woke the app: nobody is here
      here = true;
      try {
        const at = openedAt(await prefsStorage.getStringAsync(homeSeenKey(userId)));
        const last = at ? bucketDateLocal(new Date(at)) : null;
        if (!over && last && last <= addDays(bucketDateLocal(), -AWAY_DAYS)) setBack({ userId, since: last });
        await prefsStorage.set(homeSeenKey(userId), JSON.stringify({ at: Date.now() }));
      } catch {
        // The phone's store did not answer: Home is as ever.
      }
    };
    void look();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void look();
      if (state === 'background') {
        here = false;
        setBack(null);
      }
    });
    return () => {
      over = true;
      sub.remove();
    };
  }, [userId]);
  useFocusEffect(useCallback(() => () => setBack(null), [])); // Home was left, for the step or for anything else
  const asks = (payment?.enabled && (payment.state === 'past_due' || payment.ended_unpaid)) || (renewal?.state === 'ended' && renewal.bannerDue && renewal.coach);
  return back && back.userId === userId && !asks ? back.since : null;
}

/** Over the button. */
export function SinceMonday({ since }: { since: string }) {
  const { semanticColors: sc } = useTheme();
  const day = dayStart(since);
  return (
    <View style={styles.head} testID="since-monday">
      {day ? <QuietOverline>{`Since ${homeDateLine(day)}`}</QuietOverline> : null}
      {/* 36 pt at the most: with the phone's largest letters the button under it stays on the first page. */}
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={[typography.h2, { color: sc.textPrimary }]}>{'Nothing to make up.\nJust the next step.'}</Text>
    </View>
  );
}

/** Under the button. `wrote`: the coach whose messages wait. `named`: the button itself names the next workout. */
export function SinceRows({ today, wrote, named, workout }: {
  today: string; wrote: string | null; named: boolean; workout: Pick<WorkoutsToday, 'assignments' | 'unsent'>;
}) {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const open = (workout.assignments ?? []).filter((a) => !workout.unsent?.some((u) => u.assignmentId === a.id));
  const next = named ? null : dayPlan(open, today).next;
  if (!wrote && !next) return null;
  return (
    <View style={styles.rows}>
      {wrote ? <QuietRow label={`${wrote} wrote to you`} onPress={() => navigation.navigate('Messages')} testID="since-messages" /> : null}
      {next ? (
        <QuietRow testID="since-next" onPress={() => navigation.navigate('WorkoutAssignmentDetail', { assignmentId: next.id })}
          label={TRAIN_COPY.next(dayInWords(assignmentDay(next), today), drawnPlanName(assignmentPlanName(next)?.trim() || 'Workout', 'home'))} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { marginTop: 24 },
  rows: { marginTop: 8 },
});
