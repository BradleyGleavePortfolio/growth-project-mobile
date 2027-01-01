/**
 * CALL-PAGE: one private note, over the tabs, mounted for one visit. There is no Save to forget: Done, Back, Android's Back and leaving
 * the app all keep what is written, under the one id this visit has, so that it is one note however often it is kept.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Modal, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import type { CallNote } from '../../../api/callPageApi';
import HapticPressable from '../../../components/HapticPressable';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography } from '../../../theme/tokens';
import { PrimaryButton, Screen, TextLink, useWindowInsets } from '../../../ui';
import { StyleCSwitchRow } from '../../../ui/layout/StyleCYouPage';
import { generateIdempotencyKey } from '../../../utils/idempotency';
import { NOTE_MAX, deleteNote, saveNote } from './notes';

/** `note`: the one to change; without it a new one. `who`: the client's first name. */
export default function CallNotePage({ clientId, who, note, onClose }: { clientId: string; who: string; note?: CallNote; onClose: () => void }) {
  const { semanticColors: sc } = useTheme();
  const windowTop = useWindowInsets().top;
  const { height } = useWindowDimensions();
  const still = useReducedMotion();
  const [id] = useState(() => note?.id ?? generateIdempotencyKey());
  const [written_at] = useState(() => note?.written_at ?? new Date().toISOString());
  const [body, setBody] = useState(note?.body ?? '');
  const [agreed, setAgreed] = useState(note?.agreed ?? false);
  const kept = useRef(note);
  const keep = useRef(() => undefined as void);
  keep.current = () => {
    const now = { id, body: body.trim(), agreed, written_at };
    const was = kept.current;
    if (now.body ? now.body === was?.body && agreed === was.agreed : !was || !!note) return; // as it was, or nothing written
    kept.current = now.body ? now : undefined;
    if (now.body) saveNote(clientId, now, !note);
    else deleteNote(clientId, now); // new, kept when the app was left, and taken back since
  };
  useEffect(() => {
    const left = AppState.addEventListener('change', (state) => { if (state !== 'active') keep.current(); });
    return () => { left.remove(); keep.current(); };
  }, []);
  const ask = () => Alert.alert('Delete this note?', 'It cannot be brought back.', [
    { text: 'Keep it', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => { if (note) { deleteNote(clientId, note); keep.current = () => undefined; } onClose(); } },
  ]);

  const green = { backgroundColor: sc.surface.masthead };
  const title = `Your note on ${who}`;
  const bar = (
    <View style={[s.bar, green, { paddingTop: windowTop + spacing.xs }]}>
      <HapticPressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={s.back} testID="call-note-back">
        <Ionicons name="chevron-back" size={26} color={sc.textOnAccent} />
      </HapticPressable>
    </View>
  );
  return (
    <Modal visible animationType={still ? 'none' : 'slide'} presentationStyle="fullScreen" statusBarTranslucent backdropColor={sc.bgPrimary} onRequestClose={onClose} testID="call-note">
      <StatusBar style="light" />
      <Screen inModal edges={['bottom']} header={bar} contentStyle={s.content} testID="call-note-page"
        footer={<PrimaryButton label="Done" disabled={!!note && !body.trim()} onPress={onClose} testID="call-note-done" />}>
        <View style={[s.top, green]}>
          <View style={[s.pulled, green]} />
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={[typography.h1, s.title, { color: sc.textOnAccent }]}>{title}</Text>
          <Text maxFontSizeMultiplier={1.6} style={[typography.bodySmall, { color: sc.textOnMastheadMuted }]}>Only you see it</Text>
        </View>
        <TextInput accessibilityLabel={title} value={body} maxLength={NOTE_MAX} multiline autoFocus={!note} selectionColor={sc.accent} onChangeText={setBody} testID="call-note-box"
          style={[typography.body, s.box, { color: sc.textPrimary, backgroundColor: sc.bgSurface, borderColor: sc.accent, maxHeight: Math.max(BOX, height * 0.36) }]} />
        {body.length >= NOTE_MAX ? <Text accessibilityLiveRegion="polite" style={[typography.bodySmall, s.under, { color: sc.textMuted }]}>A note holds 2,000 letters.</Text> : null}
        <View style={s.agreed}>
          <StyleCSwitchRow label="Agreed on the call" detail="Shown under Agreed last time" on={agreed} onChange={setAgreed} />
        </View>
        {note ? <TextLink label="Delete note" underline={false} onPress={ask} testID="call-note-delete" /> : null}
      </Screen>
    </Modal>
  );
}

const BOX = 148; // a longer note grows it, then scrolls in it, so that it ends above the keyboard
const s = StyleSheet.create({
  content: { paddingHorizontal: 0, gap: spacing.md },
  bar: { paddingLeft: layout.gutter - 14, paddingBottom: spacing.xs },
  back: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  top: { paddingHorizontal: layout.gutter, paddingBottom: 20, gap: 3, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  pulled: { position: 'absolute', top: -600, height: 601, left: 0, right: 0 }, // an iPhone page can be pulled down past its top
  title: { fontFamily: 'CormorantGaramond_500Medium', fontWeight: '500', letterSpacing: -0.2 },
  box: { minHeight: BOX, borderWidth: 1, borderRadius: radius.card, marginHorizontal: layout.gutter, marginTop: spacing.sm, paddingHorizontal: 18, paddingVertical: 16, textAlignVertical: 'top' },
  under: { marginHorizontal: layout.gutter },
  agreed: { marginHorizontal: layout.gutter - 16 }, // the row brings 16 of its own
});
