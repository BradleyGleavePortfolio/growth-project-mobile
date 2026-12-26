/**
 * PLAN-DAY-PAGE-M: the coach looks at one client's own days, week by week. PLAN-DAY-SEND-M: a day that can be changed is
 * changed here and sent with one tap; until then only this page knows. PLAN-DAY-DOORS-M: opened from the client's file.
 * PLAN-DAY-LATER-M: the same tap sends the change to later days too, once the coach has picked them.
 * PLAN-DAY-UNDO-M: one tap on the arrow at the top takes a sent change back, for as long as this page is open.
 * PLAN-DAY-MOVE-M: a workout goes to another day, tapped in the same strip while the workout stays in sight under it.
 * What was read is kept by client and by week, never on the phone's store; an unsent change is kept nowhere else.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, RefreshControl, type ScrollView } from 'react-native';
import { useFocusEffect, useNavigation, usePreventRemove, useRoute, type RouteProp } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getPlanWeek, movePlanDay, savePlanDay, undoPlanDays } from '../../../api/clientPlanApi';
import LoadFailedNotice from '../../../components/coach/LoadFailedNotice';
import { ForestStatusBar } from '../../../components/StatusBarBand';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useExerciseNames } from '../../../hooks/useExerciseNames';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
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
import { askedFor, canGoTo, canMove, firstWeek, moveButton, noNotice, takenLine, TAP_THE_DAY, weekAfter } from './planMove';
import PlanNotePage from './PlanNotePage';
import { AGAIN, DID_NOT_SAVE, keyFor, reachedWords, refusalLine, refusedAs, sameChange, sentWords, stateLine, takenBackWords, unanswered, withDay, type OpenKeys } from './planSend';
import { PlanTop } from './PlanTop';
import type { PlanWeek, SaveAnswer, SaveBody, SentChange } from './planTypes';
import { isDay, lastWeekOf, letterAt, mondayOf, placeAfterArrow, placeFor, plusDays, workoutName, workoutsOn, type Place } from './planWeek';
import { sendLabel } from './planWords';

export type ClientPlanParamList = { ClientPlan: { clientId: string; clientName: string; day?: string; workoutId?: string; /** Opens at its next open day; `day` is its last one. */ programId?: string } };
type Params = ClientPlanParamList['ClientPlan'];

const ROOT = 'coach-client-plan';
/** Stands for the client's current week until the server has said which one that is. */
const NOW = 'now';
const NOT_ON_THE_PHONE = { meta: { persist: false } };
/** A new day is being chosen for the open workout: the week the strip shows, and the tapped day of it. */
type Choosing = { week: string; to: string | null };
/** What stands over the page while one change is made: the page of an exercise (by its key), the note, the search, or the choosing. */
type Over = { exercise: string } | 'note' | 'add' | Choosing;
const isChoosing = (over: Over | null): over is Choosing => !!over && typeof over === 'object' && 'week' in over;
/** The client is not the coach's any more, or was never. */
const isRefused = (error: unknown) => [403, 404].includes(errorStatus(error) ?? 0);
const READ = {
  staleTime: 5_000, // a week that was seen shows at once and is read again behind it
  retry: (count: number, error: unknown) => count < 2 && !((errorStatus(error) ?? 500) < 500),
  ...NOT_ON_THE_PHONE,
};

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
    queryKey: [ROOT, clientId, at.week],
    queryFn: ({ signal }) => getPlanWeek(clientId, at.week === NOW ? undefined : at.week, signal),
    ...(at.week === NOW && { gcTime: 0, initialData: () => seen()?.data, initialDataUpdatedAt: () => seen()?.dataUpdatedAt }),
    ...READ,
  });
  const { refetch, isFetching } = read;
  /** While a day is chosen the strip turns alone, and the page stays on the workout. */
  const choosing = isChoosing(over) ? over : null;
  const strip = useQuery({
    queryKey: [choosing ? ROOT : 'no-week', clientId, choosing?.week], enabled: !!choosing,
    queryFn: ({ signal }) => getPlanWeek(clientId, choosing?.week, signal), ...READ,
  });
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
  useEffect(() => { if (isRefused(strip.error)) void again(); }, [strip.error, again]); // not the coach's client any more: the page says so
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
  const today = (strip.data ?? data)?.today ?? '';
  /** The tapped day, while the workout can still go there: the client's day may have ended meanwhile. */
  const goal = choosing?.to && draft && canGoTo(draft.day, today, choosing.to) ? choosing.to : null;
  const taken = goal && draft && strip.data ? takenLine(strip.data, draft.day, goal, first) : null;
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
  useFocusEffect(useCallback(() => () => setOver(null), []));

  const opened = useRef<PlanDraft | null>(null); // the day as it was when the page of an exercise opened
  const begin = (what: Over, on = draft) => {
    if (busy.current || !on || !place) return;
    setAt({ ...place, id: on.day.id });
    setEdit(on);
    setOver(what);
    opened.current = typeof what === 'object' && 'exercise' in what ? on : null;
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
  /** Back out of the choosing: nothing has moved. Unless a tap had no answer; then the page goes where the workout stands. */
  const stay = () => {
    if (busy.current || !draft || !place) return;
    const stands = whereIs(place.week, draft.day.id);
    setOver(null);
    setSaid(null);
    if (stands) follow(stands);
  };
  usePreventRemove(!!body || !!choosing, ({ data: held }) => { if (choosing) stay(); else leave(() => navigation.dispatch(held.action)); });

  /** The week from the server, now: not from a read that began before the answer. */
  const readNow = async (weekStart: string): Promise<'read' | 'refused' | 'failed'> => {
    const queryKey = [ROOT, clientId, weekStart];
    await cache.cancelQueries({ queryKey });
    try {
      await cache.fetchQuery({ queryKey, queryFn: ({ signal }) => getPlanWeek(clientId, weekStart, signal), staleTime: 0, retry: false, ...NOT_ON_THE_PHONE });
      return 'read';
    } catch (error) {
      return isRefused(error) ? 'refused' : 'failed';
    }
  };
  /** Where the week that was read last says that a workout stands now, in that week or later. */
  const whereIs = (weekStart: string, id: string) => {
    const { days = [], ahead = [] }: Partial<PlanWeek> = cache.getQueryData<PlanWeek>([ROOT, clientId, weekStart]) ?? {};
    return [...days, ...ahead].find((d) => d.id === id);
  };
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
        if (!sameChange(did, all)) { const line = `${reachedWords(sent)} ${AGAIN}`; say({ line }, line); return; }
        const [title, ...lines] = sentWords(first, sent);
        say({ sent }, `${title}. ${lines.join(' ')}`);
        void HapticService.success();
      }
    } catch (error) {
      if (visit.current !== now) return;
      const line = refusalLine(error, first, workoutName(draft.day));
      if (line) { openKeys.current = {}; setHeld(null); dropOthers(); }
      const read = line || isRefused(error) ? await readNow(place.week) : 'failed';
      const state = cache.getQueryState<PlanWeek>([ROOT, clientId, place.week]);
      if (visit.current !== now || isRefused(state?.error)) return; // the page says itself that the client is gone
      if (line && read === 'read') {
        const stands = whereIs(place.week, draft.day.id);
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
      const read = await readNow(place.week);
      if (visit.current !== now || read === 'refused') return;
      if (read === 'failed' && !back.length) throw new Error('plan-days: the day is not known');
      setSentHere((kept) => Object.fromEntries(Object.entries(kept).filter(([, other]) => other.change_id !== sent.change_id)));
      const stands = whereIs(place.week, open.id);
      if (stands) follow(stands);
      if (read === 'failed') void cache.resetQueries({ queryKey }); // the changed day must not stand under the words
      const line = back.length ? takenBackWords(stayed.length) : stateLine(!stands ? 'gone' : 'state' in stands ? stands.state : 'open', first, workoutName(open));
      say({ line }, line);
      if (back.length) void HapticService.success();
    } catch (error) {
      const read = visit.current === now && isRefused(error) ? await readNow(place.week) : 'failed';
      if (visit.current !== now || read === 'refused') return;
      if (read === 'failed') readBehind(); // without an answer it may have gone back
      say({ line: DID_NOT_SAVE }, DID_NOT_SAVE);
    } finally {
      busy.current = false;
      setSending(false);
      toTop();
    }
  };
  const beginMove = () => leave(() => {
    drop();
    if (!fresh || !data) return;
    begin({ week: firstWeek(fresh.day.day, data.today), to: null }, fresh);
    say(null, TAP_THE_DAY);
    toTop();
  });
  const chooseDay = (to: string) => {
    if (busy.current || !draft || !strip.data) return;
    setOver({ week: mondayOf(to), to });
    setSaid(null);
    const line = takenLine(strip.data, draft.day, to, first);
    if (line) { say(null, line); toTop(); }
  };
  /** Another week has no tapped day: what the button names is always in sight. */
  const chooseWeek = (days: 7 | -7) => {
    if (busy.current) return;
    setOver((now) => (isChoosing(now) ? { week: weekAfter(now.week, days, today), to: null } : now));
    setSaid(null);
  };
  /** The workout goes to the tapped day: one tap, one request, as with Send. */
  const move = async () => {
    if (busy.current || !draft || !place || !goal) return;
    const { id, day: from } = draft.day;
    const now = visit.current;
    busy.current = true;
    setSending(true);
    setSaid(null);
    try {
      const body = { id, from, to: goal };
      const day = await movePlanDay(clientId, body, keyFor(openKeys.current, id, body));
      openKeys.current = {};
      dropOthers(true);
      if (visit.current !== now) return;
      const week = mondayOf(day);
      const read = await readNow(week);
      if (visit.current !== now || read === 'refused') return;
      const stands = (read === 'read' && whereIs(week, id)) || { id, day }; // the client may have moved it on
      setAt({ week: mondayOf(stands.day), day: stands.day, id });
      setOver(null);
      setEdit(null);
      setSentHere((kept) => Object.fromEntries(Object.entries(kept).filter(([of]) => of !== id))); // its arrow would look like the way back
      cache.removeQueries({ queryKey: [ROOT, clientId], predicate: (q) => q.queryKey[2] !== week }); // they know it on its old day
      if (read === 'failed') void cache.resetQueries({ queryKey: [ROOT, clientId, week] });
      say({ line: noNotice(first) }, noNotice(first));
      void HapticService.success();
    } catch (error) {
      if (visit.current !== now) return;
      const line = refusalLine(error, first, workoutName(draft.day));
      const read = line || isRefused(error) ? await readNow(place.week) : 'failed';
      if (visit.current !== now || read === 'refused') return;
      const stands = read === 'read' ? whereIs(place.week, id) : undefined;
      const mine = !!stands && stands.day !== goal && askedFor(openKeys.current, id, stands.day); // an own tap whose answer was lost
      if (line && read === 'read' && !mine) {
        openKeys.current = {};
        dropOthers(true);
        setOver(null);
        setEdit(null);
        if (stands) follow(stands);
        say({ line }, line);
        return;
      }
      if (mine) setEdit({ ...draft, day: { ...draft.day, day: stands.day } }); // the next tap starts from there
      void cache.invalidateQueries({ queryKey: [ROOT, clientId] }); // without an answer it may have moved
      say({ line: DID_NOT_SAVE }, DID_NOT_SAVE);
    } finally {
      busy.current = false;
      setSending(false);
      toTop();
    }
  };
  const sheet = over === 'add' && !!draft;
  /** "Changed for Jordan" stands only while the day can still be changed: done or left out, the day says that itself. */
  const told = said && typeof said === 'object' && 'sent' in said && !canChange ? null : said;
  const chosen = [told && typeof told === 'object' && 'line' in told ? told.line : null, taken].filter(Boolean).join(' ');
  return (
    <Screen
      edges={[]} testID="plan-day" scrollRef={area}
      keyboardAware={false} // no box is typed in here, and a page that follows the keyboard is built anew when its button comes
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={sc.accentText} colors={[sc.accentText]} />}
      header={(
        <PlanTop
          name={nameOrNull(clientName) ?? 'Your client'} first={first} week={choosing?.week ?? week} data={choosing ? strip.data : data} place={place}
          failed={choosing ? !strip.data && strip.isError : failed} last={last.current} move={choosing && draft && { own: draft.day, to: goal, today }}
          onBack={() => navigation.goBack()} onWeek={(days) => { if (choosing) chooseWeek(days); else leave(() => turn(days)); }} sending={sending}
          onDay={(d) => { if (choosing) chooseDay(d); else if (place && d === place.day && on.length < 2) { setAt(place); toTop(); } else leave(() => go({ week: mondayOf(d), day: d })); }}
          onUndo={choosing ? null : draft && canStepBack(draft) ? () => { change(stepBack(draft)); if (lost.current) readBehind(); } : toUndo ? () => { void takeBack(toUndo); } : null}
        />
      )}
      footer={choosing ? (goal && draft ? <PrimaryButton wrap {...moveButton(draft.day, goal)} loading={sending} onPress={() => { void move(); }} testID="plan-move" /> : undefined) : canChange && body ? <PrimaryButton wrap label={sendLabel(first)} loading={sending} onPress={() => { void send(); }} testID="plan-send" /> : undefined}
    >
      <ForestStatusBar />
      {choosing && !strip.data && strip.isError ? <LoadFailedNotice message="The plan did not load." onRetry={() => { void strip.refetch(); }} testID="plan-failed" /> : null}
      {data && place ? (
        <PlanDayBody
          week={choosing && draft ? { ...data, days: [draft.day] } : data} day={choosing && draft ? draft.day.day : place.day} draft={draft} first={first} names={names} onOpen={(id) => leave(() => go({ ...place, id }))}
          later={{ choices, set: picked, tooMany: canLater && !!draft && tooManyAhead(data, draft), onPick: (choice) => { setPick(choice); setSaid(null); } }}
          card={choosing ? (chosen ? { line: chosen } : null) : told ?? (canChange && body ? 'unsent' : null)} onMessage={() => openInboxChat(navigation, clientId, clientName)}
          onMove={!choosing && draft && canMove(data, draft.day) ? beginMove : null} off={sending}
          taps={canChange && !choosing ? { off: sending, onExercise: (key) => begin({ exercise: key }), onNote: () => begin('note'), onAdd: () => begin('add') } : null}
        />
      ) : null}
      {failed ? <LoadFailedNotice message="The plan did not load." onRetry={() => { void again(); }} testID="plan-failed" /> : null}
      {!data && !failed ? <StyleCLoadingLines label="Loading" /> : null}
      {draft && over && typeof over === 'object' && 'exercise' in over ? (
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
