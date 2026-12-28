/**
 * SEVERAL-PICK-M: what to do for the picked clients (sheet 43, panel 2). One row for each thing, and only what works.
 * Nothing on this page costs money, ends or deletes something.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { featureFlags } from '../../../config/featureFlags';
import type { ClientsStackParamList } from '../../../navigation/CoachNavigator';
import { useTheme } from '../../../theme/ThemeProvider';
import { typography } from '../../../theme/tokens';
import { Overline } from '../../../ui';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { Screen } from '../../../ui/layout/Screen';
import { Masthead, mealStyles as ms } from '../meals/mealUi';
import { clientsWord, namesLine, useBroadcastsOn, usePickedNames, useQuietInk } from './several';

type Action = { key: string; icon: keyof typeof Ionicons.glyphMap; name: string; line: string; open: () => void };

export default function SeveralActionsScreen({ navigation, route }: NativeStackScreenProps<ClientsStackParamList, 'SeveralActions'>) {
  const { semanticColors: sc } = useTheme();
  const quiet = useQuietInk();
  const { ids } = route.params;
  const names = usePickedNames(ids)();
  const messages = useBroadcastsOn();
  const actions: Action[] = [...(messages ? [
    { key: 'message', icon: 'chatbubble-outline', name: 'Send a message', line: 'Each gets it in their own chat.', open: () => navigation.navigate('CoachBroadcastComposer', { ids }) },
    { key: 'check-in', icon: 'checkbox-outline', name: 'Ask for a check-in', line: 'Mood, energy, sleep and a line.', open: () => navigation.navigate('AskCheckIn', { ids }) },
  ] satisfies Action[] : []), ...(featureFlags.mwbPrograms ? [
    { key: 'program', icon: 'barbell-outline', name: 'Give a program', line: 'Each gets their own copy.', open: () => navigation.navigate('SeveralChoose', { kind: 'program', ids }) },
    { key: 'workout', icon: 'fitness-outline', name: 'Give a workout', line: 'One saved workout, on one day.', open: () => navigation.navigate('SeveralChoose', { kind: 'workout', ids }) },
  ] satisfies Action[] : []), ...(featureFlags.mealPlansV2 ? [
    { key: 'meal-plan', icon: 'restaurant-outline', name: 'Give a meal plan', line: 'From a day you choose.', open: () => navigation.navigate('SeveralChoose', { kind: 'meal', ids }) },
  ] satisfies Action[] : [])];
  const one = ids.length === 1 && names.length === 1;
  return (
    <Screen edges={['bottom']} testID="several-actions">
      <Masthead title={<Text accessibilityRole="header" style={[ms.title, s.title, { color: sc.textOnAccent }]}>{one ? names[0] : clientsWord(ids.length)}</Text>} sub={one ? undefined : namesLine(names, ids.length)} onBack={() => navigation.goBack()} />
      {actions.length ? (
        <>
          <Overline style={s.head}>What would you like to do</Overline>
          <View style={[ms.card, s.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}>
            {actions.map((a, i) => (
              <Pressable key={a.key} onPress={() => { void HapticService.softImpact(); a.open(); }} accessibilityRole="button" accessibilityLabel={`${a.name}. ${a.line}`} testID={`several-${a.key}`}
                style={({ pressed }) => [s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border }, pressed && ms.pressed]}>
                <Ionicons name={a.icon} size={23} color={sc.accent} />
                <View style={ms.fill}>
                  <Text style={[typography.h3, { color: sc.textPrimary }]}>{a.name}</Text>
                  <Text style={[typography.bodySmall, { color: quiet }]}>{a.line}</Text>
                </View>
                <Ionicons name="chevron-forward" size={19} color={sc.textMuted} />
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  title: { fontVariant: ['lining-nums'] }, // the number stands on the line, as drawn
  head: { marginTop: 20, marginBottom: 10 },
  card: { padding: 0, gap: 0, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 66, paddingHorizontal: 16, paddingVertical: 11 },
});
