/**
 * COACH-SESSION-C-M: a coach cancels a session (K5 Style C, C_cancel): what the client is sent, a note the client reads on the session,
 * and what becomes of the time.
 *
 * The sheet says and sends the start it was opened with, also when the page behind it has read another one by then. Once the server has
 * refused that as moved, it shows the new time, and the next press is about that. When no answer comes the session is read, never sent
 * again: cancelled there, it was this press.
 */
import React, { useRef, useState } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { schedulingApi, schedulingErrorCode, type CoachingSession } from '../../../api/schedulingApi';
import { cancelledNotice, dayInWords } from '../../../calendar/calendarTime';
import { bookingOutcomeUncertain, calendarErrorMessage } from '../../../calendar/schedulingErrors';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useCancelSession } from '../../../hooks/useScheduling';
import { useTheme } from '../../../theme/ThemeProvider';
import { gold, layout, radius, spacing, typography, voiceFaces } from '../../../theme/tokens';
import { footerBottomPadding, useWindowInsets } from '../../../ui';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { KeyboardAvoidingView } from '../../../ui/layout/KeyboardAvoidingView';
import { useFieldInView } from '../../../ui/layout/keepInView';
import { firstNameOrNull } from '../../../utils/userName';
import { ButtonPair, Facts, WhiteCard, cardStyles } from '../calendar/RequestCard';
import { DOT } from '../calendar/requestWords';
import { Answer } from './Answer';
import { dayAndClock, longWords } from './timeChoice';

const LIVE = ['requested', 'scheduled', 'pending_provider'];

export function CancelSessionSheet({ session, visible, onKeep, onRead, onCancelled }: {
  session: CoachingSession;
  /** False while another page stands over the one below it: a sheet would lie over that one too. */
  visible: boolean;
  onKeep: () => void;
  onRead: (now: CoachingSession) => void;
  onCancelled: (now: CoachingSession) => void;
}): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const { height } = useWindowDimensions();
  const { bottom } = useWindowInsets();
  const reduced = useReducedMotion();
  const { ref, ...fieldInView } = useFieldInView();
  const cancel = useCancelSession();
  const [asked, setAsked] = useState(session);
  const [note, setNote] = useState('');
  const [refused, setRefused] = useState<string | null>(null);
  const [over, setOver] = useState(false); // it is no session to cancel any more
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const sending = useRef(false); // two presses in one moment
  const unsure = useRef(false); // a press before had no answer

  const now = new Date();
  const first = firstNameOrNull(asked.client_name);
  const [who, atStart] = [first ?? 'your client', first ?? 'Your client'];
  const kind = asked.session_type?.name?.trim() || asked.title;
  const thing = /call$/i.test(kind) ? 'call' : 'session';
  const { day, near } = dayInWords(asked.start_at, now);
  const notice = cancelledNotice(asked, asked.client_time_zone);
  const small = [typography.bodySmall, cardStyles.grey];

  const close = () => { if (!sending.current) onKeep(); };
  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    Keyboard.dismiss(); // what comes of it needs the room
    setBusy(true);
    setRefused(null);
    try {
      const reason = note.trim();
      onCancelled(await cancel.mutateAsync({ id: asked.id, input: { ...(reason ? { reason } : null), expected_start_at: asked.start_at } }));
    } catch (err) {
      unsure.current = unsure.current || bookingOutcomeUncertain(err);
      const read = await schedulingApi.getSession(asked.id).catch(() => null);
      if (read?.status === 'canceled' && unsure.current) { onCancelled(read); return; }
      if (read) onRead(read);
      if (read && schedulingErrorCode(err) === 'SESSION_MOVED') setAsked(read);
      setOver(!!read && !LIVE.includes(read.status));
      setRefused(calendarErrorMessage(err, 'cancel the session', 'coach', 'cancel'));
      void HapticService.error();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType={reduced ? 'fade' : 'slide'} statusBarTranslucent onRequestClose={close}>
      <KeyboardAvoidingView style={[s.scrim, { backgroundColor: sc.overlay, paddingTop: height * 0.1 }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[s.sheet, { backgroundColor: sc.bgPrimary, paddingBottom: footerBottomPadding(bottom) }]} accessibilityViewIsModal onAccessibilityEscape={close} testID="cancel-sheet">
          <View style={[s.grab, { backgroundColor: sc.border }]} />
          <ScrollView ref={ref} {...fieldInView} style={s.body} contentContainerStyle={s.inner} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false} showsVerticalScrollIndicator={false}>
            <Text accessibilityRole="header" style={[typography.h2, s.title, { color: sc.textPrimary }]}>{`Cancel ${near ? `${day}'s ${thing}` : `the ${thing} on ${day}`} with ${who}?`}</Text>
            <Facts line={`${kind}${DOT}${longWords(asked.start_at).replace(/, (?=\d+:)/, DOT)}`} letter={7.6} style={small} />
            {notice ? (
              <WhiteCard style={s.card}>
                <Text style={[s.head, cardStyles.grey]}>{`${atStart} gets`}</Text>
                <Text style={[typography.bodySmall, { color: sc.textPrimary }]} testID="cancel-notice"><Text style={s.strong}>Session cancelled.</Text>{` ${notice}`}</Text>
              </WhiteCard>
            ) : <Text style={small}>{`${atStart} will be told.`}</Text>}
            <View style={[s.note, { backgroundColor: sc.surface.sage }]}>
              <Facts line={`Add a note for ${who}${DOT}optional`} letter={9.4} beside={2 * spacing.lg} style={[s.head, { color: sc.accentText }]} />
              <TextInput value={note} onChangeText={setNote} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} multiline maxLength={500} scrollEnabled={false} accessibilityLabel={`Note to ${who}, optional`}
                placeholder={'In your words\u2026'} placeholderTextColor={sc.textMuted} style={[s.field, { color: sc.textPrimary }]} testID="cancel-note" />
            </View>
            <Text style={small}>{`${atStart} sees it on the session.`}</Text>
            <Text style={small}>{`${Date.parse(asked.start_at) > +now ? `${dayAndClock(asked.start_at, now)} will be free again. ` : ''}Calendar copies must be removed in the calendar app.`}</Text>
          </ScrollView>
          {refused ? <Answer words={refused} gives={typing} testID="cancel-refused" /> : null}
          <ButtonPair left={{ label: 'Keep it', onPress: close, disabled: busy }}
            right={{ label: 'Cancel session', tint: gold[800], onPress: () => void send(), disabled: busy || over, testID: `coach-cancel-send-${asked.id}` }} outlined />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end' },
  sheet: { flexShrink: 1, gap: spacing.md, paddingTop: 10, paddingHorizontal: layout.gutter, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: radius.chip },
  body: { flexGrow: 0, flexShrink: 1 },
  inner: { gap: spacing.md },
  title: { fontSize: 26, lineHeight: 33 },
  card: { gap: spacing.xs },
  head: { ...typography.eyebrow, letterSpacing: 1, lineHeight: 16, fontFamily: voiceFaces.semibold, fontWeight: '600' },
  strong: { fontFamily: voiceFaces.semibold, fontWeight: '600' },
  note: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.xs },
  field: { ...typography.h3, fontSize: 18, lineHeight: 25, minHeight: 36, padding: 0, textAlignVertical: 'top' },
});
