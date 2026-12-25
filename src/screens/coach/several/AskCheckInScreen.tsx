/**
 * SEVERAL-PICK-M: a check-in asked of the picked clients, now. It is a message with the card "check_in"; the client's
 * chat shows the button "Check in" under it (CHECKIN-BUTTON-M).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput } from 'react-native';
import { StackActions, usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { broadcastErrorMessage, broadcastsApi } from '../../../api/broadcastsApi';
import type { ClientsStackParamList } from '../../../navigation/CoachNavigator';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, spacing, typography } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { Screen } from '../../../ui/layout/Screen';
import { BODY_MAX, deviceTimeZone, segmentFor } from '../broadcasts/broadcastFormat';
import { useBroadcastSend } from '../broadcasts/useBroadcastSend';
import { Masthead } from '../meals/mealUi';
import { PickedLeftOut, PickedTo } from './PickedTo';
import { clientsWord, doneLine, useQuietInk } from './several';

const FIRST_WORDS = 'How was your week, {first_name}? It takes a minute.';

export default function AskCheckInScreen({ navigation, route }: NativeStackScreenProps<ClientsStackParamList, 'AskCheckIn'>) {
  const { colors, semanticColors: sc } = useTheme();
  const quiet = useQuietInk();
  const { ids } = route.params;
  const [body, setBody] = useState(FIRST_WORDS);
  const [error, setError] = useState<string | null>(null);
  const segment = useMemo(() => segmentFor({ kind: 'client', values: ids }), [ids]);
  const preview = useQuery({ queryKey: ['broadcasts', 'preview', JSON.stringify(segment)], queryFn: () => broadcastsApi.preview(segment), staleTime: 0 });
  const count = preview.data?.recipient_count;
  const { send, isPending, sent } = useBroadcastSend(
    { body: body.trim(), segment, timezone: deviceTimeZone(), send_at: null, recurrence: null, card: { type: 'check_in' } },
    (err) => setError(broadcastErrorMessage(err, 'sent')),
  );
  usePreventRemove(body !== FIRST_WORDS && body.length > 0 && !sent, ({ data }) => {
    Alert.alert('Discard this message?', 'Leaving removes the text from this message.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  useEffect(() => {
    if (sent) navigation.dispatch(StackActions.popTo('ClientsList', { said: doneLine(sent, false, count) }));
  }, [sent]); // eslint-disable-line react-hooks/exhaustive-deps -- once, as the send left it
  const ask = `Ask ${count === undefined ? 'the selected clients' : clientsWord(count)}`;
  const onAsk = () => {
    if (body.trim().length === 0) return setError('Write the message first.');
    setError(null);
    return Alert.alert(`${ask} now?`, 'Each client gets it in their own thread now. Clients in their quiet hours get it when those end.', [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Ask', onPress: send },
    ]);
  };
  return (
    <Screen edges={['bottom']} contentStyle={s.content} testID="ask-check-in" footer={<>
      {error ? <Text accessibilityLiveRegion="polite" style={[typography.bodySmall, { color: colors.error }]} testID="ask-error">{error}</Text> : null}
      <PrimaryButton label={ask} disabled={count === 0} loading={isPending} wrap onPress={onAsk} testID="ask-send" />
    </>}>
      <Masthead title="Ask for a check-in" onBack={() => navigation.goBack()} />
      <PickedTo ids={ids} />
      <PickedLeftOut ids={ids} preview={preview.data} />
      {preview.isError ? <Text style={[typography.bodySmall, { color: sc.textPrimary }]}>{`The client count did not load. ${broadcastErrorMessage(preview.error, 'counted')}`}</Text> : null}
      <TextInput value={body} onChangeText={setBody} multiline maxLength={BODY_MAX} accessibilityLabel="Message" testID="ask-body"
        style={[s.box, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgSurface }]} />
      <Text style={[typography.bodySmall, { color: quiet }]}>They answer with mood, energy, sleep and a line for you.</Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { gap: 14, paddingBottom: 24 },
  box: { ...typography.body, minHeight: 120, padding: spacing.md, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input, textAlignVertical: 'top' },
});
