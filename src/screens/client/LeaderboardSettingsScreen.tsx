/**
 * LeaderboardSettingsScreen: "Board settings", behind the sliders of the leaderboard (LEADERBOARD-SETTINGS-M, Style B of
 * the owner's picked drawings). A client sees exactly what others see, turns it on or off, and chooses the name.
 *
 * - "What others see now" is what the server has said yes to, never what was only tapped or typed. `viewer.is_opted_in`
 *   alone decides it, never the list. The own score is not on the page while nobody else sees it (the server sends it).
 * - A save that fails may have reached the server, so the board is read once more before the page says anything: it never
 *   says "private" without the server's word.
 * - The server keeps a name only while the score is shared: a name typed in private goes along with the switch.
 * - "Member" is the server's word for no name. In the field, the switch would save it as the chosen public name.
 * - The drawing has no save button: a name is saved when the field or the page is left. Back waits for the answer, of the
 *   switch too.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { NavigationContext, useNavigation, usePreventRemove } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import CommunityPage from '../../components/community/CommunityPage';
import { CommunityDidNotLoad, CommunityWait } from '../../components/community/CommunityStates';
import { useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import { useMyCoachName } from '../../hooks/useCommunity';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { contentRejectedMessage } from '../../api/communitySafetyApi';
import { MEMBER } from '../../api/memberName';
import { readUserCacheSync } from '../../lib/userCache';
import { getLeaderboard, setLeaderboardOptIn, type LeaderboardResponse } from '../../services/leaderboardApi';
import { useTheme } from '../../theme/useTheme';
import { brand, forestPop as fp, neutral, radius } from '../../theme/tokens';
import { useScreenInsets } from '../../ui';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useFieldInView } from '../../ui/layout/keepInView';
import { firstNameOrNull, fullNameFor, YOUR_COACH, type NamedPerson } from '../../utils/userName';

const BAR = { title: 'Board settings', subtitle: 'Leaderboard', headerTestID: 'leaderboard-settings', testID: 'leaderboard-settings-screen' };
/** What the score is made of, in percent: the server's own shares (backend leaderboard.service.ts, W_CHECKIN to W_STREAK). */
export const SCORE_PARTS = { checkIns: 30, workouts: 25, meals: 20, messages: 15, streak: 10 } as const;
const whatCounts = (coach: string): string =>
  `Check-ins ${SCORE_PARTS.checkIns}%, workouts logged ${SCORE_PARTS.workouts}%, meals logged ${SCORE_PARTS.meals}%, ` +
  `messages with ${coach} ${SCORE_PARTS.messages}%, check-in streak ${SCORE_PARTS.streak}%.`;

/** The name the server gives a person who chose none: the first word and the last word's first letter ("Jordan B."). */
function usualName(person: NamedPerson | null): string {
  const words = (fullNameFor(person) ?? '').split(/\s+/).filter(Boolean);
  if (!words.length) return MEMBER;
  return words.length > 1 ? `${words[0]} ${Array.from(words[words.length - 1])[0]}.` : words[0];
}

interface Page {
  phase: 'loading' | 'failed' | 'ready';
  /** Where the switch stands: at once, before the server has answered. */
  on: boolean;
  /** What the server has said yes to: shared or not, the name chosen ('' for none), the name shown for it, the score. */
  shared: boolean;
  name: string;
  shown: string;
  score: number | null;
  typed: string;
  switching: boolean;
  saving: boolean;
  /** The name the server has just taken, for the tick, and the last one it has not. */
  saved: string | null;
  failed: string | null;
  problem: { at: 'switch' | 'name'; words: string } | null;
}
const START: Page = {
  phase: 'loading', on: false, shared: false, name: '', shown: '', score: null, typed: '',
  switching: false, saving: false, saved: null, failed: null, problem: null,
};

const NOT_SAVED = { switch: 'Could not save your preference. Try again.', name: 'Could not save your display name. Try again.' };
const ownRow = (board: LeaderboardResponse | null) => (board?.viewer.is_opted_in ? board.entries.find((e) => e.isRequester) : undefined);

/** Reads and saves the person's place on the board. `usual`: the name the board shows for a person who chose none. */
function useBoardSettings(usual: string) {
  const [page, setPage] = useState(START);
  const now = useRef(page); // the same page for a save that answers later
  const usualNow = useRef(usual);
  usualNow.current = usual;
  const put = useCallback((change: Partial<Page>) => { now.current = { ...now.current, ...change }; setPage(now.current); }, []);

  /** What the board says: shared or not, the name and the score. A name typed since then stays in the field. */
  const show = useCallback((board: LeaderboardResponse) => {
    const own = ownRow(board);
    const shown = own?.displayName ?? usualNow.current;
    const name = shown === MEMBER || shown === usualNow.current ? '' : shown;
    const { typed, name: before } = now.current;
    put({
      phase: 'ready', shared: board.viewer.is_opted_in, name, shown, score: own?.combinedScore ?? board.viewer.score,
      typed: typed.trim() === before ? name : typed,
    });
  }, [put]);
  const load = useCallback(async () => {
    put({ phase: 'loading' });
    const board = await getLeaderboard().catch(() => null);
    if (!board) return put({ phase: 'failed' });
    show(board);
    put({ on: board.viewer.is_opted_in });
  }, [put, show]);
  useEffect(() => { void load(); }, [load]);

  // One save at a time, in the order asked: a name can never turn on again what the switch has just turned off.
  const line = useRef<Promise<boolean>>(Promise.resolve(true));
  /** `before`: whether the save ahead of this one was taken. */
  const inLine = useCallback((job: (before: boolean) => Promise<boolean>): Promise<boolean> => {
    const done = line.current.then(job);
    line.current = done;
    return done;
  }, []);
  const saves = useRef(0);
  /** Asks the server for `enabled` and `name`. Yes: the page shows it, then reads the row again as the board has it. */
  const ask = useCallback(async (enabled: boolean, name: string, by: 'switch' | 'name'): Promise<boolean> => {
    saves.current += 1;
    const mine = saves.current;
    const end = (change: Partial<Page>) => {
      put({ saving: false, ...change });
      // A switch turned while the name was on its way stays where it is: its own answer comes.
      if (by === 'switch' || !now.current.switching) put({ switching: false, on: now.current.shared });
    };
    let board: LeaderboardResponse | null = null;
    try {
      await setLeaderboardOptIn({ enabled, displayName: enabled && name ? name : undefined });
    } catch (err) {
      const failed = enabled ? name : now.current.typed.trim(); // a name that waits behind a stop is not sent by itself either
      // The server's word check says why; that reason belongs to the name, also when the switch sent it.
      const why = contentRejectedMessage(err);
      if (why) { end({ failed, problem: { at: 'name', words: why } }); return false; }
      // Any other failure may be a lost answer to a save the server took. Until the board says so, nothing here says "private".
      if (enabled && !now.current.shared) put({ phase: 'loading' });
      board = await getLeaderboard().catch(() => null);
      const taken = board?.viewer.is_opted_in === enabled && (by === 'switch' || ownRow(board)?.displayName === (name || usualNow.current));
      if (!taken) {
        if (board) show(board);
        const unknown = now.current.phase === 'loading';
        end(unknown ? { phase: 'failed' } : { failed, problem: { at: by, words: NOT_SAVED[by] } });
        return false;
      }
    }
    const own = ownRow(board);
    end({
      phase: 'ready', shared: enabled, name: enabled ? name : '', shown: own?.displayName ?? (name || usualNow.current),
      score: own?.combinedScore ?? now.current.score,
      saved: enabled && (name || now.current.saving) ? name : null, failed: null, problem: null,
    });
    if (enabled && !board) {
      void getLeaderboard().then((answer) => {
        const row = ownRow(answer);
        if (row && mine === saves.current) put({ shown: row.displayName, score: row.combinedScore });
      }).catch(() => undefined); // the row stays as saved
    }
    return true;
  }, [put, show]);

  const turn = useCallback((on: boolean) => {
    if (now.current.switching) return;
    void HapticService.selection();
    const name = now.current.typed.trim();
    put({ on, switching: true, problem: null });
    void inLine(() => ask(on, name, 'switch'));
  }, [ask, inLine, put]);

  /** Saves the typed name if the board has another one. False: not saved, or the switch before it was not, and the page says why. */
  const saveName = useCallback((again: boolean): Promise<boolean> => {
    const behind = now.current.switching;
    return inLine(async (before) => {
      if (behind && !before) return false;
      const name = now.current.typed.trim();
      if (!now.current.shared || !now.current.on || name === now.current.name) return true;
      if (name === now.current.failed && (!again || now.current.problem?.at === 'switch')) return false;
      put({ saving: true, problem: null });
      return ask(true, name, 'name');
    });
  }, [ask, inLine, put]);

  const type = useCallback((typed: string) => {
    const { problem, failed } = now.current;
    const waits = problem?.at === 'switch'; // the reason stays, and a name typed after it is a new word: it may be sent
    put({ typed, problem: waits ? problem : null, failed: waits ? null : failed });
  }, [put]);
  return { page, load, turn, type, saveName };
}

/** An iPhone says these words aloud when they come; Android's own live region does it there. */
function useSpoken(words: string | null): void {
  useEffect(() => { if (Platform.OS === 'ios' && words) AccessibilityInfo.announceForAccessibility(words); }, [words]);
}

/**
 * Stands on the page only while the switch is on its way or the field holds a name the board does not have. Back, the
 * phone's own Back and the swipe then wait for the answer (usePreventRemove, because an iPhone's swipe does not ask a
 * listener). A second Back waits for nothing.
 */
function HoldBack({ save }: { save: () => Promise<boolean> }): null {
  const navigation = useNavigation();
  const waiting = useRef(false);
  usePreventRemove(true, ({ data }) => {
    const first = !waiting.current;
    waiting.current = first;
    if (!first) return navigation.dispatch(data.action);
    void save().then((saved) => {
      if (saved && waiting.current) navigation.dispatch(data.action);
      waiting.current = false;
    });
  });
  return null;
}

export default function LeaderboardSettingsScreen({ route }: { route?: { params?: { at?: 'what-counts' } } }): React.ReactElement {
  const navigation = useContext(NavigationContext);
  const insets = useScreenInsets();
  const { semanticColors: sc } = useTheme();
  const user = useCurrentUser();
  const client = user ?? readUserCacheSync();
  const usual = useMemo(() => usualName(client), [client]);
  // The coach as Community home names them, and by no name once the coaching chat is closed.
  const chat = useCoachChatClosed(client?.coach_id);
  const coachName = firstNameOrNull(useMyCoachName(client?.coach_id).name);
  const coach = chat.known && !chat.closed && coachName ? coachName : YOUR_COACH;

  const { page, load, turn, type, saveName } = useBoardSettings(usual);
  const typed = page.typed.trim();
  const ticked = page.shared && page.saved !== null && page.saved === typed;
  useSpoken(page.problem?.words ?? null);
  useSpoken(ticked ? 'Saved' : null);

  // Another tab in front, or the keyboard put away with the phone's own key: the field is left there too.
  const field = useRef<TextInput>(null);
  const [inUse, setInUse] = useState(false);
  useEffect(() => navigation?.addListener('blur', () => { void saveName(false); }), [navigation, saveName]);
  useEffect(() => {
    const hidden = Keyboard.addListener('keyboardDidHide', () => field.current?.blur());
    return () => hidden.remove();
  }, []);
  useEffect(() => { if (page.phase !== 'ready') setInUse(false); }, [page.phase]); // a field that goes says no blur

  const view = useFieldInView(90); // the field over the keyboard, with the line or the reason under it
  // "How the score works" on the board opens the page here.
  const counts = useRef<Text>(null);
  const [countsY, setCountsY] = useState<number | null>(null);
  const atCounts = route?.params?.at === 'what-counts';
  const toCounts = atCounts && countsY !== null;
  useEffect(() => {
    if (!toCounts) return undefined;
    view.ref.current?.scrollTo({ y: countsY - 20, animated: false });
    // Once the page has slid in: before that the phone gives the focus to the bar again.
    const later = setTimeout(() => {
      if (Platform.OS !== 'web' && counts.current) AccessibilityInfo.sendAccessibilityEvent(counts.current, 'focus');
    }, 500);
    return () => clearTimeout(later);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the page opens; not when the lines above it grow
  }, [toCounts]);

  const hold = page.switching || (page.shared && typed !== page.name && typed !== page.failed) ? <HoldBack save={() => saveName(false)} /> : null;
  if (page.phase !== 'ready') {
    return (
      <CommunityPage {...BAR}>
        {hold}
        {page.phase === 'loading' ? <View style={s.wait}><CommunityWait label="Loading leaderboard settings" testID="leaderboard-settings-loading" /></View>
          : <CommunityDidNotLoad words="Board settings did not load. Check your connection, then try again."
            retryLabel="Retry loading board settings" onRetry={() => void load()} testID="leaderboard-settings-error" />}
      </CommunityPage>
    );
  }

  const problem = (at: 'switch' | 'name') => (page.problem?.at !== at ? null : (
    <Text style={s.problem} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="leaderboard-settings-problem">{page.problem.words}</Text>
  ));
  return (
    <CommunityPage {...BAR}>
      {hold}
      <ScrollView {...view} contentContainerStyle={[s.page, { paddingBottom: 24 + insets.bottom }]} keyboardShouldPersistTaps="handled">
        <View style={[s.card, s.first]}>
          <Text accessibilityRole="header" style={s.overline}>What others see now</Text>
          {page.shared ? (
            <>
              <View style={[s.panel, s.row]} accessible testID="leaderboard-settings-panel"
                accessibilityLabel={page.score === null ? page.shown : `${page.shown}, score ${page.score} of 100`}>
                <View style={s.who}>
                  <Text style={s.strong}>{page.shown}</Text>
                  <View style={[s.track, { backgroundColor: sc.data.trackLight }]}>
                    {page.score ? <View style={[s.fill, { width: `${Math.min(100, page.score)}%` }]} /> : null}
                  </View>
                </View>
                {page.score === null ? null : <Text style={[s.strong, s.score]}>{page.score}</Text>}
              </View>
              <Text style={[s.small, s.under]}>You can stop any time.</Text>
            </>
          ) : (
            <View style={s.panel} accessible testID="leaderboard-settings-panel">
              <Text style={s.strong}>Nothing. You are private.</Text>
              <Text style={s.small}>Your name and score stay off the board until you share.</Text>
            </View>
          )}
          {/* The whole row is the switch for a finger; for a screen reader the switch itself says it all. */}
          <Pressable accessible={false} disabled={page.switching} onPress={() => turn(!page.on)} style={s.switchRow} testID="leaderboard-settings-toggle-row">
            <Text style={s.switchText} accessible={false} importantForAccessibility="no">Share my place</Text>
            <Switch value={page.on} onValueChange={turn} disabled={page.switching} accessibilityLabel="Share my place" testID="leaderboard-opt-in-switch"
              trackColor={{ false: fp.sageLine, true: fp.forest }} thumbColor={neutral[0]} ios_backgroundColor={fp.sageLine} />
          </Pressable>
          {problem('switch')}
        </View>

        <View style={[s.card, s.second]}>
          <Text accessibilityRole="header" style={s.overline}>Name on the board</Text>
          <View style={[s.field, inUse ? s.fieldInUse : null]}>
            <TextInput
              ref={field}
              value={page.typed}
              onChangeText={type}
              onFocus={() => setInUse(true)}
              onBlur={() => { setInUse(false); void saveName(true); }}
              placeholder={usual === MEMBER ? undefined : usual}
              placeholderTextColor={fp.n700}
              maxLength={40}
              autoCapitalize="words"
              returnKeyType="done"
              accessibilityLabel="Name on the board"
              style={s.input}
              testID="leaderboard-settings-name-input"
            />
            {page.saving ? <ActivityIndicator color={fp.forest} accessibilityLabel="Saving" />
              : ticked ? (
                <View accessible accessibilityLabel="Saved" accessibilityLiveRegion="polite" testID="leaderboard-settings-saved">
                  <Ionicons name="checkmark" size={22} color={fp.forest} />
                </View>
              ) : null}
          </View>
          {problem('name') ?? <Text style={[s.small, s.under]}>Up to 40 characters. Blank uses your first name and last initial.</Text>}
        </View>

        <View style={s.plain} onLayout={atCounts ? (e) => setCountsY(e.nativeEvent.layout.y) : undefined} testID="leaderboard-settings-what-counts">
          <Text ref={counts} accessibilityRole="header" style={s.overline}>What counts, last 30 days</Text>
          <Text style={s.body}>{whatCounts(coach)}</Text>
        </View>
        <View style={s.plain}>
          <Text accessibilityRole="header" style={s.overline}>Never shown</Text>
          <Text style={s.body}>Body weight, body fat, money, and health data you have not shared.</Text>
        </View>
      </ScrollView>
    </CommunityPage>
  );
}

const CARD = 20; // GOAL 12: a card of the community's pages, with a line and no shadow
const s = StyleSheet.create({
  page: { paddingTop: 20 },
  wait: { padding: 16, paddingTop: 20 },
  card: { marginHorizontal: 16, paddingHorizontal: 20, paddingTop: 20, backgroundColor: neutral[0], borderWidth: 1, borderRadius: CARD, borderColor: fp.sageLine },
  first: { paddingBottom: 8 },
  second: { marginTop: 16, paddingBottom: 20 },
  plain: { marginHorizontal: 24, marginTop: 20 },
  overline: { fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.1, textTransform: 'uppercase', color: brand[500], marginBottom: 8 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 24, color: fp.n700 },
  small: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: fp.n700 },
  strong: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: fp.ink },
  under: { marginTop: 8 },
  // The own row as the board draws it.
  panel: { minHeight: 54, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 11, borderRadius: radius.input, backgroundColor: fp.sage },
  row: { flexDirection: 'row', alignItems: 'center', columnGap: 12 },
  who: { flex: 1, minWidth: 0 },
  score: { minWidth: 24, textAlign: 'right', fontVariant: ['tabular-nums'] },
  track: { height: 5, borderRadius: radius.chip, overflow: 'hidden', marginTop: 5 },
  fill: { height: 5, borderRadius: radius.chip, backgroundColor: fp.forest },
  switchRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', columnGap: 12 },
  switchText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, color: fp.ink },
  // GOAL: 52 tall, a line at rest and a forest edge in use; the padding gives way to the thicker edge.
  field: { minHeight: 52, flexDirection: 'row', alignItems: 'center', columnGap: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: fp.sageLine, borderRadius: radius.input, backgroundColor: neutral[0] },
  fieldInUse: { borderWidth: 1.5, borderColor: fp.forest, paddingHorizontal: 13.5 },
  input: { flex: 1, minWidth: 0, minHeight: 49, paddingVertical: 0, fontFamily: 'Inter_400Regular', fontSize: 16, color: fp.ink },
  problem: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 22, color: fp.ink, marginTop: 8, marginBottom: 8 },
});
