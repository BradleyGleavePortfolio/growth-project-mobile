/**
 * NAMES-OPT-IN: where a client says who may read their full name. Other clients of the coach read the first name until the
 * client says yes, here or on the sheet; the coach always reads the full name.
 *
 * - FullNameRow, the quiet row over Community safety on Community home: the switch, and the name others read now. That
 *   name is the server's answer, never what was only tapped.
 * - FullNameAsk, once, the first time a client opens a space for all of the coach's clients, from an answer the server gave
 *   on this visit. The first name is the filled button; Android's Back, a tap outside and VoiceOver's scrub keep the first name
 *   too. An answer that did not reach the server is asked again on a later visit; only a yes waits for the server here, because
 *   only a yes changes anything. While it waits the sheet can still be closed: the yes goes on, and the row says what came of it.
 * Neither draws anything while the server has nothing to choose (useFullNameChoice).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFullNameChoice } from '../../hooks/useFullNameChoice';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { colors, forestPop as fp, neutral, radius, typography, withAlpha } from '../../theme/tokens';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import SpaceGlyph from './SpaceGlyph';
import { tileFor } from './space-chat/SpaceChatRow';

export const FULL_NAME_COPY = {
  row: 'Show my full name',
  off: (first: string) => `Other clients see “${first}”.`,
  on: (full: string) => `Other clients see “${full}” in spaces open to all of them.`,
  title: 'Your name in this space',
  now: 'Other clients see',
  body: (full: string) => `This space is open to all of your coach’s clients. Show them your full name, ${full}, only if you want to.`,
  keep: 'Keep first name',
  show: 'Show my full name',
  foot: 'Your coach always sees your full name. Change this any time at the bottom of the Community page.',
  failed: 'Could not save your preference. Try again.', // the leaderboard settings' own words
} as const;

const Problem = ({ testID }: { testID: string }): React.ReactElement => (
  <Text style={s.problem} accessibilityRole="alert" accessibilityLiveRegion="polite" testID={testID}>{FULL_NAME_COPY.failed}</Text>
);

export function FullNameRow(): React.ReactElement | null {
  const { choice, on, saving, failed, save } = useFullNameChoice();
  if (!choice) return null;
  const now = choice.on ? FULL_NAME_COPY.on(choice.full_name) : FULL_NAME_COPY.off(choice.first_name);
  const turn = (next: boolean) => {
    void HapticService.selection();
    void save(next);
  };
  return (
    <View testID="full-name-row">
      {/* The whole row is the switch for a finger; a screen reader reads the name others see now, then the switch. */}
      <Pressable accessible={false} disabled={saving} onPress={() => turn(!on)} style={s.row} testID="full-name-row-press">
        <SpaceGlyph name="person" size={18} color={fp.n700} />
        <View style={s.words}>
          <Text style={s.label} accessible={false} importantForAccessibility="no">{FULL_NAME_COPY.row}</Text>
          <Text style={s.now} testID="full-name-row-now">{now}</Text>
        </View>
        <Switch value={on} onValueChange={turn} disabled={saving} accessibilityLabel={FULL_NAME_COPY.row}
          trackColor={{ false: fp.sageLine, true: fp.forest }} thumbColor={neutral[0]} ios_backgroundColor={fp.sageLine} testID="full-name-switch" />
      </Pressable>
      {failed ? <View style={s.under}><Problem testID="full-name-row-problem" /></View> : null}
    </View>
  );
}

/** `onDone`: answered or put away on this visit. The page draws it only for a client let into a space for all clients. */
export function FullNameAsk({ onDone }: { onDone: () => void }): React.ReactElement | null {
  const insets = useSafeAreaInsets();
  const viewer = useCurrentUser();
  const { choice, readAt, reread, saving, save } = useFullNameChoice();
  const [opened] = useState(Date.now);
  const [mine, setMine] = useState<'saving' | 'failed' | null>(null);
  // Answered on another phone, or the coach changed, since the last read: the server is asked before the client is.
  const old = !!choice && !choice.asked && readAt < opened;
  useEffect(() => { if (old) void reread(); }, [old, reread]);
  const question = useRef<string | undefined>(undefined);
  if (!old) question.current ??= choice?.mark;
  // Another coach while the sheet is open is another question, for a later visit; a save from another page is an answer.
  if (!choice || old || choice.mark !== question.current || (mine !== 'saving' && (choice.asked || saving))) return null;
  const keep = () => {
    onDone();
    void save(false); // nothing while a yes is on its way
  };
  const show = async () => {
    setMine('saving');
    if (await save(true)) onDone();
    else setMine('failed');
  };
  const tile = tileFor(viewer?.id ?? '');
  return (
    <Modal transparent visible animationType="slide" statusBarTranslucent onRequestClose={keep} testID="full-name-ask-modal">
      <View style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={keep} accessible={false} importantForAccessibility="no" testID="full-name-ask-scrim" />
        <View style={s.sheet} accessibilityViewIsModal onAccessibilityEscape={keep} testID="full-name-ask">
          <View style={s.grab} />
          <ScrollView style={s.scroll} contentContainerStyle={{ paddingBottom: insets.bottom + 16 }} alwaysBounceVertical={false} showsVerticalScrollIndicator={false}>
            <Text style={s.title} accessibilityRole="header">{FULL_NAME_COPY.title}</Text>
            <View style={s.panel} accessible accessibilityLabel={`${FULL_NAME_COPY.now} ${choice.first_name}`} testID="full-name-ask-now">
              <View style={[s.tile, { backgroundColor: tile.bg }, tile.edge ? { borderWidth: 1, borderColor: tile.edge } : null]}>
                <Text style={[s.initial, { color: tile.fg }]}>{choice.first_name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={s.words}>
                <Text style={s.nowLabel}>{FULL_NAME_COPY.now}</Text>
                <Text style={s.nowName}>{choice.first_name}</Text>
              </View>
            </View>
            <Text style={s.body}>{FULL_NAME_COPY.body(choice.full_name)}</Text>
            {mine === 'failed' ? <View style={s.over}><Problem testID="full-name-ask-problem" /></View> : null}
            <PrimaryButton label={FULL_NAME_COPY.keep} onPress={keep} disabled={mine === 'saving'} wrap testID="full-name-ask-keep" />
            <TouchableOpacity onPress={() => void show()} disabled={mine === 'saving'} accessibilityRole="button" accessibilityLabel={FULL_NAME_COPY.show}
              accessibilityState={{ disabled: mine === 'saving', busy: mine === 'saving' }} style={s.outline} testID="full-name-ask-show">
              <Text style={s.outlineText}>{FULL_NAME_COPY.show}</Text>
            </TouchableOpacity>
            <Text style={s.foot}>{FULL_NAME_COPY.foot}</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const TILE = 40;
const s = StyleSheet.create({
  // Community home's own quiet row (CommunityHomeScreen `safety`), with the switch at its end.
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 20, paddingVertical: 8 },
  words: { flex: 1, minWidth: 0 },
  label: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.ink },
  now: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: fp.n700 },
  under: { paddingLeft: 50, paddingRight: 20, paddingBottom: 8 },
  over: { marginBottom: 12 },
  problem: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, color: fp.ink },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.4) },
  sheet: { maxHeight: '92%', backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 8 },
  scroll: { flexGrow: 0 },
  grab: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 14, backgroundColor: fp.sageLine },
  title: { fontFamily: 'CormorantGaramond_400Regular', fontSize: 28, lineHeight: 34, color: fp.ink },
  panel: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, padding: 14, borderRadius: radius.input, backgroundColor: fp.sage },
  tile: { width: TILE, height: TILE, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 20 },
  nowLabel: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: fp.n700 },
  nowName: { fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 23, color: fp.ink },
  body: { ...typography.body, color: fp.ink, marginTop: 16, marginBottom: 20 },
  outline: { minHeight: 54, marginTop: 10, paddingHorizontal: 16, paddingVertical: 12, borderRadius: radius.button, borderWidth: 1, borderColor: fp.forest, alignItems: 'center', justifyContent: 'center' },
  outlineText: { fontFamily: 'Inter_500Medium', fontSize: 16, lineHeight: 21, color: fp.forest, textAlign: 'center' },
  foot: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, color: fp.n700, marginTop: 16, textAlign: 'center' },
});
