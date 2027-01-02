/**
 * THIRTY-DAYS: "Your first 30 days", for a client on a package whose coach switched it on. It counts workouts, days of food, the
 * average of each week and the numbers of two body scans, and has one next step. It promises nothing and names no verdict: the
 * coach's own words say what the plan says, and the coach decides.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import type { FirstDays, Scan } from '../../../api/firstDaysApi';
import { CountedLine, FirstDaysTop, FourNumbers, OpenPart, Part, Quiet, ScanTable, ThirtyDots, Under, WeekTable, usePull } from '../../../components/firstDays/FirstDaysParts';
import { averageTold, foodTold, saysRefunds, spanWords, weekName, workoutsTold } from '../../../components/firstDays/firstDaysWords';
import { useFirstDays } from '../../../components/firstDays/useFirstDays';
import { fastingTile } from '../../../components/home/rings/homeTiles';
import { useLatestFast } from '../../../components/home/rings/useLatestFast';
import { useMyCoachName } from '../../../hooks/useCommunity';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { openFood } from '../../../navigation/openFood';
import { useClientStore } from '../../../store/clientStore';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography } from '../../../theme/tokens';
import { PrimaryButton, Screen } from '../../../ui';
import { Skeleton } from '../../../ui/skeletons/Skeleton';
import { QuietError } from '../../../ui/states/QuietStates';
import { formatDate, getTodayString } from '../../../utils/date';
import { countsInDay } from '../../../utils/log/queuedDay';
import { mealToLog } from '../../../utils/log/foodTimeline';
import { YOUR_COACH, atStart, firstNameOrNull, messageCoachLabel } from '../../../utils/userName';

const TITLE = 'Your first 30 days';

export default function FirstDaysScreen() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const read = useFirstDays();
  const coachName = useMyCoachName(read.coachId).name;
  const page = read.data ?? null;
  const refresh = usePull(read.refetch);
  const head = page
    ? { eyebrow: TITLE, title: page.done ? 'All 30 days' : `Day ${page.day}`, beside: page.done ? undefined : `${page.of - page.day} to go`, line: page.done ? spanWords(page.from, page.to, true) : null }
    : { title: TITLE };
  return (
    <Screen edges={['bottom']} contentStyle={s.content} refreshControl={refresh} testID="first-days">
      <FirstDaysTop {...head} onBack={() => navigation.goBack()}>{page ? <ThirtyDots {...page} /> : null}</FirstDaysTop>
      {page ? <Page page={page} coachName={coachName} />
        : read.isError ? <QuietError message="Your first 30 days did not load. Check the connection and try again." onRetry={() => void read.refetch()} retrying={read.isFetching} testID="first-days-error" />
          : read.isSuccess ? <View style={s.closed}><Quiet>This page is not open for your plan now.</Quiet></View>
            : <View style={s.wait} accessible accessibilityLabel="Loading your first 30 days">{[54, 64, 64, 120].map((height, i) => <Skeleton key={i} width="100%" height={height} borderRadius={radius.button} />)}</View>}
    </Screen>
  );
}

function Page({ page, coachName }: { page: FirstDays; coachName: string | null }) {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const ink = { color: useTheme().semanticColors.textPrimary };
  const coach = firstNameOrNull(coachName) ?? YOUR_COACH;
  const [every, setEvery] = useState(false);
  const scan = (which: Scan) => navigation.navigate('FirstDaysScan', { which });
  const { loadDayData } = useClientStore();
  const userId = useCurrentUser()?.id;
  // The day itself, with its own foods, in Food.
  const addFoodOn = (day: string) => {
    if (userId) void loadDayData(userId, day);
    openFood(navigation);
  };
  const food = foodTold(page);
  const average = averageTold(page);
  const { shares, scans } = page;
  const seen = shares.workouts && shares.food && (!scans || shares.weight);
  return (
    <>
      <NextStep page={page} coachName={coachName} />
      {page.done ? <Text style={[typography.bodySmall, s.center, ink]}>{seen ? `${atStart(coach)} sees these numbers too. Talk them over.` : 'Talk them over.'}</Text> : null}
      <View style={s.parts}>
        <CountedLine title="Workouts" told={workoutsTold(page)} testID="first-days-workouts" />
        <CountedLine title="Days of food" told={food} testID="first-days-food">
          {food.add ? <Under label="Add food for that day" testID="first-days-add-food" onPress={() => addFoodOn(food.add as string)} /> : null}
        </CountedLine>
        {page.done ? <View style={s.table}><WeekTable page={page} /></View> : (
          <Part title="Your average a day" testID="first-days-average">
            {'says' in average ? <Text style={[typography.body, ink]}>{average.says}</Text> : every ? <WeekTable page={page} /> : (
              <>
                <Text style={[typography.body, ink]}>{weekName(average.week, true)}</Text>
                <FourNumbers week={average.week} />
                {page.weeks.filter((w) => w.food?.average).length > 1 ? <Under label="See every week" testID="first-days-every" onPress={() => setEvery(true)} /> : null}
              </>
            )}
          </Part>
        )}
        {!scans ? null : scans.first && scans.second ? (
          <Part title="Your body scans" testID="first-days-scan"><ScanTable scans={scans} onChange={scan} /></Part>
        ) : (
          <Part title="Your body scan" testID="first-days-scan">
            {scans.first ? <Text style={[typography.body, ink]}>{`First one: ${formatDate(scans.first.day, 'long')}.`}</Text>
              : <Text style={[typography.body, ink]}>{`It shows how much of your weight is fat and how much is not. Ask ${coach} where to get one.`}</Text>}
            {scans.first ? <Under label="Change these numbers" testID="first-days-scan-first" onPress={() => scan('first')} />
              : <Under label="I have my numbers" testID="first-days-scan-first" onPress={() => scan('first')} />}
            {page.today < scans.second_from ? (scans.first ? <Text style={[typography.body, ink]}>{`Next one: ${formatDate(scans.second_from, 'long')} or later.`}</Text> : null) : (
              <>
                <Text style={[typography.body, ink]}>{scans.second ? `Next one: ${formatDate(scans.second.day, 'long')}.` : 'Next one: any day now.'}</Text>
                <Under label={scans.second ? 'Change the next one' : 'I have my next numbers'} testID="first-days-scan-second" onPress={() => scan('second')} />
              </>
            )}
          </Part>
        )}
        <OpenPart title="Your plan" line={saysRefunds(page.package.description) ? `Read what it says about refunds. ${atStart(coach)} decides.` : 'Read what it says.'}
          onPress={() => navigation.navigate('PackageWords', { name: page.package.name, words: page.package.description })} testID="first-days-plan" />
      </View>
    </>
  );
}

/** The one button: today's workout, else the next meal of the day (never one that is logged, and none while a fast runs), else the coach. */
function NextStep({ page, coachName }: { page: FirstDays; coachName: string | null }) {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const user = useCurrentUser();
  const { foodLogs, selectedDate, hasLoadedDay, loadDayData } = useClientStore();
  const { rows, refetch } = useLatestFast(page.done ? undefined : user?.id);
  const fast = fastingTile(rows, Date.now()).progress;
  const now = new Date();
  const known = hasLoadedDay && selectedDate === getTodayString();
  // Back from another day in Food: today's own foods again, as Home does.
  useRefreshOnOpen(() => {
    void refetch();
    if (user && !page.done) void loadDayData(user.id, getTodayString());
  });
  const today = page.today_workout;
  if (!page.done && today && !today.done) {
    return (
      <PrimaryButton label="Start today's workout" under={today.name} accessibilityLabel={`Start today's workout, ${today.name}`} style={s.step} testID="first-days-step"
        onPress={() => navigation.navigate('WorkoutAssignmentDetail', { assignmentId: today.id })} />
    );
  }
  const logged = new Set(foodLogs.filter(countsInDay).map((f) => f.mealType));
  const meal = known ? mealToLog(now.getHours() * 60 + now.getMinutes(), logged) ?? undefined : undefined;
  const eats = !page.done && !(fast !== null && fast < 1) && (!known || !!meal);
  return eats ? <PrimaryButton label={meal ? `Log ${meal}` : 'Log a meal'} style={s.step} onPress={() => openFood(navigation, meal)} testID="first-days-step" />
    : <PrimaryButton label={messageCoachLabel(coachName)} style={s.step} onPress={() => navigation.navigate('Messages')} testID="first-days-step" />;
}

const s = StyleSheet.create({
  content: { paddingBottom: spacing.xl },
  step: { marginTop: spacing.xl },
  center: { textAlign: 'center', marginTop: spacing.md },
  parts: { marginTop: spacing.sm },
  table: { marginTop: spacing.sm },
  closed: { paddingTop: spacing.xl },
  wait: { paddingTop: layout.gutter, gap: layout.gutter },
});
