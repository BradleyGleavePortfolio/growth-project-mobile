/**
 * UI-4 (V1_1_UI_SPEC, owner 2026-10-09) — the coach's client lookup, behind
 * featureFlags.coachClientLookup. Under 15 active clients: Needs you (concept
 * 1). 15 or more: Search first (concept 3) with concept 2's A to Z sections
 * and side index under "Opened recently". Mockups and HTML:
 * tgp-agent-context planning/v1_1_ui/ui-4-client-lookup/.
 * COACH-CLIENTS-C-M (K1 Style C, C_list): the date, title, count, buttons and the search box are on the forest top
 * (meals/mealUi Masthead); clients are outlined white cards on the page, and A to Z rows under serif letters. What stands where is UI-4's.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import HapticPressable from '../../../components/HapticPressable';
import FinishGetPaid from '../../../components/coach/setup/FinishGetPaid';
import { ForestStatusBar } from '../../../components/StatusBarBand';
import type { ClientsStackParamList } from '../../../navigation/CoachNavigator';
import { CoachTeamEntryContext } from '../../../navigation/coachTeamEntry';
import { chatOpensSpaces, openInboxChat } from '../../../navigation/coachInbox';
import { coachLandingTab } from '../../../navigation/coachLanding';
import PushPermissionCard from '../../../components/home/PushPermissionCard';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useShareStop } from '../../../lib/coachSetup/shareStop';
import { coachApi } from '../../../services/api';
import { ROSTER_PAGE_SIZE, useCoachStore } from '../../../store/coachStore';
import { rememberUnreadCounts } from '../../../store/closedClientsStore';
import { NOT_READ, dropUnsent, markDone, nextInOrder, sendDone, undoDone, useWaiting } from '../../../store/doneMarksStore';
import { NUDGED_TODAY, markNudged, useNudgedToday } from '../../../store/nudgedTodayStore';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors as palette, layout, radius, spacing, typography } from '../../../theme/tokens';
import { Overline, useScreenInsets } from '../../../ui';
import { AndroidKeyboardSpace } from '../../../ui/layout/KeyboardAvoidingView';
import { QuietError, QuietLoading } from '../../../ui/states/QuietStates';
import { EmptyStateNoResults } from '../../../ui/empty-states';
import { rosterDisplayName, sortRoster, type RosterClient } from '../../../utils/coach/clientRoster';
import {
  FILTER_LABELS, SEARCH_FIRST_AT, firstName, groupByLetter, initialsOf, lastLoggedWord, lookupReason, matchesLookupFilter,
  narrowRoster, needsYouSentence, readRecentClientIds, readWaiting, recentFromRoster, rememberRecentClient,
  type LookupAction, type LookupFilter, type LookupReason, type UnreadByClient, type WaitingByClient,
} from '../../../utils/coach/clientLookup';
import { HomeSheet, type DraftAsk } from '../home-v11/DraftSheets';
import {
  messagedLine, planEndedAsk, planEndedTitle, readPlanEnded, rowLine, rowParts, withoutBlocked, type LineParts, type PlanEndedPage, type PlanEndedRow,
} from '../home-v11/planEndedData';
import { KeepTail } from '../home-v11/PlanEnded';
import { RomanMark } from '../home-v11/RomanMark';
import { needsYouReason, useCoachBlockList } from '../home-v11/blockList';
import { useLookupNudge } from './useLookupNudge';
import ClientPeekSheet, { type PeekPair, type PeekTarget } from './ClientPeekSheet';
import NeedsYouList from './NeedsYouList';
import { BroadcastsEntry } from '../broadcasts/BroadcastsEntry';
import { Masthead } from '../meals/mealUi';
import { isSafetyAlert, type ActionQueueItem } from '../../../services/commandCenterApi';
import { readOpenAlerts } from '../command-center/coachHomeSources';
import { alertLine, needsYouAreas } from '../../../utils/coach/needsYou';
import { GivenLine } from '../several/GivenLine';
import { broadcastsOn, canGive } from '../several/several';
import LookupSideIndex, { LETTERS } from './LookupSideIndex';

// route.params.view 'needs' (for the coach Home's Needs you tile): the Needs you layout at any roster size, only clients with an
// action, with Everyone to leave it. It lasts until Clients loses the tab, so the tab itself always reopens on the full list.
type Props = { navigation: NativeStackNavigationProp<ClientsStackParamList, 'ClientsList'>; route?: RouteProp<ClientsStackParamList, 'ClientsList'> };
const FILTERS = Object.keys(FILTER_LABELS) as LookupFilter[];
const INDEX_TOP = 72; // the A to Z index, under the clock
const INDEX_LINE = 17; // one of its letters
const ACTION_LABEL: Record<LookupAction, string> = { review: 'Review', reply: 'Reply', nudge: 'Nudge', hello: 'Say hello' };

export default function ClientLookupScreen({ navigation, route }: Props) {
  const theme = useTheme();
  const s = useMemo(() => makeStyles(theme), [theme]);
  const { colors, semanticColors: sem } = theme;
  const insets = useScreenInsets();
  const { width, height, fontScale, scale } = useWindowDimensions();
  const me = useCurrentUser();
  const coachId = me?.id;
  const { clients, isLoading, loadError, filterStatus, loadClients, setFilterStatus } = useCoachStore();
  const [query, setQuery] = useState('');
  const [chip, setChip] = useState<LookupFilter | 'ended' | null>(null);
  // RENEWAL3 L1-L3: CHURN-M's server list, read as the Home reads it (readPlanEnded). The chip shows only while the server
  // answers with the list: a 404 (FEATURE_PLAN_RENEWAL off) or any other answer hides it; a failed re-read keeps the last list.
  const [ended, setEnded] = useState<{ coach: string; page: PlanEndedPage | null } | null>(null);
  const endedSeq = useRef(0);
  const [ask, setAsk] = useState<DraftAsk | null>(null);
  const [unread, setUnread] = useState<UnreadByClient>({});
  const [waits, setWaits] = useState(NOT_READ); // the same answer: who was read and not answered (NEEDS-ANSWER-M)
  const newest = useRef(0); // the read shown: answers can cross, and an older one changes nothing
  // LS-933R2 B1: the same answer's b#1153 closed_client_ids (a block either way; absent on an older server, read as
  // MessagesScreen does), for this coach; null until it has answered once. The peek's Send nudge waits for it.
  const [closedIds, setClosedIds] = useState<{ coach: string; ids: ReadonlySet<string> } | null>(null);
  const [unreadState, setUnreadState] = useState<'loading' | 'ok' | 'error'>('loading');
  // NEEDS-YOU-M: the open alerts the Needs you list groups (every page of GET .../action-queue, readOpenAlerts, LO-934
  // B1), read only while the view is up; a failed re-read keeps the last good rows and says it failed (LS-934 B1).
  // COACH-MENDS-M: the sentence over a short list counts them too, so it says the Home card's number.
  const [alerts, setAlerts] = useState<{ items: ActionQueueItem[] | null; state: 'loading' | 'ok' | 'error' }>({ items: null, state: 'loading' });
  const wantAlerts = useRef(false);
  const alertsBusy = useRef(false); // a read in flight is already fresh
  const loadAlerts = useCallback(async () => {
    if (!wantAlerts.current || alertsBusy.current) return;
    alertsBusy.current = true;
    try {
      setAlerts({ items: await readOpenAlerts(), state: 'ok' });
    } catch {
      setAlerts((a) => ({ items: a.items, state: 'error' }));
    } finally {
      alertsBusy.current = false;
    }
  }, []);
  const [archivedCount, setArchivedCount] = useState<number | null>(null);
  const [recentIds, setRecentIds] = useState<string[] | null>(null); // null until this phone's copy is read: the list waits for it
  const [peek, setPeek] = useState<RosterClient | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Scroll position lives in refs: a scroll never re-renders the list (only the side index, when it shows or hides).
  const scrollY = useRef(0);
  const onScrollY = useRef<((y: number) => void) | undefined>(undefined);
  const scrollRef = useRef<ScrollView>(null);
  const sectionY = useRef<Record<string, number>>({});
  const azBase = useRef(0);
  // The first focus is the mount, loaded below, unless the lookup mounted unseen (six tabs: Clients opens with the app).
  const focusedOnce = useRef(!navigation.isFocused());
  const [everyoneY, setEveryoneY] = useState<number | null>(null);
  const [greenH, setGreenH] = useState(0); // the forest top's height: the index waits until its foot has gone by
  const [pageH, setPageH] = useState(0); // the page's own height, between the offline band and the tab bar; 0 until the phone tells it
  const onPage = (e: LayoutChangeEvent) => setPageH(e.nativeEvent.layout.height); // on both views: one opened on Needs you hears it there
  const activeTotal = useRef<number | null>(null);
  const shownStatus = useRef<string | null>(null); // which list (active or archived) the rows on screen are
  const shownList = useRef<unknown>(null);
  const teamEntry = useContext(CoachTeamEntryContext); // COACHTABS: a Team Mode head coach opens Team here, as on today's list
  const { state: share, again } = useShareStop(navigation);
  const archived = filterStatus === 'archived';
  const needsView = route?.params?.view === 'needs';
  // SEVERAL-PICK-M: "Select" stands only where something can be done for several, a message (broadcasts) or a plan (SEVERAL-GIVE-M).
  const [several, setSeveral] = useState(false);
  const said = route?.params?.said;
  useEffect(() => {
    if (!said) return undefined;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    AccessibilityInfo.announceForAccessibility(said);
    const gone = setTimeout(() => navigation.setParams({ said: undefined }), 6000);
    return () => clearTimeout(gone);
  }, [said, navigation]);

  // The chip shows only on the 15+ (Search first) list, not Archived (owner 6352485746): no read for a list that can't show it.
  const wantEnded = useRef(false);
  const endedBusy = useRef<string | null>(null); // the coach whose read is in flight
  const loadEnded = useCallback(async () => {
    if (!coachId || !wantEnded.current || endedBusy.current === coachId) return; // a read in flight is already fresh
    const mine = ++endedSeq.current;
    endedBusy.current = coachId;
    try {
      const page = await readPlanEnded();
      if (mine === endedSeq.current) setEnded({ coach: coachId, page });
    } catch {
      // a failed re-read keeps the last list
    } finally {
      if (mine === endedSeq.current) endedBusy.current = null;
    }
  }, [coachId]);
  const loadSide = useCallback(async () => {
    if (!coachId) return;
    setUnreadState('loading');
    broadcastsOn().then(setSeveral, () => undefined); // no answer: as it was, asked again on the next look or pull
    setRecentIds(await readRecentClientIds(coachId));
    const began = nextInOrder();
    const [u, a] = await Promise.allSettled([coachApi.getUnreadCounts(), coachApi.getClients('archived', undefined, ROSTER_PAGE_SIZE), loadEnded(), loadAlerts()]);
    if (began < newest.current) return;
    // A failed unread read keeps the counts already shown. The archived count shows only when one page holds them all.
    if (u.status === 'fulfilled') {
      newest.current = began;
      setWaits({ map: readWaiting(u.value?.data), began });
      setUnread((u.value?.data?.by_client as UnreadByClient) ?? {});
      const closed: unknown = u.value?.data?.closed_client_ids;
      setClosedIds({ coach: coachId, ids: new Set(Array.isArray(closed) ? closed.filter((x): x is string => typeof x === 'string') : []) });
    }
    if (u.status === 'fulfilled') rememberUnreadCounts(coachId, u.value); // LS-952R3 B3: Roman's drafts count hears it too
    setUnreadState(u.status === 'fulfilled' ? 'ok' : 'error');
    const rows: unknown = a.status === 'fulfilled' ? a.value?.data : null;
    setArchivedCount(Array.isArray(rows) && rows.length < ROSTER_PAGE_SIZE ? rows.length : null);
  }, [coachId, loadEnded, loadAlerts]);

  useEffect(() => {
    // Home's Needs you intent always uses the active roster, never the lookup's last Archived selection.
    if (needsView && archived) { setFilterStatus('active'); return; }
    if (coachId) loadClients(coachId, filterStatus);
  }, [coachId, filterStatus, loadClients, needsView, archived, setFilterStatus]);
  // NEEDS-ANSWER-M: Done is sent when the coach leaves the list: a chat, a client's file, Back, another tab (all blur) or the app.
  // CALM-LOAD: who was opened on this visit goes into "Opened recently" as the coach leaves, so the list never moves under the finger.
  useEffect(() => navigation.addListener('blur', () => {
    sendDone(coachId);
    if (coachId) void readRecentClientIds(coachId).then(setRecentIds);
  }), [navigation, coachId]);
  useEffect(() => {
    if (!coachId) return undefined;
    const app = AppState.addEventListener('change', (state) => { if (state === 'background') sendDone(coachId); });
    return () => { app.remove(); dropUnsent(coachId); };
  }, [coachId]);
  useEffect(() => {
    void loadSide();
    return navigation.addListener('focus', () => {
      if (!focusedOnce.current) return void (focusedOnce.current = true);
      if (coachId) loadClients(coachId, filterStatus, { silent: true });
      void loadSide();
    });
  }, [navigation, coachId, filterStatus, loadClients, loadSide]);

  const onRefresh = useCallback(async () => {
    if (!coachId) return;
    setRefreshing(true);
    sendDone(coachId); // a pull takes the rows with Undo away
    again();
    await Promise.all([loadClients(coachId, filterStatus, { silent: true }), loadSide()]).finally(() => setRefreshing(false));
  }, [again, coachId, filterStatus, loadClients, loadSide]);

  const roster = useMemo(() => sortRoster(clients, 'name'), [clients]);
  if (!archived && !isLoading && !loadError) activeTotal.current = roster.length;
  if (!isLoading && !loadError && clients !== shownList.current) { shownList.current = clients; shownStatus.current = filterStatus; }
  // A failed refresh keeps the last count, but only for the list it counted (a failed switch to Archived shows none).
  const known = !isLoading && (!loadError || (roster.length > 0 && shownStatus.current === filterStatus));
  const searchFirst = archived || (!needsView && (activeTotal.current ?? roster.length) >= SEARCH_FIRST_AT);
  const countsAlerts = needsView || !searchFirst;
  wantAlerts.current = countsAlerts;
  useEffect(() => {
    if (countsAlerts) void loadAlerts(); // the Home's card opened the view after this focus's read
  }, [countsAlerts, loadAlerts]);
  useEffect(() => {
    if (!needsView) return undefined;
    // The parent is the Clients tab: its blur is a tab change, never a push inside this stack (Review and back keeps the view).
    return navigation.getParent()?.addListener('blur', () => navigation.setParams({ view: undefined }));
  }, [navigation, needsView]);
  wantEnded.current = searchFirst && !archived;
  const showEnded = wantEnded.current;
  const haveEnded = !!ended && ended.coach === coachId;
  useEffect(() => {
    if (showEnded && !haveEnded) void loadEnded(); // the roster reached 15 after this focus's read was skipped
  }, [showEnded, haveEnded, loadEnded]);
  // b#1141's server leaves blocked pairs out; the phone also leaves out clients on the coach's own block list, read on
  // mount (this phone's copy, then GET /users/blocks), and holds the rows until this phone's copy is read (LO B1).
  const blockList = useCoachBlockList();
  const blockKnown = !coachId || blockList.known;
  // Owner (b#1141): a blocked pair gets no messaging at all, so no Message, Nudge, Reply or Say hello on any lookup row.
  const blockedIds = useMemo(() => new Set(blockList.blockedIds), [blockList.blockedIds]);
  const canMessage = (c: RosterClient) => !blockedIds.has(c.id);
  const { waiting, undo } = useWaiting(coachId, waits, blockedIds);
  // LS-933R2 B1: the peek's Send nudge is messaging too: 'me' (this coach blocked them, the rows' rule), 'them' (the
  // server's closed_client_ids, a block either way), 'open', or null while either list is unread.
  const closedKnown = !!closedIds && closedIds.coach === coachId;
  const pairOf = (c: RosterClient): PeekPair => (!blockKnown || !closedKnown ? null
    : !canMessage(c) ? 'me' : closedIds?.ids.has(c.id) ? 'them' : 'open');
  const peekPair: PeekPair = peek ? pairOf(peek) : null;
  // LS-933R3 B1: the nudge form takes the same answer. A nudge the server refuses as closed is its newest answer for
  // that pair, so this visit's list holds the pair closed until the next read (a stale 'open' must not reopen it).
  const onRefused = useCallback((id: string) => setClosedIds((p) => (p ? { coach: p.coach, ids: new Set(p.ids).add(id) } : p)), []);
  // FIX-933R4: a row's form that the pair closes under says why itself; over the peek, the peek's line says it.
  const nudge = useLookupNudge(colors, pairOf, onRefused, peek != null, (id) => void markNudged(coachId, id));
  const nudged = useNudgedToday(coachId);
  const endedPage = useMemo(
    () => (ended && ended.coach === coachId && blockList.known ? withoutBlocked(ended.page, blockList.blockedIds) : null),
    [ended, coachId, blockList.known, blockList.blockedIds],
  );
  const endedOn = chip === 'ended' && endedPage != null;
  const { narrowing: narrowed, matches } = narrowRoster(query, chip === 'ended' ? null : chip, unread);
  const narrowing = narrowed || endedOn;
  // L2: the server's order (newest end first), and only clients on this coach's own list; typing still narrows it.
  const byId = new Map(roster.map((c) => [c.id, c]));
  const endedRows = endedOn && endedPage ? endedPage.items.flatMap((r) => { const c = byId.get(r.client_id); return c && matches(c) ? [{ c, r }] : []; }) : [];
  const results = endedOn ? endedRows.map((x) => x.c) : roster.filter(matches);
  const recent = recentFromRoster(recentIds ?? [], archived ? [] : roster);

  const canSelect = (several || canGive()) && !archived && !needsView && roster.length > 1;
  const pick = (c?: RosterClient) => navigation.navigate('SelectClients', { from: searchFirst ? { filter: chip === 'ended' && !endedOn ? null : chip, query } : { filter: null, query: '' }, ...(c ? { ids: [c.id] } : null) });
  const holdToPick = (c: RosterClient) => (canSelect ? () => pick(c) : undefined);
  const select = canSelect ? (
    <HapticPressable intent="light" containerStyle={s.selectBox} style={s.select} onPress={() => pick()} accessibilityRole="button" accessibilityLabel="Select" accessibilityHint="Pick several clients" testID="lookup-select">
      <Text style={s.selectText}>Select</Text>
    </HapticPressable>
  ) : null;

  // A row tap opens the peek sheet (and Opened recently); each sheet button opens today's screen for it.
  const openClient = (c: RosterClient) => {
    if (coachId) void rememberRecentClient(coachId, c.id);
    setPeek(c);
  };
  const openTarget = (c: RosterClient, t: PeekTarget) => {
    setPeek(null);
    const p = { clientId: c.id, clientName: rosterDisplayName(c) };
    if (t.screen === 'ClientDetail') navigation.navigate('ClientDetail', t.tab ? { ...p, initialTab: t.tab } : p);
    // FAST-FOOD-M: over the client's file, as from the file itself, so Back leads there and not to this list.
    else if (t.screen === 'ClientFood') { navigation.navigate('ClientDetail', p); navigation.navigate('ClientFood', p); }
    else if (t.screen === 'ClientPayments') navigation.navigate('ClientPayments', p);
    // #CARD-MESSAGE-ALL, #COACH-CHAT-BACK: with the six tabs the chat opens in Messages over the inbox; off, over this list.
    else openInboxChat(navigation, c.id, p.clientName);
  };
  const openMessages = (c: RosterClient) => openTarget(c, { screen: 'chat' });
  // LS-933R3 B1, every Nudge entry on this screen (row bell, Needs you Nudge, the peek): the form only for a pair known
  // open; otherwise the client's peek, which says why (the chat's closed line) or, while the pair is unread, no Send.
  const nudgeOrPeek = (c: RosterClient) => { if (!nudge.open(c)) openClient(c); };
  const runAction = (c: RosterClient, a: LookupAction) =>
    a === 'review' ? openTarget(c, { screen: 'ClientDetail', tab: 'timeline' }) : a === 'nudge' ? nudgeOrPeek(c) : openMessages(c);
  // Everyone opens at the top (search and chips), not at the scroll depth of the shorter Needs you list.
  const showEveryone = () => { scrollRef.current?.scrollTo({ y: 0, animated: false }); navigation.setParams({ view: undefined }); };
  const toggleArchived = () => { setChip(null); setFilterStatus(archived ? 'active' : 'archived'); };
  const jumpTo = (letter: string, animated: boolean) => {
    const present = LETTERS.slice(LETTERS.indexOf(letter)).find((l) => sectionY.current[l] != null);
    if (!present) return null;
    const y = azBase.current + sectionY.current[present] - insets.top - layout.statusBarGap;
    scrollRef.current?.scrollTo({ y: Math.max(0, y), animated });
    return present;
  };

  const avatar = (c: RosterClient, size: number) => (
    <MonogramBadge personId={c.id} name={rosterDisplayName(c)} tile={[s.avatar, { width: size, height: size }]}>
      <View style={[s.avatar, { width: size, height: size }]}>
        <Text style={[s.avatarText, { fontSize: Math.round(size * 0.35) }]} maxFontSizeMultiplier={1.3}>{initialsOf(c)}</Text>
      </View>
    </MonogramBadge>
  );
  const iconButton = (icon: 'chatbubble-ellipses-outline' | 'notifications-outline', label: string, onPress: () => void, id: string) => (
    <HapticPressable intent="light" style={s.iconBtn} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={id}>
      <Ionicons name={icon} size={20} color={colors.primary} />
    </HapticPressable>
  );
  // From 15 up each row is its own white card; under 15 the rows share one, with a thin line over all but the first (`k` 0).
  // Large text on a narrow phone, or a very long surname: the buttons go under the name, at the right, so a name keeps its whole words.
  const buttonsUnder = (name: string) => 52 + Math.max(84, ...name.split(' ').map((w) => 9 * w.length)) * fontScale + (searchFirst ? 88 : 42 + 62 * fontScale) > width - 2 * layout.gutter - 26;
  const clientRow = (c: RosterClient, r: LookupReason, trailing: React.ReactNode, wrote?: string | null, parts?: LineParts, k = 0) => {
    const name = rosterDisplayName(c);
    const messaged = nudged.has(c.id) ? NUDGED_TODAY : wrote;
    const under = !!trailing && buttonsUnder(name);
    return (
      <View key={c.id} style={[s.row, under && s.rowUnder, searchFirst ? s.rowCard : k > 0 && s.rowLine]}>
        <View style={under ? null : s.mid}>
          <HapticPressable intent="light" style={s.rowMain} onPress={() => openClient(c)} onLongPress={holdToPick(c)} accessibilityRole="button" accessibilityLabel={[name, r.text, messaged].filter(Boolean).join(', ')} testID={`lookup-row-${c.id}`}>
            {avatar(c, 40)}
            <View style={s.mid}>
              <Text style={s.name} numberOfLines={2}>{name}</Text>
              <View style={s.reasonRow}>
                {r.ok ? <View style={s.dot} /> : null}
                {parts ? <KeepTail parts={parts} style={s.reason} box={s.mid} testID={`lookup-line-${c.id}`} /> : <Text style={[s.reason, r.ok && s.reasonOk]} numberOfLines={3}>{r.text}</Text>}
              </View>
              {messaged ? (
                <View style={s.messaged}>
                  <Ionicons name="checkmark" size={14} color={colors.success} />
                  <Text style={[s.reason, s.messagedText]}>{messaged}</Text>
                </View>
              ) : null}
            </View>
            {trailing ? null : <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
          </HapticPressable>
        </View>
        {trailing ? <View style={[s.trailing, under && s.trailingUnder]}>{trailing}</View> : null}
      </View>
    );
  };
  const quickRow = (c: RosterClient) => {
    const name = rosterDisplayName(c);
    // A blocked client keeps the row (it opens the peek) with the chevron in place of Message and Nudge.
    return clientRow(c, { ...lookupReason(c, unread, 'recent'), ok: false }, canMessage(c) ? (
      <>
        {iconButton('chatbubble-ellipses-outline', `Message ${firstName(c)}`, () => openMessages(c), `lookup-message-${c.id}`)}
        {iconButton('notifications-outline', `Nudge, ${name}`, () => nudgeOrPeek(c), `lookup-nudge-${c.id}`)}
      </>
    ) : null);
  };
  // L2: "Plan ended {n} days ago · {package}" (RN3-30), "Messaged {Mon D}" (RN3-31) when the server has the coach's last
  // message, and Roman's mark in the bell's place: the ask-first draft the Home's list opens (RN3-41).
  const endedRow = ({ c, r }: { c: RosterClient; r: PlanEndedRow }) => clientRow(c, { text: rowLine(r), action: null, ok: false }, (
    <>
      {iconButton('chatbubble-ellipses-outline', `Message ${firstName(c)}`, () => openMessages(c), `lookup-message-${c.id}`)}
      <HapticPressable intent="light" style={s.iconBtn} onPress={() => setAsk({ ...planEndedAsk(r), onGone: () => void loadEnded() })} accessibilityRole="button" accessibilityLabel={`Ask Roman to write to ${firstName(c)}`} testID={`lookup-roman-${c.id}`}>
        <RomanMark size={24} r={14} />
      </HapticPressable>
    </>
  ), r.last_coach_message_at && endedPage ? messagedLine(r.last_coach_message_at, endedPage.time_zone) : null, rowParts(r));

  // One rule for the search box in the green and for the list it searches, so a box in use is never taken away and put back.
  const loading = isLoading || !blockKnown || (!!coachId && recentIds === null);
  const failed = !loading && !!loadError && roster.length === 0;
  const listing = !loading && !failed && searchFirst;
  const header = (
    <>
      {/* iOS overscroll above the green stays forest, never a strip of the page. */}
      <View style={s.pull} importantForAccessibility="no" accessibilityElementsHidden pointerEvents="none" testID="lookup-pull" />
      <View onLayout={(e) => setGreenH(e.nativeEvent.layout.height)} testID="lookup-masthead">
        <Masthead
          trailing={<Overline style={s.date}>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</Overline>}
          title={(
            <View style={s.titleRow}>
              <Text style={s.title} maxFontSizeMultiplier={2.3} accessibilityRole="header">Clients</Text>
              <View style={s.titleActions}>
                <HapticPressable intent="light" style={s.invite} onPress={() => navigation.navigate('InviteCodes')} accessibilityRole="button" accessibilityLabel="Invite" testID="lookup-invite">
                  <Ionicons name="person-add-outline" size={16} color={colors.primary} />
                  <Text style={s.inviteText}>Invite</Text>
                </HapticPressable>
              </View>
            </View>
          )}
        >
          <View style={s.countRow}>
            <View style={s.countSlot}>
              {known ? (
                <Text style={s.count} testID="lookup-count">{roster.length} {archived ? 'archived' : 'active'} {roster.length === 1 ? 'client' : 'clients'}</Text>
              ) : null}
            </View>
            {/* CHAT-COMMUNITY-M: while the Messages tab opens Community, the Messages list's Broadcasts button is here too. */}
            {chatOpensSpaces() ? <View style={s.broadcasts}><BroadcastsEntry refreshing={refreshing} /></View> : null}
          </View>
          {listing ? (
            <View style={s.search}>
              <Ionicons name="search" size={18} color={colors.textMuted} />
              <TextInput style={s.searchInput} value={query} onChangeText={setQuery} placeholder="Name, email or a filter" placeholderTextColor={colors.textMuted} accessibilityLabel="Name, email or a filter" autoCorrect={false} autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" testID="lookup-search" />
            </View>
          ) : null}
        </Masthead>
      </View>
      {said ? (
        <View style={s.said} testID="lookup-said">
          <Ionicons name="checkmark-circle-outline" size={20} color={colors.primary} />
          <Text style={s.saidText}>{said}</Text>
        </View>
      ) : null}
      <GivenLine onOpen={(run) => navigation.navigate('SeveralGiven', { run })} />
      {teamEntry ? <HapticPressable intent="light" style={s.azRow} onPress={() => navigation.getParent()?.navigate('TeamStack')} accessibilityRole="button" accessibilityLabel="Team" testID="lookup-team-entry">
        <Ionicons name="briefcase-outline" size={20} color={colors.textSecondary} /><Text style={s.azName}>Team</Text><Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </HapticPressable> : null}
      {coachLandingTab() === 'ClientsStack' ? <PushPermissionCard audience="coach" /> /* C-S-PUSH-3 + COACHLAND, as on today's list */ : null}
    </>
  );
  const stale = loadError && roster.length > 0 ? <Text style={[s.note, s.tip]} testID="lookup-stale">Clients did not refresh. Pull down to try again.</Text> : null;
  const privacy = (
    <View style={s.privacy}>
      <Ionicons name="shield-outline" size={16} color={colors.textMuted} style={s.privacyIcon} />
      <Text style={s.note}>You see your clients' workouts, food logs, weigh-ins and check-ins while you coach them.</Text>
    </View>
  );

  const sections = searchFirst ? groupByLetter(roster) : [];
  const presentLetters = sections.map((x) => x.letter).filter((l) => LETTERS.includes(l));
  let body: React.ReactNode;
  if (loading) body = <QuietLoading label="Loading clients" rows={5} testID="lookup-loading" />;
  else if (failed) {
    body = <QuietError message={loadError as string} onRetry={() => coachId && loadClients(coachId, filterStatus)} testID="lookup-error" />;
  } else if (!listing) {
    // Mockup 1's order: last logged first (sortRoster 'recent').
    // A blocked client's Reply, Nudge or Say hello is no action at all, so the sentence, the Needs you view and the Home's
    // tile never count it (one rule: needsYouReason).
    const all = sortRoster(roster, 'recent').map((c) => ({ c, r: needsYouReason(c, unread, blockedIds, undefined, waiting) }));
    const rows = needsView ? all.filter((x) => x.r.action) : all.map(({ c, r }) => {
      const open = r.action ? null : alertLine(alerts.items, c.id); // who stands there for an alert alone says so
      return { c, r: open ? { text: open, action: null, ok: false } : r };
    });
    // The Home card's own number (needsYouAreas), so the two pages never say two.
    const needs = needsYouAreas(all.filter((x) => x.r.action).map(({ c, r }) => ({ client: c, reason: r })), unread, alerts.items, blockedIds, waiting).total;
    const steady = all.filter(({ c, r }) => !r.action && !alertLine(alerts.items, c.id)).length;
    body = (
      <>
        {stale}
        {/* The sentence counts everyone, so the Needs you view with no one waiting still reads "Twelve are steady." */}
        {all.length > 0 ? (
          <View style={s.sentenceRow}>
            <Text style={s.sentence} testID="lookup-sentence">{needsYouSentence(needs, steady)}</Text>
            {select}
          </View>
        ) : null}
        {rows.length > 0 ? <View style={s.listCard} testID="lookup-card">{rows.map(({ c, r }, k) => clientRow(c, r, r.action ? (
          <HapticPressable intent="light" style={s.act} onPress={() => runAction(c, r.action as LookupAction)} accessibilityRole="button" accessibilityLabel={`${ACTION_LABEL[r.action]}, ${rosterDisplayName(c)}`} testID={`lookup-act-${c.id}`}>
            <Text style={s.actText}>{ACTION_LABEL[r.action]}</Text>
          </HapticPressable>
        ) : null, null, undefined, k))}</View> : null}
        {needsView && all.length > 0 ? (
          <HapticPressable intent="light" style={s.azRow} onPress={showEveryone} accessibilityRole="button" accessibilityLabel={`Everyone, ${all.length}`} testID="lookup-everyone-link">
            <Ionicons name="people-outline" size={20} color={colors.textSecondary} />
            <Text style={s.azName}>Everyone</Text>
            <Text style={s.azWhen}>{all.length}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </HapticPressable>
        ) : null}
        <View style={s.card}>
          <Text style={s.cardTitle}>Add your next client</Text>
          {/* The button only opens Codes, so it waits for nothing; until Get paid is finished this is where the sign-up talk sends the coach (INVITE-STRIPE-STOP-M). */}
          {share === 'stop' ? <FinishGetPaid navigation={navigation} style={s.stop} sentenceStyle={s.cardBody} /> : (
            <>
              <Text style={s.cardBody}>Share your code or link. New clients land here with a New tag for their first week.</Text>
              <HapticPressable intent="medium" style={s.outlineBtn} onPress={() => navigation.navigate('InviteCodes')} accessibilityRole="button" accessibilityLabel="Share invite code" testID="lookup-share-code">
                <Text style={s.outlineBtnText}>Share invite code</Text>
              </HapticPressable>
            </>
          )}
        </View>
        {privacy}
        {archivedCount !== 0 ? ( // an unknown count (full first page, failed read) still shows the link
          <HapticPressable intent="light" style={s.archivedLink} onPress={toggleArchived} accessibilityRole="button" accessibilityLabel="Archived" testID="lookup-archived-link">
            <Text style={s.chipText}>Archived</Text>
          </HapticPressable>
        ) : null}
      </>
    );
  } else {
    const chipCount = (f: LookupFilter) => roster.filter((c) => matchesLookupFilter(c, f, unread)).length;
    body = (
      <>
        <View style={s.chips}>
          {(archived ? [] : FILTERS).map((f) => (
            <HapticPressable key={f} intent="light" containerStyle={s.chipBox} style={s.chipTarget} onPress={() => setChip(chip === f ? null : f)} accessibilityRole="button" accessibilityState={{ selected: chip === f }} accessibilityLabel={`${FILTER_LABELS[f]}, ${chipCount(f)}`} testID={`lookup-chip-${f}`}>
              <View style={[s.chip, chip === f && s.chipOn]}><Text style={[s.chipText, chip === f && s.chipTextOn]}>{FILTER_LABELS[f]} <Text style={s.chipCount}>{chipCount(f)}</Text></Text></View>
            </HapticPressable>
          ))}
          {!archived && endedPage ? ( // RN3-38; {n} is the server's `total`, as on the Home
            <HapticPressable intent="light" containerStyle={s.chipBox} style={s.chipTarget} onPress={() => setChip(chip === 'ended' ? null : 'ended')} accessibilityRole="button" accessibilityState={{ selected: chip === 'ended' }} accessibilityLabel={planEndedTitle(endedPage.total)} testID="lookup-chip-ended">
              <View style={[s.chip, chip === 'ended' && s.chipOn]}><Text style={[s.chipText, chip === 'ended' && s.chipTextOn]}>Plan ended last 7 days <Text style={s.chipCount}>{endedPage.total}</Text></Text></View>
            </HapticPressable>
          ) : null}
          <HapticPressable intent="light" containerStyle={s.chipBox} style={s.chipTarget} onPress={toggleArchived} accessibilityRole="button" accessibilityState={{ selected: archived }} accessibilityLabel={archivedCount != null || archived ? `Archived, ${archived ? roster.length : archivedCount}` : 'Archived'} testID="lookup-chip-archived">
            <View style={[s.chip, archived && s.chipOn]}><Text style={[s.chipText, archived && s.chipTextOn]}>
              Archived{archived || archivedCount != null ? <Text style={s.chipCount}> {archived ? roster.length : archivedCount}</Text> : null}
            </Text></View>
          </HapticPressable>
        </View>
        {stale}
        {narrowing ? (
          <>
            <View style={s.sect}><Overline style={s.eyebrow}>{results.length} {results.length === 1 ? 'result' : 'results'}</Overline>{results.length > 0 ? select : null}</View>
            {results.length > 0 ? (endedOn ? endedRows.map(endedRow) : results.map(quickRow)) : <EmptyStateNoResults query={query} onClearSearch={() => { setQuery(''); setChip(null); }} />}
          </>
        ) : (
          <>
            {recent.length > 0 ? (
              <>
                <View style={s.sect}><Overline style={s.eyebrow}>Opened recently</Overline><Text style={s.note}>On this phone</Text></View>
                {recent.map(quickRow)}
              </>
            ) : null}
            <View style={[s.sect, s.azList]} onLayout={(e) => setEveryoneY(e.nativeEvent.layout.y)} testID="lookup-everyone">
              <Overline style={s.eyebrow}>{archived ? 'Archived' : 'Everyone'} {roster.length}</Overline>
              <Text style={[s.note, !!select && s.noteBeside]}>A to Z</Text>
              {select}
            </View>
            <View style={s.azList} onLayout={(e) => { azBase.current = e.nativeEvent.layout.y; }}>
              {sections.map(({ letter, clients: group }) => (
                <View key={letter} onLayout={(e) => { sectionY.current[letter] = e.nativeEvent.layout.y; }} testID={`lookup-letter-${letter}`}>
                  <Text style={s.letter} accessibilityRole="header">{letter}</Text>
                  {group.map((c) => {
                    const name = rosterDisplayName(c);
                    const when = lastLoggedWord(c);
                    return (
                      <HapticPressable key={c.id} intent="light" style={s.azRow} onPress={() => openClient(c)} onLongPress={holdToPick(c)} accessibilityRole="button" accessibilityLabel={`${name}, ${when}`} testID={`lookup-az-${c.id}`}>
                        {avatar(c, 32)}
                        <View style={s.azWords}>
                          <Text style={s.azFull} numberOfLines={2}>{name}</Text>
                          <Text style={s.azWhen} numberOfLines={2}>{when}</Text>
                        </View>
                      </HapticPressable>
                    );
                  })}
                </View>
              ))}
            </View>
            <Text style={[s.note, s.tip]}>Tip: filters combine with typing, so “quiet ben” finds Ben Carter.</Text>
          </>
        )}
        {privacy}
      </>
    );
  }

  // Large text, a short phone or the offline band: the 26 letters shrink until all of them stand above the tab bar, where the page ends
  // (a phone may draw each line up to a pixel higher). Until the page is measured the window less 100 stands in for it; that also stays
  // the most they get, so letters that fit without the band do not move.
  const indexRoom = Math.min(height - 100, (pageH || height) - LETTERS.length / scale) - insets.top - INDEX_TOP;
  const indexFit = Math.min(1, indexRoom / (LETTERS.length * INDEX_LINE * fontScale));
  const overlays = (
    <>
      {peek ? null : nudge.modal}
      <ClientPeekSheet client={peek} onClose={() => setPeek(null)} onOpen={openTarget} onNudge={nudge.open} pair={peekPair}
        unread={peek && closedKnown ? unread[peek.id] : undefined}>
        {peek ? nudge.modal : null}
      </ClientPeekSheet>
      <HomeSheet list={null} ask={ask} onCloseList={() => setAsk(null)} onCloseAsk={() => setAsk(null)} onSent={() => void loadSide()} />
    </>
  );
  if (needsView) {
    // NEEDS-YOU-M: variant B of NEEDS-YOU-R2, the Home card's grouping (needsYouAreas), so its numbers are the list's.
    const all = sortRoster(archived ? [] : roster, 'recent');
    const areasOf = (who: WaitingByClient) => needsYouAreas(
      all.map((client) => ({ client, reason: needsYouReason(client, unread, blockedIds, undefined, who) })).filter((r) => r.reason.action !== null),
      unread, alerts.items, blockedIds, who,
    );
    // NEEDS-ANSWER-M: the numbers leave out who was marked Done; that row stands in its place, with Undo, until the coach leaves.
    const routine = areasOf({ ...waiting, ...undo }).routine.map((r) => (r.reason.since && undo[r.client.id] ? { ...r, done: true } : r));
    const openActions = () => navigation.getParent()?.navigate('CommandCenter', { tab: 'action-queue' });
    return (
      <View style={s.screen} onLayout={onPage}>
        <ForestStatusBar />
        <NeedsYouList
          areas={areasOf(waiting)}
          routine={routine}
          rosterCount={roster.length}
          nudged={nudged}
          loading={archived || isLoading || !blockKnown || alerts.state === 'loading' || unreadState === 'loading'}
          error={loadError || (unreadState === 'error' ? 'Clients did not load. Check the connection and try again.' : null)}
          alertsFailed={alerts.state === 'error'}
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          onRetry={() => { if (coachId) loadClients(coachId, 'active'); void loadSide(); }}
          onBack={() => navigation.getParent()?.navigate('CommandCenter')}
          onOpenSafety={(i) => {
            if (!isSafetyAlert(i)) openActions(); // a community alert is dismissed only there
            else navigation.navigate('CoachSafetyAlert', { alertType: i.alert_type, clientId: i.client_id, clientName: i.client_name, quote: i.quote ?? null, sentAt: i.sent_at ?? i.created_at });
          }}
          // Every other alert opens Actions, where it is read and dismissed (the Home has no Open alerts row now).
          onOpenAlert={openActions}
          onOpenClient={openClient}
          onAction={runAction}
          onDone={(c, done) => { if (coachId) { if (done) markDone(coachId, c.id, waiting[c.id]); else undoDone(coachId, c.id); } }}
        />
        {overlays}
      </View>
    );
  }

  return (
    <View style={s.screen} onLayout={onPage}>
      <AndroidKeyboardSpace><ScrollView
        ref={scrollRef}
        testID="lookup-scroll"
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        scrollEventThrottle={64}
        onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; onScrollY.current?.(scrollY.current); }}
        // Under the clock's strip and, on iPhone, over the forest block; Android's spinner is on a white disc of its own.
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} progressViewOffset={insets.top} style={s.spinner} tintColor={sem.textOnAccent} colors={[colors.primary]} />}
      >
        {header}
        {body}
      </ScrollView></AndroidKeyboardSpace>
      {/* The index (top at insets.top + 72) shows once Everyone is near the top and the green's foot is above it, so it never lies on the green. */}
      <LookupSideIndex
        enabled={searchFirst && !narrowing && everyoneY != null && roster.length > 0}
        from={Math.max((everyoneY ?? 0) - 200, greenH - INDEX_TOP) - insets.top}
        scrollY={scrollY}
        listen={onScrollY}
        present={presentLetters}
        onJump={jumpTo}
        style={[s.index, { top: insets.top + INDEX_TOP }]}
        letterStyle={[s.indexLetter, { fontSize: 11 * indexFit, lineHeight: INDEX_LINE * indexFit }]}
      />
      {overlays}
    </View>
  );
}

const makeStyles = ({ colors, semanticColors: sem, colorScheme }: ReturnType<typeof useTheme>) => {
  // Small grey text on a light ground is graphite (owner #168-13); a dark scheme keeps the theme's.
  const small = colorScheme === 'dark' ? colors.textMuted : palette.graphite;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { paddingHorizontal: layout.gutter, paddingBottom: 104 },
    pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000, backgroundColor: sem.surface.masthead },
    spinner: { zIndex: 1 },
    date: { color: sem.textOnMastheadMuted, flexShrink: 1 },
    // The pills (as wide around their words as Broadcasts) stand beside the title from 360 wide; else they wrap under it.
    titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 8 },
    title: { ...typography.display, fontSize: 40, lineHeight: 50, flexGrow: 1, color: sem.textOnAccent },
    titleActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, maxWidth: '100%' },
    invite: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: layout.touchMin, paddingHorizontal: spacing.md, borderRadius: radius.chip, backgroundColor: sem.textOnAccent },
    inviteText: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', color: colors.primary },
    // The count and, at the right under the pills, Broadcasts, as far below them (8) as they are apart. Like the title's
    // row, the button wraps under the count when large text leaves no room beside it.
    countRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 },
    countSlot: { flexGrow: 1, maxWidth: '100%' },
    count: { ...typography.bodySmall, color: sem.textOnMastheadMuted },
    broadcasts: { marginTop: 2 },
    said: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
    saidText: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', color: colors.textPrimary, flex: 1 },
    sentenceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginTop: 18, marginBottom: 12 },
    sentence: { ...typography.bodySmall, color: colors.textPrimary, flex: 1 },
    // A word of 44 by 44 to the finger that takes no more of the line than its letters.
    selectBox: { marginVertical: -11, flexShrink: 0 },
    select: { minWidth: layout.touchMin, minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'flex-end' },
    selectText: { ...typography.bodySmall, fontFamily: 'Inter_600SemiBold', color: colors.primary },
    noteBeside: { marginRight: 'auto' },
    row: { flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingRight: 12 },
    rowUnder: { flexDirection: 'column', alignItems: 'stretch' },
    rowCard: { marginTop: 8, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: sem.border, backgroundColor: sem.bgSurface },
    listCard: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: sem.border, backgroundColor: sem.bgSurface },
    rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: sem.border },
    rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingVertical: 12, minHeight: 64 },
    trailing: { flexDirection: 'row' },
    trailingUnder: { alignSelf: 'flex-end', marginTop: -6, marginBottom: 10 },
    mid: { flex: 1, minWidth: 0 },
    avatar: { borderRadius: radius.chip, borderWidth: 1, borderColor: sem.surface.sageLine, backgroundColor: sem.bgSurface, alignItems: 'center', justifyContent: 'center' },
    avatarText: { fontFamily: 'Inter_600SemiBold', color: colors.primary },
    name: { ...typography.h4, color: colors.textPrimary },
    reasonRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
    reason: { ...typography.bodySmall, color: small, flexShrink: 1 },
    reasonOk: { color: colors.textPrimary },
    // RENEWAL3 L2 (r3.py `.k4msg`): 13/18 medium, a 14 check, 5 apart (LS B1).
    messaged: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
    messagedText: { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18, color: colors.success },
    dot: { width: 7, height: 7, borderRadius: radius.chip, backgroundColor: colors.primary },
    act: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderRadius: radius.chip, borderWidth: 1, borderColor: colors.primary, marginLeft: 8 },
    actText: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', color: colors.primary },
    iconBtn: { width: 44, height: 44, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
    card: { marginTop: 22, padding: 20, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: sem.border, backgroundColor: sem.bgSurface },
    cardTitle: { ...typography.h3, color: colors.textPrimary },
    cardBody: { ...typography.bodySmall, color: small, marginTop: 6, marginBottom: 16 },
    stop: { gap: 0 },
    outlineBtn: { minHeight: 44, borderRadius: radius.button, borderWidth: 1, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
    outlineBtnText: { ...typography.bodyMd, fontSize: 15, color: colors.primary },
    privacy: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderColor: sem.border, marginTop: 18 },
    privacyIcon: { marginTop: 2 },
    note: { ...typography.caption, fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, letterSpacing: 0, color: small, flexShrink: 1 },
    tip: { marginTop: 14 },
    archivedLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
    search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, marginTop: 8, paddingHorizontal: 14, borderRadius: radius.input, backgroundColor: sem.bgSurface },
    searchInput: { ...typography.body, flex: 1, minWidth: 0, minHeight: 54, color: colors.textPrimary, paddingVertical: 0 }, // as high as its box, so the whole box takes a tap
    chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, marginTop: 10 }, // 44 pt targets around 36 pt pills (as the peek sheet)
    chipBox: { maxWidth: '100%' }, // at the largest text a long chip takes a second line
    chipTarget: { minHeight: layout.touchMin, paddingVertical: 4, justifyContent: 'center' },
    chip: { minHeight: 36, paddingHorizontal: 14, justifyContent: 'center', borderRadius: radius.chip, borderWidth: 1, borderColor: sem.border, backgroundColor: sem.bgSurface },
    chipOn: { borderColor: colors.primary },
    chipText: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', lineHeight: 18, color: colors.textPrimary },
    chipTextOn: { color: colors.primary },
    chipCount: { fontFamily: 'Inter_600SemiBold', color: small },
    sect: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 10, marginTop: 22, marginBottom: 4 },
    eyebrow: { fontFamily: 'Inter_600SemiBold', color: colors.primary },
    azList: { paddingRight: 20 },
    letter: { ...typography.h2, color: colors.primary, marginTop: 12, paddingBottom: 4 },
    azRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: sem.border },
    azWords: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 2 }, // the day goes under the name, at the right, when the two do not fit on one line
    azName: { ...typography.h4, flex: 1, color: colors.textPrimary },
    azFull: { ...typography.h4, flexShrink: 1, color: colors.textPrimary },
    azWhen: { ...typography.bodySmall, color: small, maxWidth: '100%', marginLeft: 'auto', textAlign: 'right' },
    index: { position: 'absolute', right: 0, width: layout.touchMin, alignItems: 'flex-end', paddingRight: 4 }, // one 44 pt wide strip over the row's right padding
    indexLetter: { ...typography.caption, fontFamily: 'Inter_600SemiBold', letterSpacing: 0, color: colors.primary, paddingHorizontal: 4 },
  });
};
