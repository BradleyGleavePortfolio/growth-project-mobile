/** SEVERAL-PICK-M: who a message to picked clients goes to, and who of them does not get it, by name and before the press. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { StackActions, useNavigation } from '@react-navigation/native';
import type { BroadcastPreview } from '../../../api/broadcastsApi';
import { useTheme } from '../../../theme/ThemeProvider';
import { typography } from '../../../theme/tokens';
import { TextLink } from '../../../ui/buttons/PrimaryButton';
import { Notice, mealStyles as ms } from '../meals/mealUi';
import { closedLine, goneLine, namesLine, usePickedNames } from './several';

export function PickedTo({ ids, preview, children }: { ids: string[]; preview: BroadcastPreview | undefined; children?: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation();
  const nameOf = usePickedNames(ids);
  const closed = preview?.blocked_client_ids ?? [];
  const gone = preview?.not_on_list_ids ?? [];
  return (
    <>
      <View style={[ms.card, s.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}>
        <View style={s.words}>
          <Text style={[s.key, { color: sc.textMuted }]}>To</Text>
          <Text style={[typography.body, { color: sc.textPrimary }]} testID="picked-to">{namesLine(nameOf(), ids.length)}</Text>
        </View>
        {/* The picking is laid over this page, so the typed words stay. */}
        <TextLink label="Change" tone="accent" underline={false} accessibilityHint="Pick other clients" onPress={() => navigation.dispatch(StackActions.push('SelectClients', { ids, change: true }))} testID="picked-change" />
      </View>
      {children}
      {closed.length ? <Notice icon="information-circle-outline">{closedLine(nameOf(closed), closed.length)}</Notice> : null}
      {gone.length ? <Notice icon="information-circle-outline">{goneLine(nameOf(gone), gone.length)}</Notice> : null}
    </>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11, columnGap: 12, rowGap: 0 },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 160, minWidth: 0 },
  key: { ...typography.bodySmall, fontFamily: 'Inter_600SemiBold' },
});
