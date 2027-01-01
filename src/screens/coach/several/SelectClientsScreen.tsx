/**
 * SEVERAL-PICK-M: a coach picks several clients (sheet 43, panel 1). The search, the chips, their counts and the order
 * are the client list's own (utils/coach/clientLookup). What was picked stays picked when the filter changes, and a line
 * says how many of them are out of sight.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import type { ClientsStackParamList } from '../../../navigation/CoachNavigator';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { coachApi } from '../../../services/api';
import { useCoachStore } from '../../../store/coachStore';
import { rememberUnreadCounts } from '../../../store/closedClientsStore';
import { NOT_READ, nextInOrder, useWaiting } from '../../../store/doneMarksStore';
import { useTheme } from '../../../theme/ThemeProvider';
import { gold, layout, radius, typography } from '../../../theme/tokens';
import { PrimaryButton, TextLink } from '../../../ui/buttons/PrimaryButton';
import { EmptyStateNoResults } from '../../../ui/empty-states';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { Screen, useScreenInsets } from '../../../ui/layout/Screen';
import { QuietError, QuietLoading } from '../../../ui/states/QuietStates';
import { rosterDisplayName, sortRoster, type RosterClient } from '../../../utils/coach/clientRoster';
import { FILTER_LABELS, SEARCH_FIRST_AT, initialsOf, lookupReason, matchesLookupFilter, narrowRoster, readWaiting, type LookupFilter, type UnreadByClient } from '../../../utils/coach/clientLookup';
import { readPlanEnded, rowLine, withoutBlocked, type PlanEndedPage } from '../home-v11/planEndedData';
import { useCoachBlockList } from '../home-v11/blockList';
import { Masthead, mealStyles as ms } from '../meals/mealUi';
import { nextButton, outOfSight, takePicked, useQuietInk } from './several';

type Chip = LookupFilter | 'ended';
const CHIPS: Chip[] = [...(Object.keys(FILTER_LABELS) as LookupFilter[]), 'ended'];

export default function SelectClientsScreen({ navigation, route }: NativeStackScreenProps<ClientsStackParamList, 'SelectClients'>) {
  const { semanticColors: sc } = useTheme();
  const quiet = useQuietInk();
  const clock = useScreenInsets().top;
  const { from, ids, change } = route.params ?? {};
  const coachId = useCurrentUser()?.id;
  const { clients, isLoading, loadError, loadClients } = useCoachStore();
  const [query, setQuery] = useState(from?.query ?? '');
  const [chip, setChip] = useState<Chip | null>(from?.filter ?? null);
  const [picks, setPicks] = useState<string[]>(ids ?? []);
  useEffect(() => { if (ids) setPicks(ids); }, [ids]); // "Change" picked anew over this page
  const [onlyPicked, setOnlyPicked] = useState<string[] | null>(null); // who was picked when "Show picked" was pressed, so an unpicked row stays
  const [refreshing, setRefreshing] = useState(false);
  // What two of the chips need. undefined: not read yet; null: no answer (for the ended plans also: the server has no such list).
  const [unread, setUnread] = useState<UnreadByClient | null>();
  const [ended, setEnded] = useState<PlanEndedPage | null>();
  const blocks = useCoachBlockList();
  const [waits, setWaits] = useState(NOT_READ); // the short list says "Read, not answered" too (NEEDS-ANSWER-M), so its rows do here
  const { waiting: unanswered } = useWaiting(coachId, waits, useMemo(() => new Set(blocks.blockedIds), [blocks.blockedIds]));

  const short = clients.length < SEARCH_FIRST_AT; // the list's two layouts: by the last log, or A to Z with the chip for ended plans
  const read = useCallback(async () => {
    const began = nextInOrder();
    const [u, e] = await Promise.allSettled([coachApi.getUnreadCounts(), short ? null : readPlanEnded()]);
    if (u.status === 'fulfilled') {
      rememberUnreadCounts(coachId, u.value); // whose chat is closed, as every reader of it hands on
      setWaits({ map: readWaiting(u.value?.data), began });
    }
    setUnread((was) => (u.status === 'fulfilled' ? (u.value?.data?.by_client as UnreadByClient) ?? {} : was ?? null));
    setEnded((was) => (e.status === 'fulfilled' ? e.value : was ?? null));
  }, [short, coachId]);
  useEffect(() => { void read(); }, [read]);
  const refresh = async () => {
    if (!coachId) return;
    setRefreshing(true);
    await Promise.all([loadClients(coachId, 'active', { silent: true }), read()]).finally(() => setRefreshing(false));
  };

  const roster = useMemo(() => sortRoster(clients, short ? 'recent' : 'name'), [clients, short]);
  const byId = useMemo(() => new Map(roster.map((c) => [c.id, c])), [roster]);
  const namesakes = useMemo(() => {
    const seen = new Map<string, number>();
    for (const c of roster) seen.set(rosterDisplayName(c), (seen.get(rosterDisplayName(c)) ?? 0) + 1);
    return seen;
  }, [roster]);
  const endedPage = ended && blocks.known ? withoutBlocked(ended, blocks.blockedIds) : null;
  const endedLine = new Map((endedPage?.items ?? []).map((r) => [r.client_id, rowLine(r)]));
  const { filters, narrowing, matches } = narrowRoster(query, chip === 'ended' ? null : chip, unread ?? {});
  const rows: RosterClient[] = onlyPicked ? roster.filter((c) => onlyPicked.includes(c.id))
    : chip === 'ended' ? [...endedLine.keys()].flatMap((id) => byId.get(id) ?? []).filter(matches) : roster.filter(matches);
  // A filter whose numbers are not here shows nobody, never everybody: "Select all" would take them.
  const needs = onlyPicked ? [] : [...(chip === 'ended' ? [ended] : []), ...(filters.includes('messages') ? [unread] : [])];
  const waiting = (isLoading && !roster.length) || needs.includes(undefined) || (!onlyPicked && chip === 'ended' && !blocks.known);
  const missing = needs.includes(null);
  const shown = waiting || missing ? [] : rows;

  const picked = picks.filter((id) => byId.has(id)); // who left the list meanwhile is not picked any more
  const on = new Set(picked);
  const inSight = new Set(shown.map((c) => c.id));
  const hidden = onlyPicked ? 0 : picked.filter((id) => !inSight.has(id)).length;
  const all = shown.length > 0 && shown.every((c) => on.has(c.id));
  const showPicked = hidden > 0 || (!!change && picked.length > 0 && !all); // "Change" is asked to see who is picked
  const clears = all || (shown.length === 0 && picked.length > 0);
  const next = nextButton(picked.length);

  const toggle = useCallback((id: string) => {
    void HapticService.selection();
    setPicks((was) => (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]));
  }, []);
  const pickAll = () => {
    const now = clears ? [] : [...picked, ...shown.filter((c) => !on.has(c.id)).map((c) => c.id)];
    void HapticService.selection();
    setPicks(now);
    AccessibilityInfo.announceForAccessibility(now.length ? `${now.length} selected` : 'None selected');
  };
  const narrow = (to: { query?: string; chip?: Chip | null }) => {
    setOnlyPicked(null);
    if (to.query !== undefined) setQuery(to.query);
    if (to.chip !== undefined) setChip(to.chip);
  };
  const go = () => {
    if (change) navigation.dispatch(takePicked(picked));
    else navigation.navigate('SeveralActions', { ids: picked });
  };

  const counted = (f: Chip) => (f === 'ended' ? endedPage?.total : f === 'messages' && !unread ? undefined
    : roster.filter((c) => matchesLookupFilter(c, f, unread ?? {})).length);
  // The filter the list was on stands first, so it is in sight.
  const chips = [...CHIPS].sort((a, b) => Number(b === from?.filter) - Number(a === from?.filter)).filter((f) => f !== 'ended' || endedPage || chip === 'ended');

  return (
    <Screen edges={['bottom']} contentStyle={s.content} testID="select-clients"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} progressViewOffset={clock} style={s.spinner} tintColor={sc.textOnAccent} colors={[sc.accent]} />}
      footer={<PrimaryButton label={next.label} disabled={!next.ready} wrap onPress={go} testID="select-next" />}>
      {/* iOS overscroll above the green stays green, as on the list. */}
      <View style={[s.pull, { backgroundColor: sc.surface.masthead }]} importantForAccessibility="no" accessibilityElementsHidden pointerEvents="none" />
      <Masthead title="Select clients" sub={picked.length ? `${picked.length} selected` : 'None selected yet'} onBack={() => navigation.goBack()}
        trailing={clears || shown.length ? (
          <TextLink tone="onForest" style={s.all} labelStyle={s.allText} onPress={pickAll} testID="select-all"
            label={clears ? 'Clear' : narrowing || chip || onlyPicked ? `Select all ${shown.length}` : 'Select all'} />
        ) : undefined}>
        <View style={[s.search, { backgroundColor: sc.bgSurface }]}>
          <Ionicons name="search" size={18} color={sc.textMuted} />
          <TextInput style={[s.input, { color: sc.textPrimary }]} value={query} onChangeText={(t) => narrow({ query: t })} placeholder="Name, email or a filter" placeholderTextColor={sc.textMuted}
            accessibilityLabel="Name, email or a filter" autoCorrect={false} autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" testID="select-search" />
        </View>
      </Masthead>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={s.chips} contentContainerStyle={s.chipsIn}>
        {chips.map((f) => {
          const chosen = chip === f && !onlyPicked;
          const n = counted(f);
          const word = f === 'ended' ? 'Plan ended last 7 days' : FILTER_LABELS[f];
          return (
            <Pressable key={f} onPress={() => { void HapticService.selection(); narrow({ chip: chosen ? null : f }); }} accessibilityRole="button" accessibilityState={{ selected: chosen }}
              accessibilityLabel={n === undefined ? word : `${word}, ${n}`} style={({ pressed }) => [s.chip, { borderColor: chosen ? sc.accent : sc.border, backgroundColor: sc.bgSurface }, chosen && s.chipOn, pressed && ms.pressed]} testID={`select-chip-${f}`}>
              <Text style={[s.chipText, { color: chosen ? sc.accentText : sc.textPrimary }]}>{word}{n === undefined ? null : <Text style={[s.count, { color: quiet }]}> {n}</Text>}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {loadError && roster.length ? <Text style={[s.note, { color: quiet }]}>Clients did not refresh. Pull down to try again.</Text> : null}
      {showPicked || onlyPicked ? (
        <View style={s.hidden}>
          {hidden || onlyPicked ? <Text style={[s.note, { color: sc.textPrimary }]} testID="select-hidden">{onlyPicked ? 'Only the picked are shown.' : outOfSight(hidden)}</Text> : null}
          {/* The words and the chip go with it: a filter that is not in force must not stand there as if it were. */}
          <TextLink label={onlyPicked ? 'Show everyone' : 'Show picked'} tone="accent" size="small" align="start" style={hidden || onlyPicked ? undefined : s.alone} testID="select-show"
            onPress={() => { setQuery(''); setChip(null); setOnlyPicked(onlyPicked ? null : picked); }} />
        </View>
      ) : null}
      {waiting ? <QuietLoading label="Loading clients" rows={5} testID="select-loading" />
        : missing || (loadError && !roster.length) ? (
          <QuietError message={missing ? 'This filter did not load. Check the connection and try again.' : loadError as string} testID="select-error"
            onRetry={() => { if (missing) { setUnread(undefined); setEnded(undefined); } if (coachId && !missing) void loadClients(coachId, 'active'); void read(); }} />
        ) : shown.length === 0 ? <EmptyStateNoResults query={query} onClearSearch={() => narrow({ query: '', chip: null })} />
        : (
          <View ph-no-capture style={[ms.card, s.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}>
            {shown.map((c, i) => {
              const line = (chip === 'ended' && endedLine.get(c.id)) || lookupReason(c, unread ?? {}, short ? 'needs' : 'recent', undefined, short ? unanswered : undefined).text;
              return <PickRow key={c.id} client={c} first={i === 0} on={on.has(c.id)} onToggle={toggle} line={(namesakes.get(rosterDisplayName(c)) ?? 0) > 1 && c.email ? `${c.email} · ${line}` : line} />;
            })}
          </View>
        )}
    </Screen>
  );
}

const PickRow = React.memo(function PickRow({ client, line, on, first, onToggle }: { client: RosterClient; line: string; on: boolean; first: boolean; onToggle: (id: string) => void }) {
  const { semanticColors: sc } = useTheme();
  const quiet = useQuietInk();
  const name = rosterDisplayName(client);
  return (
    <Pressable onPress={() => onToggle(client.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${name}, ${line}`} testID={`select-row-${client.id}`}
      style={({ pressed }) => [s.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border }, pressed && ms.pressed]}>
      <MonogramBadge personId={client.id} name={name} tile={[s.disc, { borderColor: sc.surface.sageLine }]}><View style={[s.disc, { borderColor: sc.surface.sageLine }]}><Text style={[s.initials, { color: sc.accentText }]} maxFontSizeMultiplier={1.3}>{initialsOf(client)}</Text></View></MonogramBadge>
      <View style={s.words}>
        <Text style={[s.name, { color: sc.textPrimary }]}>{name}</Text>
        <Text style={[typography.bodySmall, { color: quiet }]}>{line}</Text>
      </View>
      <View style={[s.check, on ? { borderWidth: 2, borderColor: gold[400], backgroundColor: sc.accent } : { borderColor: sc.data.planned }]}>
        {on ? <Ionicons name="checkmark" size={17} color={sc.textOnAccent} /> : null}
      </View>
    </Pressable>
  );
});

const s = StyleSheet.create({
  content: { paddingBottom: 24 },
  pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  spinner: { zIndex: 1 },
  all: { flexShrink: 1, marginRight: -4 },
  allText: { ...typography.bodyMd, lineHeight: 22, textAlign: 'right' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, marginTop: 8, paddingHorizontal: 14, borderRadius: radius.input },
  input: { ...typography.body, lineHeight: undefined, flex: 1, minWidth: 0, minHeight: 54, paddingVertical: 0 },
  chips: { flexGrow: 0, marginHorizontal: -layout.gutter, marginTop: 14 },
  chipsIn: { paddingHorizontal: layout.gutter, gap: 8 },
  chip: { minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1, borderRadius: radius.chip },
  chipOn: { borderWidth: 1.5 },
  chipText: { ...typography.bodySmall, fontFamily: 'Inter_500Medium' },
  count: { fontFamily: 'Inter_600SemiBold' },
  hidden: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, marginTop: 8, marginBottom: -6 },
  note: typography.bodySmall,
  alone: { marginLeft: -4 }, // the link's own padding, so its words stand on the margin
  card: { padding: 0, gap: 0, overflow: 'hidden', marginTop: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 14, paddingVertical: 9 },
  disc: { width: 38, height: 38, borderRadius: radius.chip, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  initials: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  words: { flex: 1, minWidth: 0 },
  name: { ...typography.h4, fontFamily: 'Inter_600SemiBold', fontSize: 16 },
  check: { width: 28, height: 28, borderRadius: radius.chip, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
