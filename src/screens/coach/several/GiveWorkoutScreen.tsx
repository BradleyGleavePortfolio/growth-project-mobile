/** SEVERAL-GIVE-M, the second part: one saved workout, on one day, for the picked. */
import React, { useRef, useState } from 'react';
import { Platform } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { StackActions } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { toIsoDate } from '../../../api/programsApi';
import { workoutBuilderApi } from '../../../api/workoutBuilderApi';
import type { ClientsStackParamList } from '../../../navigation/CoachNavigator';
import { useCoachStore } from '../../../store/coachStore';
import { useTheme } from '../../../theme/ThemeProvider';
import { PrimaryButton, TextLink } from '../../../ui/buttons/PrimaryButton';
import { Screen } from '../../../ui/layout/Screen';
import { getTodayString } from '../../../utils/date';
import { Chips, Masthead, httpStatus } from '../meals/mealUi';
import { dayName, noonOf, startGiving, whyRefused } from './giving';
import { PeopleCard, PersonRow } from './PeopleRows';
import { LEFT, clientsWord, usePickedNames } from './several';

export default function GiveWorkoutScreen({ navigation, route }: NativeStackScreenProps<ClientsStackParamList, 'GiveWorkout'>) {
  const { semanticColors: sc } = useTheme();
  const { planId, name, clientIds } = route.params;
  const clients = useCoachStore((st) => st.clients);
  const [day, setDay] = useState(getTodayString);
  const [picking, setPicking] = useState(false);
  const given = useRef(false);
  const today = new Date();
  const chips = [0, 1, 2, 3, 4, 5, 6].map((n) => toIsoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n)))
    .map((iso, n): [string, string] => [iso, n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${noonOf(iso).toLocaleDateString('en-US', { weekday: 'short' })} ${Number(iso.slice(8))}`]);
  const pickedName = usePickedNames(clientIds, true);
  const people = clientIds.map((id) => ({ id, name: pickedName([id])[0] ?? clientsWord(1), left: clients.length > 0 && !clients.some((c) => c.id === id) }))
    .sort((a, b) => Number(a.left) - Number(b.left));
  const count = people.filter((p) => !p.left).length;
  // Android's dialog closes on any answer; an iPhone keeps its calendar open until Done.
  const onPick = (e: DateTimePickerEvent, d?: Date) => {
    if (Platform.OS !== 'ios') setPicking(false);
    if (e.type === 'set' && d) setDay(toIsoDate(d));
  };
  const give = () => {
    if (given.current) return;
    given.current = true;
    const run = startGiving({
      name, from: day, once: true, people: people.map(({ id, name: who }) => ({ id, name: who })),
      had: Object.fromEntries(people.flatMap((p) => (p.left ? [[p.id, LEFT]] : []))),
      send: (client_ids) => workoutBuilderApi.assignPlanToSeveral(planId, { client_ids, scheduled_for: day }).then((r) => r.data),
      refusal: (err) => (httpStatus(err) === 404 ? 'This workout was archived.' : whyRefused(err, 'give the workout')),
      after: () => undefined, // no page of the coach keeps a list of these
    });
    navigation.dispatch(StackActions.replace('SeveralGiven', { run }));
  };
  return (
    <Screen edges={['bottom']} contentStyle={{ gap: 14, paddingBottom: 24 }} testID="give-workout"
      footer={count ? <PrimaryButton label={`Give to ${clientsWord(count)}`} wrap onPress={give} testID="give-submit" /> : undefined}>
      <Masthead title="Give a workout" sub={name} onBack={() => navigation.goBack()}>
        <Chips label="Day" items={chips} value={day} onChange={setDay} scroll
          pick={{ label: 'Pick a date', open: picking, chosen: chips.some(([iso]) => iso === day) ? undefined : dayName(day), onPress: () => setPicking(!picking) }} />
      </Masthead>
      {picking ? <>
        <DateTimePicker mode="date" display={Platform.OS === 'ios' ? 'inline' : 'default'} accentColor={sc.accent} onChange={onPick} testID="give-date" value={noonOf(day)} minimumDate={noonOf(toIsoDate(today))} />
        {Platform.OS === 'ios' ? <TextLink label="Done" tone="accent" underline={false} align="end" onPress={() => setPicking(false)} /> : null}
      </> : null}
      <PeopleCard>{people.map((p, i) => <PersonRow key={p.id} id={p.id} name={p.name} line={p.left ? LEFT : undefined} first={i === 0} spoken={p.left ? `${p.name}, ${LEFT}` : p.name} />)}</PeopleCard>
    </Screen>
  );
}
