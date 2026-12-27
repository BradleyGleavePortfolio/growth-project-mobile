/**
 * AddClientSheet (COACH-SPACE-SETTINGS-M): Who has access' "Add a client". The coach's own clients who are not in the
 * space, A to Z, each one tap from being in it: also the only way back for someone the coach removed. The names are the
 * coach's roster (useDmRoster, one read with New message); an archived client, one with no name yet and one the coach
 * blocked (KT-2) are not offered. A search box stands from SEARCH_FROM clients on, and the sheet then keeps its height
 * while the list narrows. One request for each tap (user_id, never an email; nobody is sent anything). When it lands the
 * sheet closes and the page says what the list holds; a refusal says why and the sheet stays. The space above the sheet,
 * Android Back and the VoiceOver escape close it. In the style of p1, the invite sheet.
 */
import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticPressable from '../../HapticPressable';
import { CARET, SpaceGlyph } from './SpaceFormParts';
import { QuietError } from '../../../ui/states/QuietStates';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { KeyboardAvoidingView } from '../../../ui/layout/KeyboardAvoidingView';
import { useWindowInsets } from '../../../ui/layout/ScreenArea';
import { describeCommunityFailure } from '../../../api/communityErrors';
import { useAddClient, type AddAnswer, type AddedClient } from '../../../hooks/useCoachSpaceSettings';
import { rosterOf, useDmRoster } from '../../../screens/community/coach-dm/coachDm';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { colors, forestPop as fp, layout, neutral, radius, withAlpha } from '../../../theme/tokens';

const SEARCH_FROM = 8;

export interface AddClientSheetProps {
  cohortId: string;
  /** Everybody the space's list holds now, by user id. */
  inside: ReadonlySet<string>;
  visible: boolean;
  onClose: () => void;
  /** An iPhone says that the sheet has left (Modal's onDismiss). */
  onGone: () => void;
  onAnswer: (answer: AddAnswer, who: AddedClient) => void;
}

export default function AddClientSheet({ cohortId, inside, visible, onClose, onGone, onAnswer }: AddClientSheetProps): React.ReactElement {
  const { bottom } = useSafeAreaInsets();
  const { top } = useWindowInsets();
  const roster = useDmRoster();
  const blocked = useBlockedUsersStore((st) => st.blocked);
  const [query, setQuery] = useState('');
  const sending = useRef(false);
  const add = useAddClient(cohortId, {
    onSuccess: onAnswer,
    onError: (err) => {
      const f = describeCommunityFailure(err, 'moderate');
      Alert.alert(f.title, f.message);
      void HapticService.error();
    },
  });

  const clients = useMemo(() => [...rosterOf(roster.data)].flatMap(([id, r]) => (r.archived || !r.name ? [] : [{ id, name: r.name }])), [roster.data]);
  const offered = clients.filter((c) => !inside.has(c.id) && !blocked.some((b) => b.id === c.id)).sort((a, b) => a.name.localeCompare(b.name));
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = offered.filter((c) => words.every((w) => c.name.toLowerCase().includes(w)));
  const search = offered.length >= SEARCH_FROM;
  const busy = add.isPending ? add.variables.id : null;

  const send = (who: AddedClient) => {
    if (sending.current) return;
    sending.current = true;
    add.mutate(who, { onSuccess: onClose, onSettled: () => { sending.current = false; } });
  };

  let body: React.ReactNode;
  if (!roster.data) {
    body = roster.isError ? (
      <View style={s.pad}>
        <QuietError message="Clients did not load. Check the connection and try again." onRetry={() => void roster.refetch()} retrying={roster.isFetching}
          layout="inline" testID="add-client-error" />
      </View>
    ) : <ActivityIndicator style={s.loading} color={fp.forest} accessibilityLabel="Loading your clients" testID="add-client-loading" />;
  } else if (shown.length === 0) {
    const line = offered.length > 0 ? `No clients match "${query.trim()}".` : clients.length > 0 ? 'Every client of yours is in this space.' : 'No clients yet';
    body = <Text style={s.line} accessibilityLiveRegion="polite">{line}</Text>;
  } else {
    body = (
      <ScrollView style={s.list} keyboardShouldPersistTaps="handled">
        {shown.map((c) => (
          <HapticPressable key={c.id} intent="light" onPress={() => send(c)} disabled={!!busy} accessibilityRole="button" accessibilityLabel={c.name}
            accessibilityState={{ disabled: !!busy, busy: busy === c.id }} style={s.row} testID={`add-client-row-${c.id}`}>
            <View style={s.letter}><Text style={s.letterText} maxFontSizeMultiplier={1.3}>{c.name[0].toUpperCase()}</Text></View>
            <Text style={s.name}>{c.name}</Text>
            <View style={s.end}>{busy === c.id ? <ActivityIndicator color={fp.forest} /> : <SpaceGlyph name="plus" size={22} color={fp.forest} />}</View>
          </HapticPressable>
        ))}
      </ScrollView>
    );
  }

  return (
    <Modal transparent visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose} onDismiss={onGone} testID="add-client-modal">
      <KeyboardAvoidingView style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no" testID="add-client-scrim" />
        <View style={[s.sheet, search && s.tall, { marginTop: top + 24, paddingBottom: Math.max(bottom, 16) }]} accessibilityViewIsModal onAccessibilityEscape={onClose} testID="add-client-sheet">
          <View style={s.grab} />
          <Text style={s.title} accessibilityRole="header">Add a client</Text>
          {search ? (
            <View style={s.search}>
              <SpaceGlyph name="search" size={20} color={fp.forest} />
              <TextInput value={query} onChangeText={setQuery} placeholder="Search clients" placeholderTextColor={fp.n700} accessibilityLabel="Search clients"
                autoCorrect={false} returnKeyType="search" {...CARET} clearButtonMode="while-editing" style={s.input} testID="add-client-search" />
            </View>
          ) : null}
          {body}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.4) },
  sheet: { flexShrink: 1, backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 8 },
  tall: { flexGrow: 1 },
  grab: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', backgroundColor: fp.sageLine, marginBottom: 10 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 22, color: fp.ink, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 8 },
  search: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 14, borderRadius: radius.input, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0] },
  input: { flex: 1, minWidth: 0, minHeight: layout.touchMin, fontFamily: 'Inter_400Regular', fontSize: 16, color: fp.ink },
  list: { flexShrink: 1 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: 16 },
  letter: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: fp.sage },
  letterText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: fp.forest },
  name: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 20, color: fp.ink },
  end: { width: layout.touchMin, alignItems: 'center' },
  pad: { paddingHorizontal: 20, paddingVertical: 12 },
  loading: { paddingVertical: 32 },
  line: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.n700, paddingHorizontal: 20, paddingVertical: 16 },
});
