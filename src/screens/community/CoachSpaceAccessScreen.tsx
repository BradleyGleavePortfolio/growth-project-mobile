/**
 * CoachSpaceAccessScreen (COACH-SPACE-ACCESS-M; C6CHAT-S-V2 k04): Who has access, for one space, in the shared Screen
 * wrapper (its top bar the header: Back and the space's name). Route CoachSpaceAccess { cohortId, cohortName? },
 * registered with the S v2 Home; Space settings' Visibility and Members rows both open it, so there is one list.
 *
 * Top to bottom: WHO HAS ACCESS; the current choice as k04's sage card: "Included with a
 * package" with the names of its packages and "Access ends on its own when a client's package ends.", "All my
 * clients" or "Public on TGP" with their v2 lines (a 'members' space, hand-picked before visibility, draws no card);
 * Change visibility (New space's v2 and v3 for this space, CoachNewSpaceScreen's `edit`), except for a public space
 * (switching to or from Public is COACH-PUBLIC-SPACE-M's); "{n} members" and a row per person but the coach, by name:
 * a letter tile, the name and, for a package member, "{package} · until {date}" from the roster's access (the package
 * alone with no end date). A member with a membership row has a menu, "Options for {name}", whose one entry, Remove,
 * goes through the confirm and then DELETE (useRemoveMember: the row leaves at
 * once and comes back if refused, with the shared community words). A person the rule lets in with no row has no
 * menu: the server has nothing to remove (community-cohort-members.service.ts remove, 404).
 * Last, Add a client (AddClientSheet), except for a public space, where the link is the way in. Under it one line says
 * what came of it, from the list read again after the add, and it goes as soon as the list says otherwise. It is the end
 * of the page, and the page goes there when it comes: on a long list it would stand under the edge.
 *
 * A person the coach blocked keeps their row, with Remove (#ALM-E243): "Blocked" stands where why they are in stood, at once
 * and with no new read (useBlockedUsersStore; the server's list holds them too). Community safety is where a block ends.
 * States: the s01 still skeleton ("Loading your community"); s03 (its cloud tile, words and Try again, as the Home
 * draws it) when the space or its roster does not load (an error tick when the retry fails too). The package names
 * come from the coach's own package list; a name it does not hold is left out, never guessed.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Modal, Platform, Pressable, StyleSheet, Text, View, type ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import HapticPressable from '../../components/HapticPressable';
import AddClientSheet from '../../components/community/coach/AddClientSheet';
import ConfirmModal from '../../components/community/coach/ConfirmModal';
import { SettingsBar, SpaceGlyph, type SpaceGlyphName } from '../../components/community/coach/SpaceFormParts';
import { Screen, useScreenInsets } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { coachCommunityKeys, useCoachCohortDetail, useRemoveMember } from '../../hooks/useCoachCommunity';
import type { AddAnswer, AddCame, AddedClient } from '../../hooks/useCoachSpaceSettings';
import type { CoachCohortMember } from '../../api/coachCommunityApi';
import { describeCommunityFailure } from '../../api/communityErrors';
import { coachPackagesApi } from '../../api/packagesApi';
import { useNextWindow } from '../../hooks/useNextWindow';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { brand, colors, forestPop as fp, layout, radius, semantic, typography, withAlpha } from '../../theme/tokens';
import type { CoachCommunityNav, CoachCommunityRoute, SpaceAccessEdit } from './coachCommunityNavTypes';
import { addedLine } from './spaceSettings';

type Choice = { icon: SpaceGlyphName; title: string; line: string };

/** The current choice, in v2's and k04's words; 'members' or any other value draws no card. */
const CHOICES: Record<string, Choice> = {
  package: { icon: 'box', title: 'Included with a package', line: "Access ends on its own when a client's package ends." },
  clients: { icon: 'people', title: 'All my clients', line: 'Every client you coach now. Access ends when they stop being your client.' },
  public: { icon: 'globe', title: 'Public on TGP', line: 'Anyone on TGP can join from your link. They stay until they leave or you remove them.' },
};
/** Change visibility edits these; a public space changes with COACH-PUBLIC-SPACE-M. */
const CHANGEABLE = new Set(['clients', 'package', 'members']);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Dec 9" on this phone's calendar; null for no date or one that does not read. */
function shortDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
const membersLine = (n: number) => `${n} ${n === 1 ? 'member' : 'members'}`;

/** A remove that failed: the shared community words (alertCoachFailure's), as the K2 cohort page. */
function alertRemoveFailure(err: unknown): void {
  const f = describeCommunityFailure(err, 'moderate');
  Alert.alert(f.title, f.message);
}

export default function CoachSpaceAccessScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const route = useRoute<CoachCommunityRoute<'CoachSpaceAccess'>>();
  const cohortId = route.params?.cohortId ?? '';
  const detail = useCoachCohortDetail(cohortId);
  const remove = useRemoveMember(cohortId);
  const packages = useQuery({
    queryKey: [...coachCommunityKeys.all, 'packages'],
    queryFn: async () => (await coachPackagesApi.list()).data,
    staleTime: 60_000,
  });
  const blocked = useBlockedUsersStore((st) => st.blocked);
  const { bottom } = useScreenInsets();
  const menu = useNextWindow<CoachCohortMember>();
  const [pending, setPending] = useState<CoachCohortMember | null>(null);
  const adding = useNextWindow<true>();
  const [added, setAdded] = useState<(AddedClient & { came: AddCame }) | null>(null);
  const page = useRef<ScrollView>(null);
  const reduceMotion = useReducedMotion();

  const cohort = detail.data?.cohort;
  const name = cohort?.name ?? route.params?.cohortName ?? '';
  const titles = new Map((packages.data ?? []).map((p) => [p.id, p.title] as const));
  const blockedIds = new Set(blocked.map((b) => b.id));
  // The coach is the one looking, so the coach's own row is not listed.
  const rows = (detail.data?.members ?? []).filter((m) => m.role !== 'owner').sort((a, b) => a.name.localeCompare(b.name));
  const visibility = cohort?.visibility ?? '';
  const choice = CHOICES[visibility];
  const linked = cohort?.package_ids ?? [];
  const packageNames = linked.map((id) => titles.get(id)).filter((t): t is string => !!t).join(', ');

  const retry = async () => {
    const r = await detail.refetch();
    if (r.isError) void HapticService.error();
  };
  const changeVisibility = () => {
    if (!cohort) return;
    const edit: SpaceAccessEdit = { cohortId, name: cohort.name, visibility, packageIds: linked };
    navigation.navigate('CoachCommunityNewSpace', { edit });
  };
  const confirmRemove = () => {
    if (!pending) return;
    remove.mutate(pending.user_id, {
      onError: alertRemoveFailure,
      onSettled: () => setPending((asked) => (asked === pending ? null : asked)), // never the question asked since
    });
  };

  // In a public space a removed person can come back by the link; anywhere else only the coach lets them in again.
  const removed = visibility === 'public' ? `They leave ${name}. The link still lets anyone join.` : 'They can no longer open it.';
  const lineOf = (a: { name: string; came: AddCame }) => addedLine(a.name, name, a.came);
  const onAnswer = (answer: AddAnswer, who: AddedClient) => {
    if ('unread' in answer) {
      const f = describeCommunityFailure(answer.unread, 'load_space');
      Alert.alert(f.title, f.message);
      return;
    }
    const now = { ...who, came: answer.came };
    setAdded(now);
    if (now.came === 'in') void HapticService.success();
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(lineOf(now)); // Android reads the live line
  };
  // Only while the list says the same: a person removed or blocked since takes the line along.
  const told = added && !blockedIds.has(added.id) && rows.some((m) => m.user_id === added.id) === (added.came === 'in') ? added : null;
  const line = told ? lineOf(told) : null;
  // A frame later: an Android phone scrolls before it draws what is new, and would stop at the old end (as useAnswerInSight).
  useEffect(() => {
    if (!line) return undefined;
    const frame = requestAnimationFrame(() => page.current?.scrollToEnd({ animated: !reduceMotion }));
    return () => cancelAnimationFrame(frame);
  }, [line, reduceMotion]);

  let body: React.ReactNode;
  if (detail.isLoading) {
    body = (
      <View accessible accessibilityLabel="Loading your community" accessibilityState={{ busy: true }} style={s.loading} testID="space-access-loading">
        <View style={s.skCard} />
        {[0, 1, 2, 3].map((n) => <View key={n} style={s.skRow} />)}
      </View>
    );
  } else if (!detail.data) {
    body = (
      <View style={s.error} testID="space-access-error">
        <View style={s.errorTile}>
          <Ionicons name="cloud-offline-outline" size={30} color={fp.forest} />
        </View>
        <Text style={s.errorText}>Your community did not load. Check your connection, then try again.</Text>
        <PrimaryButton label="Try again" onPress={() => void retry()} style={s.retry} testID="space-access-retry" />
      </View>
    );
  } else {
    body = (
      <>
        <Text style={s.eyebrow}>Who has access</Text>
        {choice ? (
          <View style={s.choice} testID="space-access-choice">
            <View style={s.choiceTile}>
              <SpaceGlyph name={choice.icon} size={22} color={fp.onDeep} />
            </View>
            <View style={s.words}>
              <Text style={s.choiceTitle}>{choice.title}</Text>
              {visibility === 'package' && packageNames ? <Text style={s.choiceNames}>{packageNames}</Text> : null}
              <Text style={s.choiceLine}>{choice.line}</Text>
            </View>
          </View>
        ) : null}
        {CHANGEABLE.has(visibility) ? (
          <HapticPressable intent="light" onPress={changeVisibility} accessibilityRole="button" accessibilityLabel="Change visibility"
            style={s.change} testID="space-access-change">
            <Text style={s.changeText}>Change visibility</Text>
          </HapticPressable>
        ) : null}
        <Text style={s.eyebrow}>{membersLine(rows.length)}</Text>
        {rows.map((m) => {
          const access = m.access;
          const pkg = access?.reason === 'package' && access.package_id ? titles.get(access.package_id) : undefined;
          const until = shortDate(access?.until ?? null);
          const why = blockedIds.has(m.user_id) ? 'Blocked' : pkg ? (until ? `${pkg} · until ${until}` : pkg) : null;
          const removable = m.role === 'client' && m.id != null;
          return (
            <View key={m.user_id} style={s.member} testID={`space-access-member-${m.user_id}`}>
              <View style={s.letter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text style={s.letterText} maxFontSizeMultiplier={1.3}>{(m.name.trim()[0] ?? '?').toUpperCase()}</Text>
              </View>
              <View style={s.words} accessible accessibilityLabel={why ? `${m.name}, ${why}` : m.name}>
                <Text style={s.memberName}>{m.name}</Text>
                {why ? <Text style={s.memberWhy}>{why}</Text> : null}
              </View>
              {removable ? (
                <HapticPressable intent="light" onPress={() => { setPending(null); menu.open(m); }} accessibilityRole="button"
                  accessibilityLabel={`Options for ${m.name}`} style={s.more} testID={`space-access-options-${m.user_id}`}>
                  <SpaceGlyph name="more" size={22} color={fp.forest} />
                </HapticPressable>
              ) : null}
            </View>
          );
        })}
        {visibility !== 'public' ? (
          <HapticPressable intent="light" onPress={() => { setAdded(null); adding.open(true); }} accessibilityRole="button" accessibilityLabel="Add a client"
            style={s.member} testID="space-access-add">
            <View style={s.letter}><SpaceGlyph name="plus" size={20} color={fp.forest} /></View>
            <Text style={[s.memberName, s.words, s.add]}>Add a client</Text>
          </HapticPressable>
        ) : null}
        {line ? <Text style={s.told} accessibilityLiveRegion="polite" testID="space-access-said">{line}</Text> : null}
      </>
    );
  }

  return (
    <Screen header={<SettingsBar title={name} onBack={() => navigation.goBack()} testID="space-access" />} scrollRef={page} contentStyle={s.content} testID="coach-space-access">
      {body}
      {adding.there ? (
        <AddClientSheet key={adding.opening} cohortId={cohortId} inside={new Set((detail.data?.members ?? []).map((m) => m.user_id))}
          visible={adding.visible} onClose={() => adding.close()} onGone={adding.onGone} onAnswer={onAnswer} />
      ) : null}
      {/* The row menu: Remove only, then the confirm (no one-tap remove). The scrim is a plain Pressable filling the
          modal, as the K2 cohort page's sheet. */}
      <Modal key={menu.opening} visible={menu.visible} transparent animationType="fade" onRequestClose={() => menu.close()}
        onDismiss={menu.onGone} testID="space-access-menu">
        <View style={[s.sheetRoot, { paddingBottom: 16 + bottom }]}>
          <Pressable onPress={() => menu.close()} accessibilityRole="button" accessibilityLabel="Dismiss"
            style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(fp.ink, 0.45) }]} testID="space-access-menu-dismiss" />
          <View style={s.sheet}>
            <HapticPressable intent="warning" onPress={() => { if (menu.visible) menu.close(() => setPending(menu.of)); }} accessibilityRole="button"
              accessibilityLabel="Remove" style={s.sheetItem} testID="space-access-remove">
              <Text style={[s.sheetItemText, { color: semantic.danger.fg }]}>Remove</Text>
            </HapticPressable>
          </View>
        </View>
      </Modal>
      <ConfirmModal visible={pending != null} title="Remove this client"
        body={pending ? `Remove ${pending.name} from ${name}? ${removed}` : undefined}
        confirmLabel="Remove" variant="destructive" busy={remove.isPending} onConfirm={confirmRemove}
        onCancel={() => setPending(null)} testID="space-access-remove-confirm" />
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 0 },
  eyebrow: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 12, lineHeight: 15, letterSpacing: 1.1, color: brand[500], paddingTop: 14, paddingBottom: 6 },
  choice: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, borderRadius: radius.card, backgroundColor: fp.sage, marginTop: 4, marginBottom: 8 },
  choiceTile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: fp.forest },
  words: { flex: 1 },
  choiceTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: fp.ink },
  choiceNames: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: colors.charcoal },
  choiceLine: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, color: fp.n700, marginTop: 4 },
  change: { minHeight: layout.touchMin, marginBottom: 4, borderRadius: radius.button, borderWidth: 1.5, borderColor: fp.forest, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  changeText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.forest, textAlign: 'center' },
  member: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  letter: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: fp.sage },
  letterText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: fp.forest },
  memberName: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 20, color: fp.ink },
  memberWhy: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 17, color: fp.brand400 },
  more: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  add: { color: fp.forest },
  told: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: colors.charcoal, paddingTop: 4 },
  loading: { gap: 12, marginTop: 16 },
  skCard: { height: 112, borderRadius: 16, backgroundColor: fp.sage },
  skRow: { height: 56, borderRadius: 12, backgroundColor: fp.sage },
  error: { alignItems: 'center', paddingTop: 40, gap: 16 },
  errorTile: { width: 64, height: 64, borderRadius: 16, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center' },
  errorText: { ...typography.body, color: fp.ink, textAlign: 'center' },
  retry: { alignSelf: 'stretch' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 16 },
  sheet: { borderRadius: 16, backgroundColor: fp.surface, overflow: 'hidden' },
  sheetItem: { minHeight: 56, justifyContent: 'center', paddingHorizontal: 20 },
  sheetItemText: { fontFamily: 'Inter_600SemiBold', fontSize: 17 },
});
