/**
 * SEVERAL-PICK-M: a check-in asked of the picked clients, now. It is a message with the card "check_in"; the client's
 * chat shows the button "Check in" under it (CHECKIN-BUTTON-M).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput } from 'react-native';
import { StackActions, usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { broadcastErrorMessage } from '../../../api/broadcastsApi';
import type { ClientsStackParamList } from '../../../navigation/CoachNavigator';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, spacing, typography } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { Screen } from '../../../ui/layout/Screen';
import { BODY_MAX, deviceTimeZone, segmentFor } from '../broadcasts/broadcastFormat';
import { useBroadcastSend } from '../broadcasts/useBroadcastSend';
import { Masthead } from '../meals/mealUi';
import { NAME, wordsToKeep } from '../payments/contents/messageWords';
import { PickedLeftOut, PickedTo } from './PickedTo';
import { clientsWord, doneLine, useQuietInk } from './several';
import { usePickedLook } from './usePickedLook';

const FIRST_WORDS = `How was your week, ${NAME}? It takes a minute.`;

export default function AskCheckInScreen({ navigation, route }: NativeStackScreenProps<ClientsStackParamList, 'AskCheckIn'>) {
  const { colors, semanticColors: sc } = useTheme();
  const quiet = useQuietInk();
  const { ids } = route.params;
  const [body, setBody] = useState(FIRST_WORDS);
  const [error, setError] = useState<string | null>(null);
  const segment = useMemo(() => segmentFor({ kind: 'client', values: ids }), [ids]);
  const { preview, count, looking, lookAgain, page } = usePickedLook(segment, ids);
  const { kept, wrong } = wordsToKeep(body, BODY_MAX);
  const asked = useRef<number>(undefined); // the number of the question
  const { send, isPending, sent } = useBroadcastSend(
    { body: kept, segment, timezone: deviceTimeZone(), send_at: null, recurrence: null, card: { type: 'check_in' } },
    (err) => setError(broadcastErrorMessage(err, 'sent')),
  );
  usePreventRemove(body !== FIRST_WORDS && body.length > 0 && !sent, ({ data }) => {
    Alert.alert('Discard this message?', 'Leaving removes the text from this message.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  useEffect(() => {
    if (sent) navigation.dispatch(StackActions.popTo('ClientsList', { said: doneLine(sent, false, asked.current) }));
  }, [sent, navigation]);
  const ask = (n?: number) => `Ask ${n ? clientsWord(n) : 'the selected clients'}`;
  const onAsk = async () => {
    if (body.trim().length === 0) return setError('Write the message first.');
    if (wrong) return setError(wrong);
    setError(null);
    const now = await lookAgain();
    if (!now || !navigation.isFocused()) return undefined;
    asked.current = now.count;
    return Alert.alert(`${ask(now.count)} now?`, 'Each client gets it in their own thread now. If a client picked quiet hours, the phone stays silent until they end.', [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Ask', onPress: send },
    ]);
  };
  return (
    <Screen edges={['bottom']} contentStyle={s.content} scrollRef={page} testID="ask-check-in" footer={<>
      {error ? <Text accessibilityLiveRegion="polite" style={[typography.bodySmall, { color: colors.error }]} testID="ask-error">{error}</Text> : null}
      {/* It waits while it is not known yet who is left out: the words are filled in already, so it could be pressed at once. */}
      <PrimaryButton label={ask(count)} disabled={count === 0} loading={isPending || looking || preview.isLoading} wrap onPress={() => void onAsk()} testID="ask-send" />
    </>}>
      <Masthead title="Ask for a check-in" onBack={() => navigation.goBack()} />
      <PickedTo ids={ids} held={isPending || looking} />
      <PickedLeftOut ids={ids} preview={preview.data} />
      {preview.isError ? <Text style={[typography.bodySmall, { color: sc.textPrimary }]}>{`The client count did not load. ${broadcastErrorMessage(preview.error, 'counted')}`}</Text> : null}
      <TextInput value={body} onChangeText={setBody} editable={!looking} multiline maxLength={BODY_MAX} accessibilityLabel="Message" testID="ask-body"
        style={[s.box, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgSurface }]} />
      <Text style={[typography.bodySmall, { color: quiet }]}>They answer with mood, energy, sleep and a line for you.</Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { gap: 14, paddingBottom: 24 },
  box: { ...typography.body, minHeight: 120, padding: spacing.md, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input, textAlignVertical: 'top' },
});
