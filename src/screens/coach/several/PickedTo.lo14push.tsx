/** SEVERAL-PICK-M: the row "To" of a message to picked clients, and who of them does not get it. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import type { BroadcastPreview } from '../../../api/broadcastsApi';
import { useTheme } from '../../../theme/ThemeProvider';
import { typography } from '../../../theme/tokens';
import { TextLink } from '../../../ui/buttons/PrimaryButton';
import { Notice, mealStyles as ms } from '../meals/mealUi';
import { closedLine, goneLine, namesLine, usePickedNames, useQuietInk } from './several';

/** `held`: a send is on its way, and who gets it does not change under it. */
export function PickedTo({ ids, held }: { ids: string[]; held: boolean }) {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  return (
    <View style={[ms.card, s.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}>
      <View style={s.words}>
        <Text style={[typography.bodySmall, { color: useQuietInk() }]}>To</Text>
        <Text style={[typography.h3, { color: sc.textPrimary }]} testID="picked-to">{namesLine(usePickedNames(ids)(), ids.length)}</Text>
      </View>
      {/* The picking is laid over this page, so the typed words stay. */}
      <TextLink label="Change" tone="accent" underline={false} labelStyle={s.change} accessibilityHint="Pick other clients" disabled={held} onPress={() => (navigation as unknown as { push: (n: string, p: object) => void }).push('SelectClients', { ids, change: true })} testID="picked-change" />
    </View>
  );
}

/** Who of the picked does not get it, by name and before the press. */
export function PickedLeftOut({ ids, preview }: { ids: string[]; preview: BroadcastPreview | undefined }) {
  const nameOf = usePickedNames(ids);
  const closed = preview?.blocked_client_ids ?? [];
  const gone = preview?.not_on_list_ids ?? [];
  return (
    <>
      {closed.length ? <Notice icon="information-circle-outline">{closedLine(nameOf(closed), closed.length)}</Notice> : null}
      {gone.length ? <Notice icon="information-circle-outline">{goneLine(nameOf(gone), gone.length)}</Notice> : null}
    </>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11, columnGap: 12, rowGap: 0 },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 160, minWidth: 0 },
  change: { fontFamily: 'Inter_600SemiBold', fontSize: 15 },
});
