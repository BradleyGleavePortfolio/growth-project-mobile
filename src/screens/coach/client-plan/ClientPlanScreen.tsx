/**
 * PLAN-DAY-PAGE-M: the coach looks at one client's own days, week by week. PLAN-DAY-SEND-M: a day that can be changed is
 * changed here and sent with one tap; until then only this page knows. PLAN-DAY-DOORS-M: opened from the client's file.
 * PLAN-DAY-LATER-M: the same tap sends the change to later days too, once the coach has picked them.
 * PLAN-DAY-UNDO-M: one tap on the arrow at the top takes a sent change back, for as long as this page is open.
 * PLAN-DAY-MOVE-M: a workout goes to another day; while the coach chooses it, MoveDay stands in the place of the day.
 * What was read is kept by client and by week, never on the phone's store; an unsent change is kept nowhere else.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, RefreshControl, type ScrollView } from 'react-native';
import { useFocusEffect, useNavigation, usePreventRemove, useRoute, type RouteProp } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { savePlanDay, undoPlanDays } from '../../../api/clientPlanApi';
import LoadFailedNotice from '../../../components/coach/LoadFailedNotice';
import { ForestStatusBar } from '../../../components/StatusBarBand';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useExerciseNames } from '../../../hooks/useExerciseNames';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { FROM_FILE } from '../../../navigation/backToHome';
import { openInboxChat } from '../../../navigation/coachInbox';
import { useTheme } from '../../../theme/ThemeProvider';
import { errorStatus } from '../../../types/common';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { Screen } from '../../../ui/layout/Screen';
import { StyleCLoadingLines, usePullToRefresh } from '../../../ui/layout/StyleCPage';
import { generateIdempotencyKey } from '../../../utils/idempotency';
import { firstNameOrNull, nameOrNull } from '../../../utils/userName';
import { prettifyExerciseName } from '../../../utils/workout/buildActiveWorkout';
import ExerciseFindSheet from './ExerciseFindSheet';
import { PlanDayBody, type DayCard } from './PlanDayBody';
import { addRow, blocksIn, canStepBack, openDraft, saveBody, stepBack, takenOut, wasOf, type PlanDraft } from './planDraft';
import PlanExercisePage from './PlanExercisePage';
import { laterChoices, tooManyAhead, type LaterChoice } from './planLater';
import { canMove, type MoveEnd } from './planMove';
import { MoveDay } from './MoveDay';
import PlanNotePage from './PlanNotePage';
import { isRefused, NOT_ON_THE_PHONE, NOW, readNow, ROOT, weekOnScreen, whereIs } from './planRead';
import { DID_NOT_SAVE, firstSavedWords, keyFor, refusalLine, refusedAs, sameChange, sentWords, stateLine, takenBackWords, unanswered, withDay, type OpenKeys } from './planSend';
import { PlanTop } from './PlanTop';
import type { PlanWeek, SaveAnswer, SaveBody, SentChange } from './planTypes';
import { isDay, lastWeekOf, letterAt, mondayOf, placeAfterArrow, placeFor, plusDays, workoutName, workoutsOn, type Place } from './planWeek';
import { sendLabel } from './planWords';

export type ClientPlanParamList = { ClientPlan: { clientId: string; clientName: string; day?: string; workoutId?: string; /** Opens at its next open day; `day` is its last one. */ programId?: string } };
type Params = ClientPlanParamList['ClientPlan'];

/** What stands over the day while one change is made: the page of an exercise (by its key), the note, the search, or its new day. */
type Over = { exercise: string } | 'note' | 'add' | 'move';

export default function ClientPlanScreen() {
  const { params } = useRoute<RouteProp<ClientPlanParamList, 'ClientPlan'>>();
  // Another client, day, workout or program is another page: nothing of the one before is drawn, not for a moment.
  return <ClientPlan key={[params.clientId, params.day, params.workoutId, params.programId].join('|')} {...params} />;
}

function ClientPlan({ clientId, clientName, day, workoutId, programId }: Params) {
  const navigation = useNavigation();
  const sc = useTheme().semanticColors;
  const cache = useQueryClient();
  const area = useRef<ScrollView>(null);
  /** The open week and, once a read has settled or the coach has tapped, its open day. */
  const [at, setAt] = useState<{ week: string } & Partial<Place>>({ week: isDay(day) && !programId ? mondayOf(day) : NOW });
  const [arrived, setArrived] = useState(false); // by an arrow: what the page was opened for no longer counts
  /** The coach's own change, on the day as it was read when the coach began: no later read moves or replaces it. */
  const [edit, setEdit] = useState<PlanDraft | null>(null);
  const [over, setOver] = useState<Over | null>(null);
  const [said, setSaid] = useState<DayCard>(null);
  /** The later days that were picked. None: just this day. */
  const [pick, setPick] = useState<LaterChoice | null>(null);
  /** A request with picked days that has no answer yet keeps its choices, whatever is read meanwhile. */
  const [held, setHeld] = useState<{ request: string; choices: LaterChoice[] } | null>(null);
  /** What was sent from here and can go back, by workout. A change of the open day does not clear it; it goes with the page. */
  const [sentHere, setSentHere] = useState<Record<string, SentChange>>({});
  const [sending, setSending] = useState(false);
  const busy = useRef(false); // a second tap can come before the first one is drawn
  const visit = useRef(0); // counts up when the page goes or the coach changes: an answer from before says nothing here
  const openKeys = useRef<OpenKeys>({});
  /** The client's current week, when it was read a moment ago. */
  const seen = () => cache.getQueryCache().findAll({ queryKey: [ROOT, clientId] }).map((q) => q.state as { data?: PlanWeek; dataUpdatedAt: number; error: unknown })
    .find(({ data, error }) => data && !data.old && !isRefused(error) && mondayOf(data.today) === data.week_start);

  const read = useQuery({
    ...weekOnScreen(clientId, at.week),
    ...(at.week === NOW && { gcTime: 0, initialData: () => seen()?.data, initialDataUpdatedAt: () => seen()?.dataUpdatedAt }),
  });
  const { refetch, isFetching } = read;
  // Then nothing that was read of the client stays in sight, in no week.
  const refused = read.isError && isRefused(read.error);
  const drop = useCallback(() => { setEdit(null); setOver(null); setSaid(null); setHeld(null); }, []);
  useEffect(() => { if (refused) { cache.removeQueries({ queryKey: [ROOT, clientId], type: 'inactive' }); drop(); } }, [refused, cache, clientId, drop]);
  const got = refused ? undefined : read.data;
  const failed = !got && read.isError;

  const place = useMemo<Place | null>(() => {
    if (at.day) return { week: at.week, day: at.day, id: at.id ?? null };
    if (!got) return null;
    return arrived ? placeAfterArrow(got) : placeFor(got, { day, workoutId, programId });
  }, [at, arrived, got, day, workoutId, programId]);
  /** The answer for the week of the open place. A workout may lie in a later week than the one read: nothing is drawn of this one then. */
  const data = got && got.week_start === place?.week ? got : undefined;
  /** The client may have moved a workout into this week since it was read last: a copy that does not know it yet goes. */
  const forget = useCallback((weekStart: string, before = Infinity) =>
    cache.removeQueries({ queryKey: [ROOT, clientId, weekStart], predicate: (q) => q.state.dataUpdatedAt < before }), [cache, clientId]);
  const turns = useRef(0);
  // The first answer decides the open day; from then on it stays, through every later read and through a night. Only a read
  // of the week the place lies in can still change it, so only that one is waited for. One that lies in another week is
  // looked for there: the answer of that week says where it stands now. After four weeks the last word counts.
  useEffect(() => {
    if (at.day || !place || !got || (isFetching && data)) return;
    if (at.week === NOW && !isFetching) {
      cache.setQueryDefaults([ROOT], NOT_ON_THE_PHONE);
      cache.setQueryData([ROOT, clientId, got.week_start], got); // counts as read just now, so it is not read twice
    }
    const elsewhere = !data && turns.current < 4;
    if (elsewhere) { turns.current += 1; forget(place.week, read.dataUpdatedAt); }
    setAt(elsewhere ? { week: place.week } : place);
  }, [at, place, got, data, isFetching, cache, clientId, forget, read.dataUpdatedAt]);

  const week = at.week === NOW ? data?.week_start ?? null : at.week;
  /** Every answer names the last planned day, so the arrow keeps its end while the next week loads. */
  const last = useRef<string | null>(null);
  if (got) last.current = lastWeekOf(got);
  const toTop = () => area.current?.scrollTo({ y: 0, animated: false });
  const turn = (days: 7 | -7) => {
    setArrived(true);
    // From the week of this very moment: quick taps count one by one, and stop at the end.
    setAt((now) => {
      const to = plusDays(now.week === NOW ? week ?? now.week : now.week, days);
      return days > 0 && last.current && to > last.current ? now : { week: to };
    });
    drop();
    toTop();
  };
  const go = (to: { week: string } & Partial<Place>) => { setAt(to); drop(); toTop(); };
  const again = useCallback(() => refetch({ cancelRefetch: false }), [refetch]);
  useRefreshOnOpen(() => { void again(); });
  const { pulling, onRefresh } = usePullToRefresh(again);

  const first = firstNameOrNull(clientName);
  const on = data && place ? workoutsOn(data, place.day) : [];
  const open = on.find((w) => w.id === place?.id) ?? (on.length === 1 ? on[0] : null);
  const fresh = useMemo(() => (open ? openDraft(open) : null), [open]);
  /** With nothing to send (set back by hand) the change holds the day only until something newer is read of it. */
  const same = !!edit && !!fresh && edit.day.version === fresh.day.version && edit.day.state === fresh.day.state;
  const draft = edit && (over || saveBody(edit) || (same && canStepBack(edit))) ? edit : fresh;
  const body = useMemo(() => draft && saveBody(draft), [draft]); // null: the client has the day just so
  const canChange = !!draft?.day.can_change && !!data?.can.includes('save');
  const canLater = canChange && !!data?.can.includes('later');
  const request = body && draft ? JSON.stringify([draft.day.id, body]) : null;
  const choices = useMemo(() => {
    if (!canLater || !data || !draft || !request) return [];
    if (held?.request === request) return held.choices;
    return data.old ? [] : laterChoices(data, draft);
  }, [canLater, data, draft, request, held]);
  const picked = (pick && choices.find((c) => c.kind === pick.kind && c.ids.join() === pick.ids.join())) || null;
  if (pick && !picked) setPick(null); // other days than the ones picked: just this day again, for good
  const toUndo = open && data?.can.includes('undo') ? sentHere[open.id] : undefined;
  const ids = useMemo(() => (draft ? [...takenOut(draft), ...draft.day.exercises.map((r) => r.exercise_external_id), ...draft.rows.flatMap((r) => [r.exercise_external_id, wasOf(draft, r)?.exercise_external_id ?? r.exercise_external_id])] : []), [draft]);
  const { names, loading } = useExerciseNames(ids);
  const still = useReducedMotion();
  const coach = useCurrentUser();

  // Signed out, or in as somebody else: nothing of the change is left.
  const coachId = useRef(coach?.id);
  useEffect(() => {
    if (coachId.current && coachId.current !== coach?.id) { visit.current += 1; drop(); setSentHere({}); }
    coachId.current = coach?.id;
  }, [coach?.id, drop]);
  useEffect(() => () => { visit.current += 1; }, []);
  // A page that comes to the front (a tapped notification) would open under what stands over this one.
  // Only a workout that is on its way to another day waits for its answer.
  useFocusEffect(useCallback(() => () => { if (!busy.current) setOver(null); }, []));

  const opened = useRef<PlanDraft | null>(null); // the day as it was when the page of an exercise opened
  const begin = (what: Over) => {
    if (busy.current || !draft || !place) return;
    setAt({ ...place, id: draft.day.id });
    setEdit(draft);
    setOver(what);
    opened.current = typeof what === 'object' ? draft : null;
  };
  const change = (next: PlanDraft) => { setEdit(next); setSaid(null); };
  const added = useRef(false);
  const add = (exerciseId: string) => {
    if (draft) change(addRow(draft, exerciseId));
    added.current = true;
    setOver(null);
  };
  useEffect(() => { if (added.current) { added.current = false; area.current?.scrollToEnd({ animated: !still }); } }, [edit, still]);

  // Send stands in the foot, so the choice of days is brought in sight before it.
  useEffect(() => {
    if (over || !opened.current) return;
    if (edit && edit !== opened.current && choices.length) area.current?.scrollTo({ y: 0, animated: false });
    opened.current = null;
  }, [over, edit, choices]);

  /** A request that ended without an answer may have saved. What the client has now is read behind the page. */
  const lost = useRef(false);
  const readBehind = () => { lost.current = false; void cache.invalidateQueries({ queryKey: [ROOT, clientId, at.week] }); };
  /** The one question, for every way that leaves an unsent change. While a request runs nothing leaves the day. */
  const asked = useRef(0);
  const leave = (then: () => void) => {
    if (busy.current || Date.now() - asked.current < 1_000) return; // two taps in one moment: one question
    if (!body) { then(); return; }
    asked.current = Date.now();
    Alert.alert('Discard changes?', undefined, [
      { text: 'Keep editing', style: 'cancel', onPress: () => { asked.current = 0; } },
      { text: 'Discard changes', style: 'destructive', onPress: () => { asked.current = 0; if (lost.current) readBehind(); then(); } },
    ]);
  };
  usePreventRemove(!!body || sending, ({ data: held }) => leave(() => navigation.dispatch(held.action)));

  /** Later days were changed too, or may have been: the other weeks are read when they open. */
  const dropOthers = (all = canLater) => { if (all) cache.removeQueries({ queryKey: [ROOT, clientId], type: 'inactive' }); };
  const say = (card: DayCard, words: string) => { setSaid(card); AccessibilityInfo.announceForAccessibility(words); };
  /** The page goes with its workout: the client may have moved it, also into another week. */
  const follow = (now: { id: string; day: string }) => {
    const to = mondayOf(now.day);
    if (to !== place?.week) forget(to);
    setAt({ week: to, day: now.day, id: now.id });
  };
  /** Only the latest change of a day can go back, so this one also takes the place of what was sent before on a day it reached. */
  const remember = (dayId: string, { change_id, changed }: SaveAnswer) => {
    const change = { change_id, ids: changed, key: generateIdempotencyKey() };
    setSentHere((kept) => ({ ...Object.fromEntries(Object.entries(kept).map(([id, old]) => [id, changed.includes(id) ? change : old])), [dayId]: change }));
  };
  /** Refused as changed, it may have met the coach's own first tap for later days, whose answer was lost: that one is asked for. */
  const save = async (dayId: string, all: SaveBody, now: number) => {
    const key = keyFor(openKeys.current, dayId, all);
    try {
      return { did: all, answer: await savePlanDay(clientId, dayId, all, key) };
    } catch (error) {
      const asks = refusedAs(error) === 'day_changed' && visit.current === now ? unanswered(openKeys.current, dayId, key) : [];
      for (const { body: did, key: its } of asks) {
        try {
          return { did, answer: await savePlanDay(clientId, dayId, did, its) };
        } catch (unknown) {
          if (errorStatus(unknown) !== 409) throw unknown;
        }
      }
      throw error;
    }
  };
  /** One tap, one request. It is never sent again by itself. */
  const send = async () => {
    if (busy.current || !draft || !body || !request || !place) return;
    const all = picked ? { ...body, also: picked.ids } : body;
    busy.current = true;
    const now = visit.current;
    setSending(true);
    setSaid(null);
    setOver(null);
    setHeld(picked && { request, choices });
    try {
      const { did, answer } = await save(draft.day.id, all, now);
      openKeys.current = {};
      const queryKey = [ROOT, clientId, place.week];
      await cache.cancelQueries({ queryKey }); // a read from before the save would bring the old day back
      cache.setQueryData<PlanWeek>(queryKey, (kept) => kept && withDay(kept, answer.day));
      if (answer.changed.length && canLater) {
        dropOthers();
        cache.setQueriesData<PlanWeek>({ queryKey: [ROOT, clientId] }, (kept) => kept && { ...kept, old: true });
        void cache.invalidateQueries({ queryKey: [ROOT, clientId] }); // the open week is read again behind the page
      }
      if (visit.current !== now) return;
      follow(answer.day);
      setEdit(null);
      setHeld(null);
      lost.current = false;
      if (answer.changed.length) remember(draft.day.id, answer);
      if (answer.changed.length && answer.day.can_change) { // done or left out meanwhile: the day says that itself
        const sent = { later: answer.changed.filter((id) => id !== draft.day.id).length, stayed: answer.stayed.length };
        if (!sameChange(did, all)) { const line = firstSavedWords(sent); say({ line }, line); return; }
        const [title, ...lines] = sentWords(first, sent);
        say({ sent }, `${title}. ${lines.join(' ')}`);
        void HapticService.success();
      }
    } catch (error) {
      if (visit.current !== now) return;
      const line = refusalLine(error, first, workoutName(draft.day));
      if (line) { openKeys.current = {}; setHeld(null); dropOthers(); }
      const read = line || isRefused(error) ? await readNow(cache, clientId, place.week) : 'failed';
      const state = cache.getQueryState<PlanWeek>([ROOT, clientId, place.week]);
      if (visit.current !== now || isRefused(state?.error)) return; // the page says itself that the client is gone
      if (line && read === 'read') {
        const stands = whereIs(cache, clientId, place.week, draft.day.id);
        if (stands) follow(stands);
        setEdit(null);
        lost.current = false;
        say({ line }, line);
        return;
      }
      if (!line) readBehind();
      lost.current = true;
      say({ line: DID_NOT_SAVE }, DID_NOT_SAVE);
    } finally {
      busy.current = false;
      setSending(false);
      toTop();
    }
  };
  /** The sent change goes back from every day it still stands on: one tap, one request. */
  const takeBack = async (sent: SentChange) => {
    if (busy.current || !open || !place) return;
    const now = visit.current;
    const queryKey = [ROOT, clientId, place.week];
    busy.current = true;
    setSending(true);
    setSaid(null);
    try {
      const { back, stayed } = await undoPlanDays(clientId, sent);
      dropOthers(true);
      if (visit.current !== now) return;
      const read = await readNow(cache, clientId, place.week);
      if (visit.current !== now || read === 'refused') return;
      if (read === 'failed' && !back.length) throw new Error('plan-days: the day is not known');
      setSentHere((kept) => Object.fromEntries(Object.entries(kept).filter(([, other]) => other.change_id !== sent.change_id)));
      const stands = whereIs(cache, clientId, place.week, open.id);
      if (stands) follow(stands);
      if (read === 'failed') void cache.resetQueries({ queryKey }); // the changed day must not stand under the words
      const line = back.length ? takenBackWords(stayed.length) : stateLine(!stands ? 'gone' : 'state' in stands ? stands.state : 'open', first, workoutName(open));
      say({ line }, line);
      if (back.length) void HapticService.success();
    } catch (error) {
      const read = visit.current === now && isRefused(error) ? await readNow(cache, clientId, place.week) : 'failed';
      if (visit.current !== now || read === 'refused') return;
      if (read === 'failed') readBehind(); // without an answer it may have gone back
      say({ line: DID_NOT_SAVE }, DID_NOT_SAVE);
    } finally {
      busy.current = false;
      setSending(false);
      toTop();
    }
  };
  /** The workout as the client has it moves: an unsent change is asked about first. */
  const beginMove = () => leave(() => {
    drop();
    setEdit(fresh);
    setOver('move');
  });
  /** The choosing is over, and the page goes with the workout. A move takes its arrow away: it would look like the way back. */
  const endMove = ({ stands, line, moved }: MoveEnd) => {
    drop();
    if (stands && moved) {
      setAt({ week: mondayOf(stands.day), day: stands.day, id: stands.id });
      setSentHere((kept) => Object.fromEntries(Object.entries(kept).filter(([id]) => id !== stands.id)));
    } else if (stands) follow(stands);
    if (line) say({ line }, line);
  };
  const name = nameOrNull(clientName) ?? 'Your client';
  if (over === 'move' && draft && data) {
    return <MoveDay clientId={clientId} name={name} first={first} names={names} open={data} workout={draft.day} busy={busy} visit={visit} onEnd={endMove} />;
  }
  const sheet = over === 'add' && !!draft;
  /** "Changed for Jordan" stands only while the day can still be changed: done or left out, the day says that itself. */
  const told = said && typeof said === 'object' && 'sent' in said && !canChange ? null : said;
  return (
    <Screen
      edges={[]} testID="plan-day" scrollRef={area}
      keyboardAware={false} // no box is typed in here, and a page that follows the keyboard is built anew when its button comes
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={sc.accentText} colors={[sc.accentText]} />}
      header={(
        <PlanTop
          name={name} first={first} week={week} data={data} place={place} failed={failed} last={last.current}
          onBack={() => navigation.goBack()} onWeek={(days) => leave(() => turn(days))} sending={sending}
          onDay={(d) => { if (place && d === place.day && on.length < 2) { setAt(place); toTop(); } else leave(() => go({ week: mondayOf(d), day: d })); }}
          onUndo={draft && canStepBack(draft) ? () => { change(stepBack(draft)); if (lost.current) readBehind(); } : toUndo ? () => { void takeBack(toUndo); } : null}
        />
      )}
      footer={canChange && body ? <PrimaryButton wrap label={sendLabel(first)} loading={sending} onPress={() => { void send(); }} testID="plan-send" /> : undefined}
    >
      <ForestStatusBar />
      {data && place ? (
        <PlanDayBody
          week={data} day={place.day} draft={draft} first={first} names={names} onOpen={(id) => leave(() => go({ ...place, id }))}
          later={{ choices, set: picked, tooMany: canLater && !!draft && tooManyAhead(data, draft), onPick: (choice) => { setPick(choice); setSaid(null); } }}
          card={told ?? (canChange && body ? 'unsent' : null)} onMessage={() => openInboxChat(navigation, clientId, clientName, undefined, FROM_FILE)}
          onMove={draft && canMove(data, draft.day) ? beginMove : null} off={sending}
          taps={canChange ? { off: sending, onExercise: (key) => begin({ exercise: key }), onNote: () => begin('note'), onAdd: () => begin('add') } : null}
        />
      ) : null}
      {failed ? <LoadFailedNotice message="The plan did not load." onRetry={() => { void again(); }} testID="plan-failed" /> : null}
      {!data && !failed ? <StyleCLoadingLines label="Loading" /> : null}
      {draft && over && typeof over === 'object' ? (
        <PlanExercisePage
          draft={draft} rowKey={over.exercise} title={workoutName(draft.day)} clientFirst={first} coachFirst={firstNameOrNull(coach?.name)}
          letter={letterAt(blocksIn(draft.rows).findIndex((block) => block.some((r) => r.key === over.exercise)))}
          nameOf={(id) => names[id] ?? (loading ? undefined : prettifyExerciseName(id))} onChange={change} onClose={() => setOver(null)}
        />
      ) : null}
      {draft && over === 'note' ? <PlanNotePage draft={draft} first={first} still={still} onChange={change} onClose={() => setOver(null)} /> : null}
      <ExerciseFindSheet visible={sheet} title="Add exercise" purpose="add" onPick={add} onClose={() => setOver(null)} />
    </Screen>
  );
}
