/**
 * THIRTY-DAYS: one client's first 30 days for their coach, week by week, and after day 30 all of it on one page. The app counts
 * what was logged and typed in and gives no verdict: what follows from it, a refund included, is the coach's decision.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, type NavigationProp, type ParamListBase, type RouteProp } from '@react-navigation/native';
import type { ClientFirstDays, FirstDaysWeek, ScanNumbers } from '../../../api/firstDaysApi';
import { CoachTable, FirstDaysTop, FourNumbers, OpenPart, Quiet, ScanTable, ThirtyDots, usePull } from '../../../components/firstDays/FirstDaysParts';
import { goalWords, kept, saysRefunds, scanLine, spanWords, weekDays, weekLines, weekName } from '../../../components/firstDays/firstDaysWords';
import { openInboxChat } from '../../../navigation/coachInbox';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, layout, spacing, typography } from '../../../theme/tokens';
import { PrimaryButton, Screen } from '../../../ui';
import { QuietError } from '../../../ui/states/QuietStates';
import { formatDate } from '../../../utils/date';
import { firstNameOrNull, nameOrNull } from '../../../utils/userName';
import { WhiteCard, cardStyles } from '../calendar/RequestCard';
import { Loading } from '../meals/mealUi';
import { useClientFirstDays } from './coachFirstDays';

export type FirstDaysClientParams = { FirstDaysClient: { clientId: string; clientName: string } };
type Page = NonNullable<ClientFirstDays['first_days']>;

export default function FirstDaysClientScreen() {
  const { clientId, clientName } = useRoute<RouteProp<FirstDaysClientParams, 'FirstDaysClient'>>().params;
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const read = useClientFirstDays(clientId);
  const refresh = usePull(read.refetch);
  const answer = read.gone ? undefined : read.data;
  const page = answer?.first_days ?? null;
  const name = nameOrNull(answer?.client.name) ?? nameOrNull(clientName) ?? 'Your client';
  const who = firstNameOrNull(name) ?? 'Your client';
  const goal = goalWords(page?.goal_at_sign_up ?? null);
  const line = !page ? null : page.done ? `All 30 days, ${spanWords(page.from, page.to, true)}` : `Day ${page.day}.${goal ? ` Goal from the sign-up: ${goal}` : ''}`;
  const message = (
    <PrimaryButton label={name === 'Your client' ? 'Message your client' : `Message ${who}`} onPress={() => openInboxChat(navigation, clientId, name)} testID="first-days-message" />
  );
  return (
    <Screen edges={['bottom']} contentStyle={s.content} refreshControl={refresh} testID="first-days-client">
      <FirstDaysTop coach eyebrow="First 30 days" title={name} line={line} onBack={() => navigation.goBack()}>{page && !page.done ? <ThirtyDots {...page} /> : null}</FirstDaysTop>
      {read.gone ? <Quiet>{`This page is not open to you for ${name} now.`}</Quiet> : null}
      {!read.gone && read.isError && !answer ? <QuietError message="This page did not load. Check the connection and try again." onRetry={() => void read.refetch()} retrying={read.isFetching} testID="first-days-client-error" /> : null}
      {!read.gone && !read.isError && !answer ? <Loading label="Loading the first 30 days" /> : null}
      {answer && !page ? <Quiet>{`No first 30 days are counted for ${name} now.`}</Quiet> : null}
      {page && !page.done ? <><OnTheWay page={page} who={who} />{message}</> : null}
      {page?.done ? <Done page={page} who={who} goal={goal} message={message} clientId={clientId} name={name} /> : null}
    </Screen>
  );
}

/** What the client does not share is said once, and no scan is guessed at. */
const scansHidden = (page: Page, who: string) => (!page.scans && !page.shares.weight ? `${who} does not share weigh-ins with you, so no body scan shows here.` : null);

function OnTheWay({ page, who }: { page: Page; who: string }) {
  const hidden = scansHidden(page, who);
  return (
    <>
      {[...page.weeks].reverse().map((w) => <WeekCard key={w.week} week={w} page={page} who={who} />)}
      {page.scans ? <ScanCard title="First scan" scan={page.scans.first} who={who} /> : null}
      {page.scans?.second ? <ScanCard title="Next scan" scan={page.scans.second} who={who} /> : null}
      {hidden ? <Quiet>{hidden}</Quiet> : null}
    </>
  );
}

function Card({ title, beside, children, testID }: { title: string; beside?: string; children: React.ReactNode; testID: string }) {
  const ink = { color: useTheme().semanticColors.textPrimary };
  return (
    <WhiteCard style={s.card} testID={testID}>
      <View style={s.head}>
        <Text accessibilityRole="header" style={[cardStyles.semibold, ink]}>{title}</Text>
        {beside ? <Text style={[typography.bodySmall, { color: colors.graphite }]}>{beside}</Text> : null}
      </View>
      {children}
    </WhiteCard>
  );
}

function WeekCard({ week, page, who }: { week: FirstDaysWeek; page: Page; who: string }) {
  const ink = { color: useTheme().semanticColors.textPrimary };
  return (
    <Card title={weekName(week, true)} beside={weekDays(week)} testID={`first-days-week-${week.week}`}>
      {weekLines(week, page, who).map((l) => <Text key={l} style={[typography.bodySmall, ink]}>{kept(l)}</Text>)}
      {week.food?.average ? <FourNumbers week={week} /> : null}
    </Card>
  );
}

function ScanCard({ title, scan, who }: { title: string; scan: ScanNumbers | null; who: string }) {
  const ink = { color: useTheme().semanticColors.textPrimary };
  return (
    <Card title={title} beside={scan ? formatDate(scan.day, 'short') : undefined} testID={`first-days-${title.split(' ')[0].toLowerCase()}-scan`}>
      <Text style={[typography.bodySmall, ink]}>{scan ? `${scanLine(scan)}\nTyped in by ${who}.` : 'Not typed in yet'}</Text>
    </Card>
  );
}

function Done({ page, who, goal, message, clientId, name }: { page: Page; who: string; goal: string | null; message: React.ReactNode; clientId: string; name: string }) {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const ink = { color: useTheme().semanticColors.textPrimary };
  const { workouts, food, scans } = page;
  const both = scans?.first && scans.second ? scans : null;
  const hidden = scansHidden(page, who);
  const number = (label: string, value: string) => (
    <View accessible accessibilityLabel={`${label}, ${value}`}>
      <Text style={[typography.eyebrow, { color: colors.graphite }]}>{label}</Text>
      <Text maxFontSizeMultiplier={1.5} style={[typography.h2, s.number, ink]}>{value}</Text>
    </View>
  );
  return (
    <>
      <View style={s.numbers}>
        {number('Workouts', !workouts ? 'not shared' : workouts.planned ? `${workouts.done} of ${workouts.planned}` : 'none planned')}
        {number('Days of food', food ? `${food.days} of ${food.of}` : 'not shared')}
      </View>
      <View>
        <Text style={[typography.bodySmall, ink]}>Averages of the days with food logged. Protein, carbs and fat in grams.</Text>
        <CoachTable page={page} lines={(w) => weekLines(w, page, who, true).join(', ').replace(', Food', ', food')} />
      </View>
      {both ? (
        <View>
          <Text accessibilityRole="header" style={[cardStyles.semibold, ink]}>Body scans</Text>
          <Text style={[typography.bodySmall, ink]}>{`Typed in by ${who}.${goal ? ` Goal from the sign-up: ${goal}.` : ''}`}</Text>
          <ScanTable scans={both} />
        </View>
      ) : scans ? <><ScanCard title="First scan" scan={scans.first} who={who} /><ScanCard title="Next scan" scan={scans.second} who={who} /></> : null}
      {hidden ? <Quiet>{hidden}</Quiet> : null}
      <Text style={[typography.bodySmall, ink]} testID="first-days-decision">The app only counts what was logged and typed in. What follows from it is your decision.</Text>
      {message}
      <View>
        <OpenPart title="What your package says" line={saysRefunds(page.package.description) ? 'Your own words, refunds included' : 'Your own words'} testID="first-days-package"
          onPress={() => navigation.navigate('PackageWords', { name: page.package.name, words: page.package.description, coach: true })} />
        <OpenPart title="Payments" line={`What ${who} has paid`} onPress={() => navigation.navigate('ClientPayments', { clientId, clientName: name })} testID="first-days-payments" />
      </View>
    </>
  );
}

const s = StyleSheet.create({
  content: { gap: spacing.lg, paddingBottom: spacing.xl },
  card: { gap: 4 },
  head: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: spacing.md },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', columnGap: layout.gutter, rowGap: spacing.sm },
  number: { fontSize: 26, lineHeight: 33, fontVariant: ['lining-nums'] },
});
