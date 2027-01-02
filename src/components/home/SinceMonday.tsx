/**
 * SinceMonday — the first day back after a week away (SINCE-MONDAY). Over Home's one button: since when, and that there is
 * nothing to make up; under it, each only when it is true, that the coach wrote and the next workout to come. It never
 * says or counts what was missed. The next day Home is as ever, so there is nothing to close.
 * Only the last time Home was open is kept, on this phone and under the person's id; a sign-out takes it (clearAllStorage).
 */
import React, { useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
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
/** `at`: the last time Home was open. On a day back, `on`, also the day it was open before, `since`. */
interface Seen { at?: number; since?: string; on?: string }

function parse(kept: string | undefined): Seen {
  try {
    return (JSON.parse(kept ?? '{}') as Seen | null) ?? {};
  } catch {
    return {};
  }
}

/** The day Home was last open, all of the first day back after AWAY_DAYS or more; else null. */
export function useSince(userId: string | undefined, today: string): string | null {
  const [back, setBack] = useState<(Seen & { userId: string }) | null>(null);
  useEffect(() => {
    if (!userId) return undefined;
    let over = false;
    const look = async () => {
      if (AppState.currentState === 'background') return; // a push woke the app: nobody is here
      try {
        const was = parse(await prefsStorage.getStringAsync(homeSeenKey(userId)));
        const on = bucketDateLocal(); // now, and not the day of the last draw: the app may have been left open for the week
        const last = was.at ? bucketDateLocal(new Date(was.at)) : on;
        const since = was.on === on ? was.since : last <= addDays(on, -AWAY_DAYS) ? last : undefined;
        if (!over) setBack(since ? { userId, since, on } : null);
        await prefsStorage.set(homeSeenKey(userId), JSON.stringify({ at: Date.now(), ...(since ? { since, on } : null) }));
      } catch {
        // The phone's store did not answer: Home is as ever.
      }
    };
    void look();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void look(); });
    return () => {
      over = true;
      sub.remove();
    };
  }, [userId, today]);
  return back && back.userId === userId && back.on === today ? back.since ?? null : null;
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
