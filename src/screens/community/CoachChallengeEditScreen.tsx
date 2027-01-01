/**
 * CoachChallengeEditScreen (COACH-CHALLENGE-START-M, part 1; "coach starts challenge - style B", #ALM-E205): one page to start
 * a challenge (drawn pages B2 and B3) and, with the route's `challengeId`, to change it (B7: no tiles, no space, "Save
 * changes"). The route stands only with communityChallenges on. The doors: the row behind the community's name, the plus of
 * the Challenges tab, and Change on a challenge (CHALLENGE-DOOR).
 *
 * Start. Five ready tiles and Your own fill in the goal and what counts; it opens on 12 sessions, in this month, in the space
 * Everyone, with the board off. The name writes itself ("12 sessions in October") until the coach types one. The sentence
 * that goes with 12 sessions stands only while it is 12 sessions. No board in a public space, so no row for it there. One tap
 * sends once; a failure keeps every entry, says why, and Try again carries the same key (lib/sendOnce). The server keeps no
 * key for a start, so Try again looks for the challenge first. Then the challenge's own page stands in the form's place.
 *
 * Change. The challenge is read anew first; the form then stands on what that read said, whatever a later one brings, and
 * sends only what is different from it. Once somebody has joined, the unit stays, or 7 sessions would turn into 7 steps; a
 * server that does not count who joined (`joined_count` missing) leaves it as it is too, and the page claims nothing. Once
 * it has begun, only the last day can move.
 */
import React, { useMemo, useRef, useState } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StackActions, useNavigation, useRoute } from '@react-navigation/native';
import {
  addDays, BoardRow, dayOf, DaysRow, daysOf, EYEBROW, FormBar, FormFoot, FormRow, GOAL_MOST, GoalRow, LENGTHS, lengthWords, NameLine, nameOf, OWN, READY,
  ReadyTiles, readyWords, sameDay, SIDE, SmallWords, WordsRow, type Days, type Length,
} from '../../components/community/coach/ChallengeFormParts';
import CoachGlyph, { type CoachGlyphName } from '../../components/community/coach/CoachGlyph';
import HapticPressable from '../../components/HapticPressable';
import { describeCommunityFailure } from '../../api/communityErrors';
import { challengeFailure, LAST_AFTER_FIRST, UNIT_STAYS, type ChallengeFields, type CoachChallenge } from '../../api/coachChallengesApi';
import type { CoachCohort } from '../../api/coachCommunityApi';
import { useChangeChallenge, useCoachChallenge, useStartChallenge } from '../../hooks/useCoachChallenges';
import { useCoachCohorts } from '../../hooks/useCoachCommunity';
import { useNextWindow } from '../../hooks/useNextWindow';
import { failedSendKeepsKey, useDraftSendKey } from '../../lib/sendOnce';
import { colors, forestPop as fp, radius, withAlpha } from '../../theme/tokens';
import { firstDayOf, lastDayOf } from '../../utils/challengeDays';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { Screen } from '../../ui/layout/Screen';
import { membersLabel } from './CoachCommunityInboxScreen';
import type { CoachCommunityNav, CoachCommunityRoute } from './coachCommunityNavTypes';
import { homeTree } from './coachHomeList';
import { RoundChoice } from './CoachInsideSheet';
import { isSection } from './coachSpaceTree';

/** The space every client is in, made with the community; it can be renamed, so its name says nothing. */
const isEveryone = (c: CoachCohort): boolean => c.is_default_space === true && c.kind === 'chat' && c.posting_policy === 'all';
/** The sign a space has on the coach's Home. */
const iconOf = (c?: CoachCohort): CoachGlyphName => (c?.kind === 'announcement' ? 'speaker' : c?.visibility === 'public' ? 'globe' : 'hash');
const isReady = (unit: string): boolean => READY.some((r) => r.unit === unit);

/** What the challenge said when it was read, in the form's own terms. */
function readAs(c: CoachChallenge) {
  const days: Days = { first: c.starts_at ? firstDayOf(c.starts_at) : dayOf(new Date(c.created_at)), last: c.ends_at ? lastDayOf(c.ends_at) : null };
  const goal = Math.min(GOAL_MOST, Math.max(1, Math.round(c.target_value ?? 1)));
  const unit = c.unit?.trim() ?? '';
  // February has 28 days: 4 weeks and the month both fit, and the name knows which one it was.
  const fits = LENGTHS.filter((l) => { const d = daysOf(l, days.first); return sameDay(d.first, days.first) && sameDay(d.last, days.last); });
  // Days picked by hand can be 14 all the same; the name without a length says so, and then it still follows the goal.
  const length = c.title === nameOf(goal, unit, null, days.first) ? null : fits.find((l) => nameOf(goal, unit, l, days.first) === c.title) ?? fits[fits.length - 1] ?? null;
  return { days, goal, unit, length, title: c.title, words: c.description ?? '', board: c.leaderboard_enabled };
}

export default function CoachChallengeEditScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const id = useRoute<CoachCommunityRoute<'CoachChallengeEdit'>>().params?.challengeId;
  const read = useCoachChallenge(id);
  // Open once, it stays open: a later read that fails must not take the coach's entries away.
  const [open, setOpen] = useState(id === undefined);
  if (!open && read.isSuccess && read.isFetchedAfterMount) setOpen(true);
  const failure = useMemo(() => (read.isError ? describeCommunityFailure(read.error, 'load_challenge') : null), [read.isError, read.error]);
  if (open && (id === undefined || read.data)) return <ChallengeForm challenge={read.data} />;
  return (
    <Screen header={<FormBar title="Change challenge" onClose={() => navigation.goBack()} />} contentStyle={s.content} testID="coach-challenge-edit">
      {failure && !read.isFetching ? (
        <View style={s.problem} accessibilityLiveRegion="polite">
          <Text style={s.problemTitle} accessibilityRole="header">{failure.title}</Text>
          <Text style={s.problemWords}>{failure.message}</Text>
          <PrimaryButton label="Try again" onPress={() => void read.refetch()} testID="challenge-retry" />
        </View>
      ) : (
        <View accessible accessibilityLabel="Loading" accessibilityState={{ busy: true }} style={s.still} testID="challenge-loading">
          {[44, 72, 96].map((height) => <View key={height} style={[s.stillPart, { height }]} />)}
        </View>
      )}
    </Screen>
  );
}

function ChallengeForm({ challenge }: { challenge?: CoachChallenge }): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const gap = useWindowDimensions().height > 900 ? 16 : 12;
  const [today] = useState(() => dayOf(new Date()));
  const [was] = useState(() => (challenge ? readAs(challenge) : null));
  const from = was?.days.first ?? today;

  const [goal, setGoal] = useState(was?.goal ?? READY[0].goal);
  const [blank, setBlank] = useState(false);
  /** One of the ready units, or null for the coach's own (`own`). */
  const [ready, setReady] = useState<string | null>(was ? (isReady(was.unit) ? was.unit : null) : READY[0].unit);
  const [own, setOwn] = useState(was && !isReady(was.unit) ? was.unit : '');
  const [asked, setAsked] = useState(0);
  const [length, setLength] = useState<Length | null>(was ? was.length : 'month');
  const [days, setDays] = useState<Days>(was ? was.days : daysOf('month', today));
  /** Null: the page writes the name, or the ready sentence, itself. */
  const [named, setNamed] = useState<string | null>(was && was.title !== nameOf(was.goal, was.unit, was.length, from) ? was.title : null);
  const [said, setSaid] = useState<string | null>(was && was.words !== readyWords(was.goal, was.unit) ? was.words : null);
  const [board, setBoard] = useState(was?.board ?? false);
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const units = useNextWindow<true>();
  const places = useNextWindow<true>();

  // Nobody joined, and the server counted: only then may the unit change.
  const fixed = challenge !== undefined && challenge.joined_count !== 0;
  const picked = ready ?? own.trim();
  const unit = fixed && was ? was.unit : picked;
  const title = named?.trim() || nameOf(goal, unit, length, from);
  const words = (said ?? readyWords(goal, unit)).trim();

  const cohorts = useCoachCohorts();
  const spaces = homeTree(cohorts.data ?? []).map((r) => r.cohort).filter((c) => !isSection(c) && typeof c.workspace_id === 'string');
  const space = challenge ? spaces.find((c) => c.id === challenge.cohort_id) : spaces.find((c) => (spaceId === null ? isEveryone(c) : c.id === spaceId)); // one that was picked and is gone: the button waits
  // No board in a public space, and none offered while it is not known which space a challenge is in.
  const noBoard = space?.visibility === 'public' || (!!challenge?.cohort_id && !space);

  const moved = !was || !sameDay(days.first, was.days.first) || !sameDay(days.last, was.days.last);
  const daysStand = !moved || (days.last !== null && days.last > days.first);
  // By the clock, as the server has it: on a phone away from home the first day can begin on another day.
  const [begun] = useState(() => challenge !== undefined && Date.parse(challenge.starts_at ?? challenge.created_at) <= Date.now());
  const canPick = (l: Length) => { const d = daysOf(l, from); return d.last >= today && (!begun || sameDay(d.first, from)); };

  const fields: ChallengeFields = {
    title, ...(words ? { description: words } : {}), starts_at: days.first.toISOString(), ends_at: addDays(days.last ?? days.first, 1).toISOString(),
    target_value: goal, unit, leaderboard_enabled: board && !noBoard,
  };
  const changes: Partial<ChallengeFields> = was ? {
    ...(title !== was.title.trim() ? { title } : {}),
    ...(words !== was.words.trim() ? { description: words } : {}),
    ...(!sameDay(days.first, was.days.first) ? { starts_at: fields.starts_at } : {}),
    ...(!sameDay(days.last, was.days.last) ? { ends_at: fields.ends_at } : {}),
    ...(goal !== was.goal ? { target_value: goal } : {}),
    ...(unit !== was.unit ? { unit } : {}),
    ...(board !== was.board && !noBoard ? { leaderboard_enabled: board } : {}),
  } : {};

  const start = useStartChallenge();
  const change = useChangeChallenge(challenge?.id ?? '');
  const draft = useDraftSendKey();
  const sending = useRef(false);
  /** What was sent last and not answered with a yes: the server may have it. */
  const tried = useRef<{ key?: string; changes: Partial<ChallengeFields> }>({ changes: {} });
  const busy = start.isPending || change.isPending;
  const waits = blank || !daysStand || (was ? unit === '' && was.unit !== '' : unit === '' || !space);
  const leave = (started?: string | null) => {
    if (started) navigation.dispatch(StackActions.replace('CoachChallenge', { challengeId: started }));
    else navigation.goBack();
  };
  const send = () => {
    if (sending.current || busy || waits) return;
    // What a lost answer may have saved goes along as it stands now, also when it is back where it was.
    const now: ChallengeFields = { ...fields, description: words };
    const edits = { ...Object.fromEntries((Object.keys(tried.current.changes) as (keyof ChallengeFields)[]).map((k) => [k, now[k]])), ...changes } as Partial<ChallengeFields>;
    if (was && Object.keys(edits).length === 0) return leave(); // nothing to save
    sending.current = true;
    Keyboard.dismiss();
    setFailed(null);
    const after = {
      onSuccess: (started?: string | null | void) => { draft.sent(); void HapticService.success(); leave(started || null); },
      onError: (err: unknown) => { draft.failed(err); sending.current = false; if (was) tried.current.changes = failedSendKeepsKey(err) ? edits : {}; void HapticService.error(); setFailed(challengeFailure(err, was ? 'change' : 'start')); },
    };
    if (was) return change.mutate(edits, after);
    if (!space) return;
    const body = { ...fields, cohort_id: space.id };
    const key = draft.keyFor(JSON.stringify(body));
    const again = key === tried.current.key;
    tried.current.key = key;
    start.mutate({ workspaceId: String(space.workspace_id), body, key, again }, after);
  };
  /** Every entry goes through here: what the last tap was refused for may be mended by it. */
  const entry = <A extends unknown[]>(set: (...a: A) => void) => (...a: A) => { setFailed(null); set(...a); };
  /** The same for a tap that changes what a field may stand open on: the field closes first, or it would keep its old words. */
  const tapped = <A extends unknown[]>(set: (...a: A) => void) => entry((...a: A) => { Keyboard.dismiss(); set(...a); });
  const askOwn = entry(() => { setReady(null); setAsked((n) => n + 1); });
  const openSheet = (sheet: typeof units) => { Keyboard.dismiss(); sheet.open(true); };

  const lost = cohorts.isError && !cohorts.data;
  const shownFailure = failed === UNIT_STAYS && challenge?.joined_count ? null : failed; // it stands under the unit then
  return (
    <Screen header={<FormBar title={was ? 'Change challenge' : 'Start a challenge'} onClose={() => navigation.goBack()} />} contentStyle={s.content} testID="coach-challenge-edit"
      footer={<FormFoot label={was ? 'Save changes' : 'Start challenge'} waits={waits} busy={busy} failed={shownFailure} onPress={send} />}>
      {was ? null : (
        <View style={{ marginBottom: gap - 4 }}>
          <ReadyTiles goal={goal} unit={ready} onOwn={askOwn} onReady={tapped((n: number, u: string) => { setGoal(n); setBlank(false); setReady(u); })} />
        </View>
      )}
      <NameLine name={title} onName={entry((v: string) => setNamed(v.trim() ? v : null))} />
      <View style={{ height: gap }} />
      <GoalRow goal={goal} onGoal={entry(setGoal)} onBlank={setBlank} unit={fixed ? unit : ready} own={own} onOwn={entry(setOwn)} fixed={fixed} asked={asked} onUnits={() => openSheet(units)} />
      {challenge?.joined_count ? <SmallWords>{UNIT_STAYS}</SmallWords> : null}
      <View style={{ height: gap - 8 }} />
      <DaysRow days={days} on={length} names={{ two: lengthWords('two', from), four: lengthWords('four', from), month: lengthWords('month', from) }} can={canPick} today={today} firstMoves={!begun}
        onDays={entry((d: Days) => { setDays(d); setLength(null); })} onLength={tapped((l: Length) => { setDays(daysOf(l, from)); setLength(l); })} />
      {daysStand ? null : <SmallWords>{LAST_AFTER_FIRST}</SmallWords>}
      <View style={{ height: gap - 4 }} />
      {was ? null : (
        <FormRow icon={iconOf(space)} quiet={!space} testID="challenge-space"
          words={space?.name ?? (lost ? 'Your community did not load. Check your connection, then try again.' : 'Where')} end={space ? membersLabel(space.member_count) : ''}
          label={space ? `Where, ${space.name}, ${membersLabel(space.member_count)}` : undefined} onPress={() => { if (lost) void cohorts.refetch(); else openSheet(places); }} />
      )}
      <WordsRow words={words} onWords={entry(setSaid)} />
      {noBoard ? null : <BoardRow on={board} onChange={entry(setBoard)} />}
      {was ? <SmallWords>Changes show for everyone at once.</SmallWords> : null}
      <ChoiceSheet sheet={units} title="What counts" value={ready ?? 'own'} choices={[...READY.map((r) => ({ key: r.unit, name: r.unit })), { key: 'own', name: OWN }]}
        onPick={(key) => {
          entry(setReady)(key === 'own' ? null : key);
          units.close(key === 'own' ? () => setAsked((n) => n + 1) : undefined); // the caret once the sheet has gone
        }} />
      <ChoiceSheet sheet={places} title="Where" value={space?.id ?? null} onPick={(key) => { entry(setSpaceId)(key); places.close(); }}
        choices={spaces.map((c) => ({ key: c.id, name: c.name, icon: iconOf(c) }))} />
    </Screen>
  );
}

type Choice = { key: string; name: string; icon?: CoachGlyphName };
/** One of several, in a sheet; `onPick` closes it, with what comes after it if anything does. */
function ChoiceSheet({ sheet, title, choices, value, onPick }: {
  sheet: ReturnType<typeof useNextWindow<true>>; title: string; choices: readonly Choice[]; value: string | null; onPick: (key: string) => void;
}): React.ReactElement {
  const insets = useSafeAreaInsets();
  const close = () => sheet.close();
  return (
    <Modal key={sheet.opening} visible={sheet.visible} onDismiss={sheet.onGone} transparent animationType="slide" statusBarTranslucent onRequestClose={close}>
      <View style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close" testID="challenge-sheet-scrim" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal onAccessibilityEscape={close} testID="challenge-sheet">
          <View style={s.grab} />
          <Text style={EYEBROW} accessibilityRole="header">{title}</Text>
          <ScrollView style={s.choices} accessibilityRole="radiogroup">
            {choices.map((c) => (
              <HapticPressable key={c.key} intent="light" accessibilityRole="radio" accessibilityState={{ checked: c.key === value }} accessibilityLabel={c.name}
                onPress={() => { void HapticService.selection(); onPick(c.key); }} style={s.choice} testID={`challenge-pick-${c.key}`}>
                {c.icon ? <CoachGlyph name={c.icon} color={fp.forest} /> : null}
                <Text style={s.choiceName} numberOfLines={2}>{c.name}</Text>
                <RoundChoice on={c.key === value} />
              </HapticPressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: SIDE, paddingTop: SIDE },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.45) },
  sheet: { maxHeight: '80%', backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 8 },
  grab: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 14, backgroundColor: fp.sageLine },
  choices: { flexGrow: 0, marginTop: 2 },
  choice: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  choiceName: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink },
  problem: { gap: 12 },
  problemTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.ink },
  problemWords: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: colors.charcoal },
  still: { gap: 16 },
  stillPart: { borderRadius: radius.input, backgroundColor: fp.sage },
});
