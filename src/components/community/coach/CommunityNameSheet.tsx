/**
 * CommunityNameSheet (COACH-COMMUNITY-NAME-M; owner #DYN-E90 point 5): the coach names the community, once. It comes up from
 * the first row behind the name on the coach's Community Home: one field, what the name is for, Save.
 *
 * It starts with the chosen name or, while nobody has chosen one, with the name the server suggests (the business name of
 * the sign-up). A name has 2 to 60 characters, counted as a person counts them and without spare spaces, as the server
 * keeps it. A chosen name that did not change closes the sheet and sends nothing. A refused one stays in the field with the
 * reason under it, until the next Save. While a name is on its way nothing closes the sheet, so its answer always finds it.
 *
 * The name goes through the community's crisis check (communityCrisisLine). A refusal it marked leads with the 911 and 988
 * line; for a saved name the line waits until this window has gone on an iPhone.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CoachCommunityApiError } from '../../../api/coachCommunityApi';
import { describeCommunityFailure } from '../../../api/communityErrors';
import { useRenameCommunity } from '../../../hooks/useCoachCommunity';
import type { useNextWindow } from '../../../hooks/useNextWindow';
import { holdCrisisLine } from '../../../lib/communityCrisisLine';
import { crisisWords } from '../../../lib/crisisDial';
import { colors, forestPop as fp, gold, lightTokens, neutral, radius, voiceShades } from '../../../theme/tokens';
import { useWindowInsets } from '../../../ui';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { KeyboardAvoidingView } from '../../../ui/layout/KeyboardAvoidingView';

const MIN = 2, MAX = 60;
const RULE = `Use ${MIN} to ${MAX} characters.`; // the server's own sentence
/** As the server keeps a name. */
const tidy = (text: string) => text.trim().replace(/\s+/g, ' ');
const whyNot = (err: unknown) => (err instanceof CoachCommunityApiError && err.status === 400 ? RULE : describeCommunityFailure(err, 'challenge_action').message);

/** What the sheet starts with, and whether the coach chose it. */
export type NameNow = { text: string; named: boolean };
type Rename = ReturnType<typeof useRenameCommunity>;

function NameForm({ now, rename, sending, onDone }: { now: NameNow; rename: Rename; sending: React.RefObject<boolean>; onDone: () => void }): React.ReactElement {
  const [text, setText] = useState(now.text);
  const [typing, setTyping] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const name = tidy(text);
  const length = Array.from(name).length;
  const fits = length >= MIN && length <= MAX;
  const busy = rename.isPending;
  const why = refused ?? (length > MAX ? RULE : null);
  const words = why === null ? null : crisisWords(why);
  const spoken = words?.accessibilityLabel ?? why;
  // An iPhone does not read a live region.
  useEffect(() => {
    if (spoken && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);

  const change = (next: string) => {
    setText(next);
    if (refused === RULE) setRefused(null);
  };
  const save = () => {
    if (sending.current) return;
    if (!fits) return setRefused(RULE);
    if (now.named && name === now.text) return onDone();
    sending.current = true;
    setRefused(null);
    rename.mutate(name, {
      onSuccess: () => { void HapticService.success(); onDone(); },
      onError: (err) => { void HapticService.error(); setRefused(whyNot(err)); },
      onSettled: () => { sending.current = false; },
    });
  };

  return (
    <ScrollView style={s.body} contentContainerStyle={s.inner} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false}>
      <TextInput value={text} onChangeText={change} onSubmitEditing={save} submitBehavior="submit" returnKeyType="done" autoFocus autoCapitalize="words"
        {...(Platform.OS === 'ios' ? { selectionColor: fp.forest } : { cursorColor: fp.forest })} accessibilityLabel="Community name"
        onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} style={[s.field, typing && s.typing]} testID="community-name-field" />
      {words ? (
        <View style={s.why}>
          <Text style={s.whyText} accessibilityLiveRegion="assertive" testID="community-name-why" {...words} />
        </View>
      ) : <Text style={s.help}>Your clients see this at the top.</Text>}
      <Pressable onPress={save} disabled={!fits || busy} accessibilityRole="button" accessibilityLabel="Save" accessibilityState={{ disabled: !fits || busy, busy }}
        style={({ pressed }) => [s.save, !fits && s.saveOff, pressed && s.pressed]} testID="community-name-save">
        {busy ? <ActivityIndicator color={fp.onDeep} /> : <Text style={[s.saveText, !fits && s.saveTextOff]} maxFontSizeMultiplier={1.6}>Save</Text>}
      </Pressable>
    </ScrollView>
  );
}

export default function CommunityNameSheet({ sheet, workspaceId }: { sheet: ReturnType<typeof useNextWindow<NameNow>>; workspaceId: string | null }): React.ReactElement {
  const { top, bottom } = useWindowInsets();
  const rename = useRenameCommunity(workspaceId);
  useEffect(() => (sheet.there ? holdCrisisLine() : undefined), [sheet.there]);
  const sending = useRef(false); // known at once, before `isPending` has been drawn
  const close = () => { if (!sending.current) sheet.close(); };
  return (
    <Modal key={sheet.opening} visible={sheet.visible} onDismiss={sheet.onGone} transparent animationType="slide" statusBarTranslucent
      onRequestClose={close} testID="community-name-window">
      <KeyboardAvoidingView style={[s.room, { paddingTop: top }]}>
        <Pressable style={[StyleSheet.absoluteFill, s.scrim]} onPress={close} accessibilityRole="button" accessibilityLabel="Close" testID="community-name-scrim" />
        <View style={s.sheet} accessibilityViewIsModal onAccessibilityEscape={close} testID="community-name-sheet">
          <View style={s.handle} />
          <Text style={s.title} accessibilityRole="header">Community name</Text>
          {sheet.of ? <NameForm now={sheet.of} rename={rename} sending={sending} onDone={() => sheet.close()} /> : null}
        </View>
      </KeyboardAvoidingView>
      {/* The phone's own strip at the foot. The keyboard lies over it, so Save stands 16 above both. */}
      <View style={[s.foot, { height: bottom }]} />
    </Modal>
  );
}

const s = StyleSheet.create({
  room: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: voiceShades.scrim },
  sheet: { flexShrink: 1, paddingTop: 8, backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  handle: { width: 36, height: 5, borderRadius: 3, marginBottom: 12, alignSelf: 'center', backgroundColor: fp.sageLine },
  title: { paddingHorizontal: 16, marginBottom: 12, fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 21, color: fp.ink },
  body: { flexGrow: 0 },
  inner: { paddingHorizontal: 16, paddingBottom: 16 },
  // The words stand 14 from the outside of the edge, so they do not move when it grows from 1 to 1.5.
  field: { minHeight: 52, borderRadius: radius.input, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0], paddingHorizontal: 13, fontFamily: 'Inter_400Regular', fontSize: 16, color: fp.ink },
  typing: { borderWidth: 1.5, borderColor: fp.forest, paddingHorizontal: 12.5 },
  help: { marginTop: 8, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.n700 },
  // The space stands here and not on the words: a touch on a number is looked up without the words' own padding (crisisDial).
  why: { marginTop: 8, paddingVertical: 12, paddingHorizontal: 16, borderRadius: radius.button, borderLeftWidth: 3, borderLeftColor: gold[500], backgroundColor: colors.cream },
  whyText: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: fp.ink },
  save: { minHeight: 52, marginTop: 16, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 16, backgroundColor: fp.forest },
  saveOff: { backgroundColor: lightTokens.disabledBg },
  pressed: { opacity: 0.85 },
  saveText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.onDeep, textAlign: 'center' },
  saveTextOff: { color: lightTokens.textOnDisabled },
  foot: { backgroundColor: fp.surface },
});
