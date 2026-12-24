/**
 * CoachSpaceAccessScreen (COACH-SPACE-ACCESS-M; C6CHAT-S-V2 k04): Who has access, for one space, in the shared Screen
 * wrapper (its top bar the header: Back and the space's name). Route CoachSpaceAccess { cohortId, cohortName? },
 * registered with the S v2 Home; COACH-SPACE-SETTINGS-M's Visibility row opens it.
 *
 * Top to bottom: WHO HAS ACCESS; the current choice as the scheme's cream card (203-D40 op 1): "Included with a
 * package" with the names of its packages and "Access ends on its own when a client's package ends.", "All my
 * clients" or "Public on TGP" with their v2 lines (a 'members' space, hand-picked before visibility, draws no card);
 * Change visibility (New space's v2 and v3 for this space, CoachNewSpaceScreen's `edit`), except for a public space
 * (switching to or from Public is COACH-PUBLIC-SPACE-M's); "{n} members" and a row per person but the coach himself:
 * a letter tile, the name and, for a package member, "{package} · until {date}" from the roster's access (the package
 * alone with no end date). A member with a membership row has a menu, "Options for {name}", whose one entry, Remove,
 * goes through the confirm (main's words, as the K2 cohort page) and then DELETE (useRemoveMember: the row leaves at
 * once and comes back if refused, with the shared community words). A person the rule lets in with no row has no
 * menu: the server has nothing to remove (community-cohort-members.service.ts remove, 404).
 *
 * KT-2: a person in my block store leaves the list and the count at once (useBlockedUsersStore), with no new read.
 * States: the s01 still skeleton ("Loading your community"); s03 (its cloud tile, words and Try again, as the Home
 * draws it) when the space or its roster does not load (an error tick when the retry fails too). The package names
 * come from the coach's own package list; a name it does not hold is left out, never guessed.
 */
import React, { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import HapticPressable from '../../components/HapticPressable';
import ConfirmModal from '../../components/community/coach/ConfirmModal';
import { Screen, useScreenInsets } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { coachCommunityKeys, useCoachCohortDetail, useRemoveMember } from '../../hooks/useCoachCommunity';
import type { CoachCohortMember } from '../../api/coachCommunityApi';
import { describeCommunityFailure } from '../../api/communityErrors';
import { coachPackagesApi } from '../../api/packagesApi';
import { useNextWindow } from '../../hooks/useNextWindow';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { forestPop as fp, layout, schemeCard, semantic, typography, withAlpha } from '../../theme/tokens';
import type { CoachCommunityNav, CoachCommunityRoute, SpaceAccessEdit } from './coachCommunityNavTypes';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Choice = { icon: IconName; title: string; line: string };

/** The current choice, in v2's and k04's words; 'members' or any other value draws no card. */
const CHOICES: Record<string, Choice> = {
  package: { icon: 'cube-outline', title: 'Included with a package', line: "Access ends on its own when a client's package ends." },
  clients: { icon: 'people-outline', title: 'All my clients', line: 'Every client you coach now. Access ends when they stop being your client.' },
  public: { icon: 'globe-outline', title: 'Public on TGP', line: 'Anyone on TGP can join from your link. They stay until they leave or you remove them.' },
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

  const cohort = detail.data?.cohort;
  const name = cohort?.name ?? route.params?.cohortName ?? '';
  const titles = new Map((packages.data ?? []).map((p) => [p.id, p.title] as const));
  const blockedIds = new Set(blocked.map((b) => b.id));
  // The coach is the one looking: his own row is not listed. A person I blocked leaves at once (KT-2).
  const rows = (detail.data?.members ?? []).filter((m) => m.role !== 'owner' && !blockedIds.has(m.user_id));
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

  const header = (
    <View style={s.bar}>
      <HapticPressable intent="light" onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back"
        style={s.barButton} testID="space-access-back">
        <Ionicons name="chevron-back" size={26} color={fp.ink} />
      </HapticPressable>
      <Text style={s.barTitle} accessibilityRole="header" testID="space-access-title">{name}</Text>
      <View style={s.barButton} />
    </View>
  );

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
          <View style={[s.choice, schemeCard]} testID="space-access-choice">
            <View style={s.choiceTile}>
              <Ionicons name={choice.icon} size={24} color={fp.onDeep} />
            </View>
            <View style={s.rowText}>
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
          const why = pkg ? (until ? `${pkg} · until ${until}` : pkg) : null;
          const removable = m.role === 'client' && m.id != null;
          return (
            <View key={m.user_id} style={s.member} testID={`space-access-member-${m.user_id}`}>
              <View style={s.letter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text style={s.letterText} maxFontSizeMultiplier={1.3}>{(m.name.trim()[0] ?? '?').toUpperCase()}</Text>
              </View>
              <View style={s.rowText} accessible accessibilityLabel={why ? `${m.name}, ${why}` : m.name}>
                <Text style={s.memberName}>{m.name}</Text>
                {why ? <Text style={s.memberWhy}>{why}</Text> : null}
              </View>
              {removable ? (
                <HapticPressable intent="light" onPress={() => { setPending(null); menu.open(m); }} accessibilityRole="button"
                  accessibilityLabel={`Options for ${m.name}`} style={s.more} testID={`space-access-options-${m.user_id}`}>
                  <Ionicons name="ellipsis-horizontal" size={22} color={fp.ink} />
                </HapticPressable>
              ) : null}
            </View>
          );
        })}
      </>
    );
  }

  return (
    <Screen header={header} contentStyle={s.content} testID="coach-space-access">
      {body}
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
        body={pending ? `Remove ${pending.name} from ${name}? They lose access to this cohort.` : undefined}
        confirmLabel="Remove" variant="destructive" busy={remove.isPending} onConfirm={confirmRemove}
        onCancel={() => setPending(null)} testID="space-access-remove-confirm" />
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 8 },
  bar: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  barButton: { width: layout.touchMin, minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'flex-start', paddingLeft: 6 },
  barTitle: { flex: 1, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontSize: 18, color: fp.ink },
  eyebrow: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, color: fp.forest, marginTop: 16, marginBottom: 10 },
  choice: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, padding: 16, borderRadius: 16 },
  choiceTile: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: fp.forest },
  rowText: { flex: 1, gap: 2 },
  choiceTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.ink },
  choiceNames: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, color: fp.ink },
  choiceLine: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: fp.n700, marginTop: 4 },
  change: { minHeight: 48, marginTop: 12, borderRadius: 16, borderWidth: 1.5, borderColor: fp.forest, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  changeText: { fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.forest, textAlign: 'center' },
  member: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 },
  letter: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: fp.sage },
  letterText: { fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.forest },
  memberName: { fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.ink },
  memberWhy: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: fp.n700 },
  more: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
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
