/** SEVERAL-GIVE-M: which program, saved workout or day plan the picked get. One page for every kind, newest first as the server lists them. */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useDailyMealPlans } from '../../../hooks/useMealTemplates';
import { useProgramList, useSavedWorkouts } from '../../../hooks/usePrograms';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { useBackToHome } from '../../../navigation/backToHome';
import type { ClientsStackParamList } from '../../../navigation/CoachNavigator';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, typography } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { EmptyStateNoResults } from '../../../ui/empty-states';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { Screen } from '../../../ui/layout/Screen';
import { FirstCard, LoadFailed, Loading, Masthead, count, dayTotals, mealStyles as ms, num } from '../meals/mealUi';
import { weeksByDays } from '../programs/ProgramUi';
import { namesLine, usePickedNames, useQuietInk } from './several';

type Props = NativeStackScreenProps<ClientsStackParamList, 'SeveralChoose'>;
/** `empty`: there is nothing in it yet, so it cannot be given. */
type Item = { id: string; name: string; line: string; empty: boolean };
type List = { items?: Item[]; error: unknown; reading: boolean; read: () => void };
const SEARCH_FROM = 8;

export default function SeveralChooseScreen(props: Props) {
  const { kind } = props.route.params;
  useBackToHome(props);
  return kind === 'program' ? <Programs {...props} /> : kind === 'workout' ? <Workouts {...props} /> : <DayPlans {...props} />;
}

/** The next page is asked for as soon as one is in, so that the list and its search hold everything. */
function useEveryPage({ hasNextPage, isFetching, isError, fetchNextPage }: Pick<ReturnType<typeof useProgramList>, 'hasNextPage' | 'isFetching' | 'isError'> & { fetchNextPage: () => unknown }) {
  useEffect(() => { if (hasNextPage && !isFetching && !isError) void fetchNextPage(); }, [hasNextPage, isFetching, isError, fetchNextPage]);
}

function Programs(props: Props) {
  const list = useProgramList('', null, 'active');
  useEveryPage(list);
  const items = list.data?.pages.flatMap((p) => p.items).map((p): Item =>
    ({ id: p.id, name: p.name, line: p.filled_days ? weeksByDays(p.weeks, p.days_per_week) : 'No workouts yet', empty: !p.filled_days }));
  return <Choose {...props} title="Give a program" none="No programs yet." failed="Your programs didn’t load." search="Search programs"
    list={{ items: list.isError && list.hasNextPage ? undefined : items, error: list.error, reading: list.isFetching, read: () => void list.refetch({ cancelRefetch: false }) }}
    make={() => props.navigation.getParent()?.navigate('Templates', { screen: 'ProgramForm', initial: false })}
    open={(id) => props.navigation.navigate('ProgramAssign', { programId: id, clientIds: props.route.params.ids })} />;
}

function Workouts(props: Props) {
  const list = useSavedWorkouts('');
  useEveryPage(list);
  const items = list.data?.pages.flatMap((p) => p.items).map((w): Item =>
    ({ id: w.id, name: w.name, line: w.exercise_count ? [count(w.exercise_count, 'exercise', 'exercises'), w.duration_estimate_minutes && `about ${w.duration_estimate_minutes} min`].filter(Boolean).join(' · ') : 'No exercises yet', empty: !w.exercise_count }));
  return <Choose {...props} title="Give a workout" none="No saved workouts yet." failed="Your workouts didn’t load." search="Search saved workouts"
    list={{ items: list.isError && list.hasNextPage ? undefined : items, error: list.error, reading: list.isFetching, read: () => void list.refetch({ cancelRefetch: false }) }}
    make={() => props.navigation.getParent()?.navigate('Templates', { screen: 'CoachWorkoutBuilder', initial: false })}
    open={(id, name) => props.navigation.navigate('GiveWorkout', { planId: id, name, clientIds: props.route.params.ids })} />;
}

function DayPlans(props: Props) {
  const list = useDailyMealPlans();
  const items = list.data?.map((p): Item =>
    ({ id: p.id, name: p.name, line: p.slots.length ? `${count(p.slots.length, 'meal', 'meals')} · ${num(dayTotals(p.slots).calories_kcal)} kcal a day` : 'No meals yet', empty: !p.slots.length }));
  return <Choose {...props} title="Give a meal plan" none="No day plans yet." failed="Your meal plans didn’t load." search="Search day plans"
    list={{ items, error: list.error, reading: list.isFetching, read: () => void list.refetch({ cancelRefetch: false }) }}
    make={() => props.navigation.getParent()?.navigate('Templates', { screen: 'DayPlanBuilder', initial: false })}
    open={(id) => props.navigation.navigate('MealPlanAssign', { planId: id, clientIds: props.route.params.ids })} />;
}

function Choose({ navigation, route, title, none, failed, search, list, make, open }: Props & {
  title: string; none: string; failed: string; search: string; list: List; make: () => void; open: (id: string, name: string) => void }) {
  const { semanticColors: sc } = useTheme();
  const quiet = useQuietInk();
  const { ids } = route.params;
  const names = usePickedNames(ids)();
  const [query, setQuery] = useState('');
  useRefreshOnOpen(list.read); // one that was just made in the other tab
  const { items } = list;
  const shown = (items ?? []).filter((i) => i.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Screen edges={['bottom']} contentStyle={s.content} scrollClearsKeyboard testID="several-choose">
      <Masthead title={title} sub={namesLine(names, ids.length)} onBack={() => navigation.goBack()}>
        {items && items.length >= SEARCH_FROM ? (
          <View style={[s.search, { backgroundColor: sc.bgSurface }]}>
            <Ionicons name="search" size={18} color={sc.textMuted} />
            <TextInput style={[s.input, { color: sc.textPrimary }]} value={query} onChangeText={setQuery} placeholder={search} placeholderTextColor={sc.textMuted}
              accessibilityLabel={search} autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" testID="choose-search" />
          </View>
        ) : null}
      </Masthead>
      {!items && !list.reading ? <LoadFailed title={failed} error={list.error} onRetry={list.read} />
        // "None" is only said after a finished read: an older empty list is read again first.
        : !items || (!items.length && list.reading) ? <Loading label="Loading" />
        : !items.length ? <FirstCard title={none}><PrimaryButton label="Make one" onPress={make} testID="choose-make" /></FirstCard>
        : !shown.length ? <EmptyStateNoResults query={query} onClearSearch={() => setQuery('')} />
        : (
          <View style={[ms.card, s.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}>
            {shown.map((item, i) => (
              <Pressable key={item.id} disabled={item.empty} accessibilityRole="button" accessibilityState={{ disabled: item.empty }} accessibilityLabel={`${item.name}, ${item.line}`} testID={`choose-${item.id}`}
                onPress={() => { void HapticService.softImpact(); open(item.id, item.name); }}
                style={({ pressed }) => [s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border }, pressed && ms.pressed]}>
                <View style={ms.fill}>
                  <Text style={[typography.h3, { color: item.empty ? quiet : sc.textPrimary }]}>{item.name}</Text>
                  <Text style={[typography.bodySmall, { color: quiet }]}>{item.line}</Text>
                </View>
                {item.empty ? null : <Ionicons name="chevron-forward" size={19} color={sc.textMuted} />}
              </Pressable>
            ))}
          </View>
        )}
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { gap: 16, paddingBottom: 24 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, marginTop: 8, paddingHorizontal: 14, borderRadius: radius.input },
  input: { ...typography.body, lineHeight: undefined, flex: 1, minWidth: 0, minHeight: 54, paddingVertical: 0 },
  card: { padding: 0, gap: 0, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 66, paddingHorizontal: 16, paddingVertical: 11 },
});
