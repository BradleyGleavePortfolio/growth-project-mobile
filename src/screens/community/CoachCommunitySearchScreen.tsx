/**
 * CoachCommunitySearchScreen (COACH-COMMUNITY-SEARCH-M, 203-D62, #203-E124; C6CHAT-S-V2 c10 "Search", drawn for a
 * client; the coach page uses the same layout): opened by the search button on the coach's Community masthead (k01).
 *
 * Top to bottom: Back and the title; the field with Cancel (both leave the page); then, for the typed word (after a
 * 300 ms pause), SPACES, PEOPLE and MESSAGES as the server returns them (COMMUNITY-SEARCH-BE, b#1273: the same route with
 * view=groups, version 2), the word marked in each message. A group with no rows is left out.
 *
 * Taps: a space opens its chat (its page with the space chat off, as the Home's rows); a message opens its space chat at
 * the message's own row, a reply too (the space chat draws each reply as its own row; LS C1); a person opens the coach's
 * DM with her (the row's ruling; with DMs off the row is not a button). States: nothing under the field until a word is
 * typed; the skeleton while it reads (no spinner, spoken "Searching"); "No matches" when nothing matched; the failed
 * words with Try again (an error tick when the retry fails too), also when the community read failed or answered with
 * no community for this coach (LS C3: Try again then reads /community/me again). More messages load at the end of the
 * list (the server's cursor, none twice).
 *
 * KT-2 (its REGISTRY row in memberContentAccess.test.tsx): the server leaves out blocks either way, bans, departures,
 * left spaces and deleted rows; a person I block drops from PEOPLE and MESSAGES at once, with no new read. KT-13: the
 * results are never saved to the phone (meta.persist false). LS C2: the key has its own root, ['community',
 * 'coachSearch', ...], never under Find's ['community', 'search'] (Find's helpers read every page under that root as
 * Find's own shape).
 *
 * MEMBER-SEARCH-V2-M (#203-E145): the page's body is the export CommunitySearchBody, which a member's Search
 * (MemberCommunitySearchScreen) draws too, with its own ids, key root and openers; the default export below passes the
 * coach's.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticPressable from '../../components/HapticPressable';
import { useStatusBarBand } from '../../components/StatusBarBand';
import SearchBar from '../../components/community/SearchBar';
import SearchEmptyState from '../../components/community/SearchEmptyState';
import { Monogram } from '../../components/community/SpaceTree';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { featureFlags } from '../../config/featureFlags';
import { useCommunityMe } from '../../hooks/useCommunity';
import { communitySearchApi, SEARCH_QUERY_MAX_LEN, type CommunityGroupSearch } from '../../api/communitySearchApi';
import { useBlockedUsersStore } from '../../store/blockedUsersStore';
import { calendarDateInZone } from '../../calendar/calendarTime';
import { resolveClientTimezone } from '../../api/schedulingApi';
import { forestPop as fp, layout, typography } from '../../theme/tokens';
import type { CoachCommunityNav } from './coachCommunityNavTypes';
import { membersLabel } from './CoachCommunityInboxScreen';

type Space = CommunityGroupSearch['spaces'][number];
type Person = CommunityGroupSearch['people'][number];
type Message = CommunityGroupSearch['messages'][number];
type Item =
  | { key: string; type: 'head'; title: string }
  | { key: string; type: 'space'; space: Space }
  | { key: string; type: 'person'; person: Person }
  | { key: string; type: 'message'; message: Message };

const WAIT_MS = 300;

/** Today: the clock ("8:02"); the six days before: the weekday ("Mon"); older: the date ("Nov 7"). The phone's zone. */
export function whenOf(iso: string, now = new Date()): string {
  const tz = resolveClientTimezone();
  const d = new Date(iso);
  const dayNo = (x: Date) => {
    const [y, m, dd] = calendarDateInZone(x, tz).split('-').map(Number);
    return Date.UTC(y, m - 1, dd) / 86_400_000;
  };
  const back = dayNo(now) - dayNo(d);
  const part = (o: Intl.DateTimeFormatOptions, type: Intl.DateTimeFormatPartTypes) =>
    new Intl.DateTimeFormat('en-US', { timeZone: tz, ...o }).formatToParts(d).find((p) => p.type === type)?.value ?? '';
  if (back <= 0) {
    const clock = { hour: 'numeric', minute: '2-digit', hour12: true } as const;
    return `${part(clock, 'hour')}:${part(clock, 'minute')}`;
  }
  if (back < 7) return part({ weekday: 'short' }, 'weekday');
  return `${part({ month: 'short' }, 'month')} ${part({ day: 'numeric' }, 'day')}`;
}

/** The words with each range the server matched marked (bold on the pale green fill), as c10 marks the match. Ranges
 * out of order, overlapping or past the end are put in order and clipped, so a bad range never hides a word. */
function Marked({ text, highlights, idPrefix }: { text: string; highlights: Array<[number, number]>; idPrefix: string }): React.ReactElement {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const [a, b] of [...highlights].sort((x, y) => x[0] - y[0])) {
    const start = Math.max(a, last);
    const end = Math.min(b, text.length);
    if (end <= start) continue;
    if (start > last) parts.push(text.slice(last, start));
    parts.push(<Text key={start} style={s.mark} testID={`${idPrefix}-mark`}>{text.slice(start, end)}</Text>);
    last = end;
  }
  parts.push(text.slice(last));
  return <Text style={s.excerpt}>{parts}</Text>;
}

/** A person's tile: the coach's serif monogram, a member's letter on the pale fill. */
function Face({ name, coach }: { name: string; coach: boolean }): React.ReactElement {
  if (coach) return <Monogram name={name} size={36} />;
  return (
    <View style={s.face} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={s.faceLetter} maxFontSizeMultiplier={1.3}>{Array.from(name)[0]?.toUpperCase() ?? ''}</Text>
    </View>
  );
}

function CoachPill(): React.ReactElement {
  return (
    <View style={s.pill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={s.pillText} maxFontSizeMultiplier={1.3}>Coach</Text>
    </View>
  );
}

/** The groups for the list: spaces and people from the first page, messages from every page (none twice), my blocks out.
 * Messages only while the space chat is on: it is where a member's words are reported (REPORT-ANY-M, owner #200-S4). */
function itemsOf(pages: CommunityGroupSearch[] | undefined, blocked: ReadonlySet<string>, chat: boolean): Item[] {
  if (!pages || pages.length === 0) return [];
  const spaces = pages[0].spaces;
  const people = pages[0].people.filter((p) => !blocked.has(p.id));
  const seen = new Set<string>();
  const messages = (chat ? pages : []).flatMap((p) => p.messages).filter((m) => {
    if (blocked.has(m.author.id) || seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
  const out: Item[] = [];
  if (spaces.length > 0) out.push({ key: 'h-spaces', type: 'head', title: 'Spaces' }, ...spaces.map((space) => ({ key: `s-${space.id}`, type: 'space' as const, space })));
  if (people.length > 0) out.push({ key: 'h-people', type: 'head', title: 'People' }, ...people.map((person) => ({ key: `p-${person.id}`, type: 'person' as const, person })));
  if (messages.length > 0) out.push({ key: 'h-messages', type: 'head', title: 'Messages' }, ...messages.map((message) => ({ key: `m-${message.id}`, type: 'message' as const, message })));
  return out;
}

/** The page's body, shared by the coach's and a member's Search: its ids start with `idPrefix` and its read sits under
 * `keyRoot`; the openers are the page's own; with no `openPerson` a person's row is not a button; `unavailable` draws
 * Back, the title and "Search is not available right now." with no search read. */
export function CommunitySearchBody({ idPrefix, keyRoot, openSpace, openPerson, unavailable }: {
  idPrefix: 'coach-search' | 'member-search';
  keyRoot: readonly [string, string];
  openSpace: (cohortId: string, name: string, messageId?: string) => void;
  openPerson: ((person: Person) => void) | null;
  unavailable: boolean;
}): React.ReactElement {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  useStatusBarBand(fp.surface); // c10: the strip under the clock is the page's own colour
  const me = useCommunityMe();
  const workspaceId = me.data?.feature_flag_state === 'enabled' ? (me.data.workspace_id ?? null) : null;
  const [input, setInput] = useState('');
  const [word, setWord] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setWord(input.trim()), WAIT_MS);
    return () => clearTimeout(t);
  }, [input]);
  const search = useInfiniteQuery({
    queryKey: [...keyRoot, workspaceId, word],
    enabled: !unavailable && workspaceId !== null && word.length > 0,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => (await require('../../services/api').default.get(`/community/workspaces/${workspaceId}/search`, { params: pageParam ? { q: word, view: 'groups', cursor: pageParam } : { q: word, view: 'groups' } })).data,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 30_000,
    meta: { persist: false },
  });
  const blocked = useBlockedUsersStore((st) => st.blocked);
  const items = useMemo(() => itemsOf(search.data?.pages, new Set(blocked.map((b) => b.id)), featureFlags.communitySpaceChat), [search.data, blocked]);

  const retry = async () => {
    if (workspaceId === null) {
      // No community read yet, or one that answered with no community for this coach: read /community/me again (the
      // search read waits on its workspace), and tick the error when it still has none.
      const r = await me.refetch();
      if (r.isError || !(r.data?.feature_flag_state === 'enabled' && r.data.workspace_id)) void HapticService.error();
      return;
    }
    const r = await search.refetch();
    if (r.isError) void HapticService.error();
  };
  const more = () => {
    if (featureFlags.communitySpaceChat && search.hasNextPage && !search.isFetchingNextPage) void search.fetchNextPage();
  };

  const row = ({ item }: { item: Item }): React.ReactElement => {
    if (item.type === 'head') {
      return <Text accessibilityRole="header" style={s.head}>{item.title}</Text>;
    }
    if (item.type === 'space') {
      const { space } = item;
      return (
        <HapticPressable intent="light" onPress={() => openSpace(space.id, space.name)} accessibilityRole="button"
          accessibilityLabel={`${space.name}, ${membersLabel(space.memberCount)}`} style={s.row} testID={`${idPrefix}-space-${space.id}`}>
          <View style={s.glyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {space.visibility === 'public' ? <Ionicons name="globe-outline" size={22} color={fp.forest} />
              : space.kind === 'announcement' ? <Ionicons name="megaphone-outline" size={22} color={fp.forest} /> : <Text style={s.hash}>#</Text>}
          </View>
          <View style={s.text}>
            <Text style={s.name}>{space.name}</Text>
            <Text style={s.sub}>{membersLabel(space.memberCount)}</Text>
          </View>
        </HapticPressable>
      );
    }
    if (item.type === 'person') {
      const { person } = item;
      const coach = person.isCoach;
      const label = [person.name, coach ? 'Coach' : null, person.spaceName].filter(Boolean).join(', ');
      const body = (
        <>
          <Face name={person.name} coach={coach} />
          <View style={s.text}>
            <Text style={s.who}>{person.name}</Text>
            <Text style={s.sub}>{person.spaceName}</Text>
          </View>
        </>
      );
      if (!openPerson) {
        return <View accessible accessibilityLabel={label} style={s.row} testID={`${idPrefix}-person-${person.id}`}>{body}</View>;
      }
      return (
        <HapticPressable intent="light" onPress={() => openPerson(person)}
          accessibilityRole="button" accessibilityLabel={label} style={s.row} testID={`${idPrefix}-person-${person.id}`}>
          {body}
        </HapticPressable>
      );
    }
    const { message } = item;
    const { author } = message;
    const when = whenOf(message.createdAt);
    return (
      <HapticPressable intent="light" onPress={() => openSpace(message.spaceId, message.spaceName, message.id)}
        accessibilityRole="button" testID={`${idPrefix}-message-${message.id}`} style={[s.row, s.top]}
        accessibilityLabel={[author.name, author.isCoach ? 'Coach' : null, message.spaceName, when, message.text].filter(Boolean).join(', ')}>
        <Face name={author.name} coach={author.isCoach} />
        <View style={s.text}>
          <View style={s.byline}>
            <Text style={s.who}>{author.name}</Text>
            {author.isCoach ? <CoachPill /> : null}
            <Text style={s.meta}>{`${message.spaceName} · ${when}`}</Text>
          </View>
          <Marked text={message.text} highlights={message.highlights} idPrefix={idPrefix} />
        </View>
      </HapticPressable>
    );
  };

  const bar = (
    <View style={s.bar}>
      <HapticPressable intent="light" onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back"
        style={s.back} testID={`${idPrefix}-back`}>
        <Ionicons name="chevron-back" size={28} color={fp.ink} />
      </HapticPressable>
      <Text accessibilityRole="header" style={s.title} maxFontSizeMultiplier={1.3}>Search</Text>
      <View style={s.back} />
    </View>
  );
  if (unavailable) {
    return (
      <View style={[s.page, { paddingTop: insets.top }]} testID={idPrefix}>
        {bar}
        <View style={s.failed} testID={`${idPrefix}-unavailable`}>
          <Text style={s.failedText}>Search is not available right now.</Text>
        </View>
      </View>
    );
  }

  let body: React.ReactNode = null;
  const meFailed = !me.data && me.isError;
  const off = !!me.data && workspaceId === null; // /community/me answered with no community for this coach (LS C3)
  const reading = !meFailed && (me.isLoading || search.isLoading);
  if (word.length === 0) body = null;
  else if (reading) {
    body = (
      <View accessible accessibilityLabel="Searching" accessibilityState={{ busy: true }} style={s.skeleton} testID={`${idPrefix}-loading`}>
        {[52, 70, 60].map((pct) => (
          <View key={pct} style={s.skRow}>
            <View style={[s.sk, s.skTile]} />
            <View style={[s.sk, s.skBar, { width: `${pct}%` }]} />
          </View>
        ))}
      </View>
    );
  } else if (meFailed || off || (search.isError && !search.data)) {
    body = (
      <View style={s.failed} testID={`${idPrefix}-error`}>
        <View style={s.failedTile}>
          <Ionicons name="cloud-offline-outline" size={30} color={fp.forest} />
        </View>
        <Text style={s.failedText}>Search failed. Please try again.</Text>
        <PrimaryButton label="Try again" onPress={() => void retry()} style={s.retry} testID={`${idPrefix}-retry`} />
      </View>
    );
  } else if (items.length === 0) {
    body = <SearchEmptyState variant="noResults" term={word} testID={`${idPrefix}-none`} />;
  } else {
    body = (
      <FlatList data={items} keyExtractor={(i) => i.key} renderItem={row} onEndReached={more} onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={s.list} testID={`${idPrefix}-list`}
        ListFooterComponent={search.isFetchingNextPage ? <View style={s.skRow}><View style={[s.sk, s.skTile]} /><View style={[s.sk, s.skBar, { width: '60%' }]} /></View> : null} />
    );
  }

  return (
    <View style={[s.page, { paddingTop: insets.top }]} testID={idPrefix}>
      {bar}
      <View style={s.fieldRow}>
        <SearchBar value={input} onChangeText={setInput} placeholder="Search" accessibilityLabel="Search" autoFocus clearable={false}
          maxLength={SEARCH_QUERY_MAX_LEN} style={s.field} inputStyle={s.input} icon={{ size: 22, color: fp.n700 }} testID={`${idPrefix}-field`}
          inputTestID={`${idPrefix}-input`} />
        <HapticPressable intent="light" onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Cancel"
          style={s.cancel} testID={`${idPrefix}-cancel`}>
          <Text style={s.cancelText} maxFontSizeMultiplier={1.3}>Cancel</Text>
        </HapticPressable>
      </View>
      <View style={s.body}>{body}</View>
    </View>
  );
}

const COACH_KEY_ROOT = ['community', 'coachSearch'] as const;

export default function CoachCommunitySearchScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const openSpace = (cohortId: string, name: string, messageId?: string) => {
    if (featureFlags.communitySpaceChat) navigation.navigate('CommunitySpaceChat', messageId ? { cohortId, messageId } : { cohortId });
    else navigation.navigate('CoachCommunityCohortDetail', { cohortId, cohortName: name });
  };
  const openPerson = featureFlags.communityDm
    ? (person: Person) => navigation.navigate('CommunityDmThread', { recipientId: person.id, name: person.name })
    : null;
  return <CommunitySearchBody idPrefix="coach-search" keyRoot={COACH_KEY_ROOT} openSpace={openSpace} openPerson={openPerson} unavailable={false} />;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: fp.surface },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 56 },
  back: { width: layout.touchMin, height: layout.touchMin, justifyContent: 'center', alignItems: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 24, fontWeight: '600', color: fp.ink },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  field: { flex: 1, minHeight: layout.touchMin, gap: 10, paddingHorizontal: 14, paddingVertical: 0, borderRadius: 12, borderWidth: 1.5, borderColor: fp.forest, backgroundColor: fp.surface },
  input: { flex: 1, minWidth: 0, minHeight: layout.touchMin, fontFamily: 'Inter_400Regular', fontSize: 17, color: fp.ink, paddingVertical: 0 },
  cancel: { minHeight: layout.touchMin, justifyContent: 'center' },
  cancelText: { fontFamily: 'Inter_600SemiBold', fontSize: 17, fontWeight: '600', color: fp.forest },
  body: { flex: 1 },
  list: { paddingBottom: 32 },
  head: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, color: fp.forest, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 6 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 8 },
  top: { alignItems: 'flex-start' },
  glyph: { width: 36, alignItems: 'center' },
  hash: { fontFamily: 'Inter_400Regular', fontSize: 24, lineHeight: 28, color: fp.forest },
  text: { flex: 1, gap: 2 },
  name: { fontFamily: 'Inter_400Regular', fontSize: 17, lineHeight: 22, color: fp.ink },
  who: { fontFamily: 'Inter_600SemiBold', fontSize: 16.5, lineHeight: 22, fontWeight: '600', color: fp.ink },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.brand400 },
  byline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 },
  meta: { fontFamily: 'Inter_400Regular', fontSize: 13.5, lineHeight: 18, color: fp.n700 },
  excerpt: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, color: fp.ink },
  mark: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', backgroundColor: fp.sage },
  face: { width: 36, height: 36, borderRadius: 10, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center' },
  faceLetter: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600', color: fp.forest },
  pill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: fp.deep },
  pillText: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, lineHeight: 16, fontWeight: '600', color: fp.gold },
  skeleton: { paddingTop: 12 },
  skRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingHorizontal: 16 },
  sk: { backgroundColor: fp.sage },
  skTile: { width: 36, height: 36, borderRadius: 10 },
  skBar: { height: 14, borderRadius: 7 },
  failed: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 40, gap: 16 },
  failedTile: { width: 64, height: 64, borderRadius: 16, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center' },
  failedText: { ...typography.body, color: fp.ink, textAlign: 'center' },
  retry: { alignSelf: 'stretch' },
});
