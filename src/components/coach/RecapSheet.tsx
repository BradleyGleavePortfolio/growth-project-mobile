/**
 * CLIENT-FOLLOWS-C-M: the small sheet in which a coach writes the recap of one completed session of the coach's own. The
 * client reads it under that session in Calendar, so it is never the coach's private note (coach_notes_md). Any page of the
 * coach's opens it: { sessionId, first, recap, onClose, onSaved }. The words are in no log, event or error report.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { schedulingApi } from '../../api/schedulingApi';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, layout, radius, spacing, typography } from '../../theme/tokens';
import { errorStatus } from '../../types/common';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { useFieldInView } from '../../ui/layout/keepInView';
import { useScreenInsets } from '../../ui/layout/Screen';

/** The server's own limit. */
const MAX = 1000;
const COUNT_FROM = 800;
const thousands = (n: number) => String(n).replace(/\B(?=\d{3}$)/, ',');

/** calendarErrorMessage has other words for these codes: they speak of booking. */
function refusal(err: unknown): string {
  const status = errorStatus(err);
  if (status === 409) return 'Mark this session complete first, then write the recap.';
  if (status === 403 || status === 404) return 'This session is no longer yours to change.';
  return 'The recap did not save. Check the connection and try again.';
}

export interface RecapSheetProps {
  sessionId: string;
  /** The client's first name; "this client" for one without a name. */
  first: string;
  /** The recap as it is saved now. */
  recap: string | null;
  /** Words of this session that were not saved when the sheet was closed before. */
  unsaved?: string;
  /** Closed without a save; `unsaved` when the box holds other words than the saved ones. */
  onClose: (unsaved?: string) => void;
  /** Saved as these words; null when the recap was taken away. */
  onSaved: (recap: string | null) => void;
}

export function RecapSheet({ sessionId, first, recap, unsaved, onClose, onSaved }: RecapSheetProps) {
  const sc = useTheme().semanticColors;
  const { bottom } = useScreenInsets();
  const { height } = useWindowDimensions();
  const cache = useQueryClient();
  const { ref, ...boxInView } = useFieldInView();
  const [text, setText] = useState(unsaved ?? recap ?? '');
  const [saving, setSaving] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [typing, setTyping] = useState(false); // the keyboard is up, over the phone's own bar at the bottom: its room goes to the box
  const busy = useRef(false); // one press, one request
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    const [shown, hidden] = Platform.OS === 'ios' ? ['keyboardWillShow', 'keyboardWillHide'] as const : ['keyboardDidShow', 'keyboardDidHide'] as const;
    const heard = [Keyboard.addListener(shown, () => setTyping(true)), Keyboard.addListener(hidden, () => setTyping(false))];
    return () => { open.current = false; heard.forEach((h) => h.remove()); };
  }, []);

  const words = text.trim();
  const before = recap?.trim() ?? '';
  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setAnswer(null);
    try {
      await schedulingApi.saveRecap(sessionId, { recap: words || null });
      void HapticService.success();
      void cache.invalidateQueries({ queryKey: ['scheduling', 'sessions'] });
      if (open.current) onSaved(words || null);
    } catch (err) {
      const why = refusal(err);
      void HapticService.error();
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(why); // Android says a live region by itself
      setAnswer(why);
      setSaving(false);
    } finally {
      busy.current = false;
    }
  };
  const close = () => { if (!busy.current) onClose(words === before ? undefined : text); };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={[s.scrim, { backgroundColor: sc.overlay }]} testID="recap-lift">
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} importantForAccessibility="no" testID="recap-scrim" />
        <View ph-no-capture accessibilityViewIsModal style={[s.sheet, { backgroundColor: sc.bgPrimary }]} testID="recap-sheet">
          <ScrollView
            {...boxInView} ref={ref} onLayout={(e) => {
              boxInView.onLayout(e);
              if (answer) ref.current?.scrollToEnd({ animated: false }); // the answer took room: the box comes whole over it
            }}
            bounces={false} keyboardShouldPersistTaps="handled" style={s.room} contentContainerStyle={s.page} testID="recap-room"
          >
            <View style={[s.grab, { backgroundColor: sc.border }]} />
            <View style={s.head}>
              <Text accessibilityRole="header" style={[typography.h2, s.title, { color: sc.textPrimary }]}>{`Recap for ${first}`}</Text>
              <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" style={s.close} testID="recap-close">
                <Ionicons name="close" size={24} color={sc.textPrimary} />
              </Pressable>
            </View>
            <Text style={[typography.bodySmall, s.grey]}>{`${first === 'this client' ? 'This client' : first} reads this under the session in Calendar.`}</Text>
            <TextInput
              value={text} onChangeText={(now) => { if (!busy.current) setText(now); }} maxLength={MAX} multiline autoFocus textAlignVertical="top"
              accessibilityLabel={`Recap for ${first}`} testID="recap-text"
              style={[s.box, { maxHeight: Math.max(120, Math.min(240, height * 0.3)), color: sc.textPrimary, backgroundColor: sc.bgSurface, borderColor: sc.border }]}
            />
            {text.length >= COUNT_FROM ? <Text style={[typography.bodySmall, s.grey, s.count]} testID="recap-count">{`${thousands(text.length)} of ${thousands(MAX)}`}</Text> : null}
          </ScrollView>
          <View style={[s.foot, { paddingBottom: (typing ? 0 : bottom) + spacing.md }]}>
            {answer ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6} style={[typography.bodySmall, s.grey]} testID="recap-answer">{answer}</Text> : null}
            <PrimaryButton label={!words && before ? 'Remove recap' : 'Save'} onPress={() => void save()} disabled={words === before} loading={saving} haptic={false} testID="recap-save" />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'hidden' },
  room: { flexGrow: 0 },
  page: { paddingHorizontal: layout.gutter, paddingBottom: spacing.xs, gap: spacing.xs },
  grab: { width: 40, height: 5, borderRadius: radius.chip, alignSelf: 'center', marginTop: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1 },
  close: { width: layout.touchMin, height: layout.touchMin, alignItems: 'flex-end', justifyContent: 'center' },
  grey: { color: colors.graphite },
  box: { ...typography.body, minHeight: 120, marginTop: spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input, paddingHorizontal: 14, paddingTop: spacing.md, paddingBottom: spacing.md },
  count: { textAlign: 'right' },
  foot: { flexShrink: 0, paddingHorizontal: layout.gutter, paddingTop: spacing.md, gap: spacing.sm },
});
