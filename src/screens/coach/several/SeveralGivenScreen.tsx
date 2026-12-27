/**
 * SEVERAL-GIVE-M: what became of each client (sheet 43, panel 5), one page for everything that is given. It stands in the
 * place of the page with the button from the press on, and "What happened" on the client list opens it again.
 */
import React, { useCallback, useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ClientsStackParamList } from '../../../navigation/CoachNavigator';
import { useGiving } from '../../../store/givingStore';
import { useTheme } from '../../../theme/ThemeProvider';
import { PrimaryButton, TextLink } from '../../../ui/buttons/PrimaryButton';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { Screen } from '../../../ui/layout/Screen';
import { Masthead, mealStyles as ms } from '../meals/mealUi';
import { canTryAgain, failedIn, giveAgain, giveSeen, inOrder, longDay, resultLine, runTitle } from './giving';
import { PeopleCard, PersonRow } from './PeopleRows';

export default function SeveralGivenScreen({ navigation, route }: NativeStackScreenProps<ClientsStackParamList, 'SeveralGiven'>) {
  const { semanticColors: sc } = useTheme();
  const { run: key } = route.params;
  const run = useGiving((st) => st.runs.find((r) => r.key === key));
  const over = !!run && !run.going;
  const title = run ? runTitle(run) : '';
  const missed = run && over ? failedIn(run).length : 0;
  // Seen is what ended while the page is in front; what ends after the coach left is said on the client list.
  useFocusEffect(useCallback(() => { if (over) giveSeen(key); }, [over, key]));
  useEffect(() => {
    if (!title) return;
    AccessibilityInfo.announceForAccessibility(title);
    if (over) void (missed ? HapticService.error() : HapticService.success());
  }, [title, over, missed]);
  if (!run) return <Screen edges={['bottom']}><Masthead title="Several clients" onBack={() => navigation.goBack()} /></Screen>;
  const again = Object.values(run.results).filter(canTryAgain).map((r) => r.client_id);
  const retry = (ids: string[]) => { void HapticService.softImpact(); giveAgain(key, ids); };
  return (
    <Screen edges={['bottom']} contentStyle={s.content} testID="several-given" footer={<>
      {over && again.length > 1 ? <TextLink label={`Try ${again.length} again`} tone="accent" underline={false} labelStyle={s.heavy} onPress={() => retry(again)} testID="given-again" /> : null}
      <PrimaryButton label="Done" loading={!over} onPress={() => navigation.popTo('ClientsList')} testID="given-done" />
    </>}>
      <Masthead title={<Text accessibilityRole="header" style={[ms.title, s.title, { color: sc.textOnAccent }]} testID="given-title">{title}</Text>}
        sub={`${run.name}, ${run.once ? 'on' : 'from'} ${longDay(run.from)}`} onBack={() => navigation.goBack()} />
      <PeopleCard>
        {inOrder(run).map(({ id, name }, i) => {
          const line = resultLine(run, id);
          const r = line ? run.results[id] : undefined; // nothing yet: no mark either
          return (
            <PersonRow key={id} id={id} name={name} line={line} first={i === 0} spoken={[name, line].filter(Boolean).join(', ')} end={
              r?.status === 'failed' ? (over && canTryAgain(r) ? <TextLink label="Try again" tone="accent" underline={false} labelStyle={s.heavy} accessibilityHint={`For ${name}`} onPress={() => retry([id])} testID={`given-again-${id}`} /> : null)
                : line ? <Ionicons name={r?.status === 'assigned' ? 'checkmark-circle' : 'remove-circle-outline'} size={24} color={r?.status === 'assigned' ? sc.accent : sc.textMuted} accessibilityElementsHidden importantForAccessibility="no" />
                  : null} />
          );
        })}
      </PeopleCard>
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { gap: 16, paddingBottom: 24 },
  title: { fontVariant: ['lining-nums'] }, // the numbers stand on the line, as drawn
  heavy: { fontFamily: 'Inter_600SemiBold', fontSize: 15 },
});
