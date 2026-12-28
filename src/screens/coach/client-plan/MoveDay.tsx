/**
 * PLAN-DAY-MOVE-M: a planned workout gets another day. The coach taps it in the strip at the top, with the workout in sight
 * under it, and one tap on the button moves it. This stands in the place of the day until the workout has moved or the
 * coach goes back; ClientPlanScreen opens it, and goes with the workout when it ends.
 */
import React, { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { AccessibilityInfo, type ScrollView } from 'react-native';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { movePlanDay } from '../../../api/clientPlanApi';
import LoadFailedNotice from '../../../components/coach/LoadFailedNotice';
import { ForestStatusBar } from '../../../components/StatusBarBand';
import { errorStatus } from '../../../types/common';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { Screen } from '../../../ui/layout/Screen';
import { PlanDayBody } from './PlanDayBody';
import { openDraft } from './planDraft';
import { askedFor, canGoTo, firstWeek, moveButton, noNotice, overLine, takenLine, TAP_THE_DAY, weekAfter, type MoveEnd } from './planMove';
import { isRefused, readNow, ROOT, weekOnScreen, whereIs } from './planRead';
import { answered, DID_NOT_SAVE, keyFor, refusalLine, type OpenKeys } from './planSend';
import { PlanTop } from './PlanTop';
import type { PlanDay, PlanWeek } from './planTypes';
import { mondayOf, workoutName } from './planWeek';

const say = (words: string) => AccessibilityInfo.announceForAccessibility(words);
const NO_CHOICES = { choices: [], set: null, tooMany: false, onPick: () => undefined };
const nothing = () => undefined;

interface MoveDayProps {
  clientId: string; name: string; first: string | null; names: Record<string, string>;
  /** The page's open week, which the page keeps fresh, and the workout as the coach saw it in there. */
  open: PlanWeek; workout: PlanDay;
  /** The page's own: one request at a time, and which visit an answer belongs to. */
  busy: MutableRefObject<boolean>; visit: MutableRefObject<number>;
  onEnd: (end: MoveEnd) => void;
}

export function MoveDay({ clientId, name, first, names, open, workout, busy, visit, onEnd }: MoveDayProps) {
  const navigation = useNavigation();
  const cache = useQueryClient();
  const area = useRef<ScrollView>(null);
  const [own, setOwn] = useState(workout);
  /** The week the strip shows, and the tapped day of it: another week has none, so what the button names is in sight. */
  const [chosen, setChosen] = useState<{ week: string; to: string | null }>({ week: workout.day, to: null });
  const [lost, setLost] = useState(false);
  const [sending, setSending] = useState(false);
  const keys = useRef<OpenKeys>({}); // of requests without an answer; with a move they all go, as this does

  const week = firstWeek(chosen.week, open.today);
  const strip = useQuery(weekOnScreen(clientId, week));
  /** The client's day may have ended since the page was read. */
  const today = strip.data && strip.data.today > open.today ? strip.data.today : open.today;
  const goal = chosen.to && canGoTo(own, today, chosen.to) ? chosen.to : null;
  const over = chosen.to && chosen.to < today ? overLine(chosen.to, first) : null;
  const taken = goal && strip.data ? takenLine(strip.data, own, goal, first) : null;
  const line = over ?? [lost ? DID_NOT_SAVE : null, taken].filter(Boolean).join(' ');
  const draft = useMemo(() => openDraft(own), [own]);

  const toTop = () => area.current?.scrollTo({ y: 0, animated: false }); // the card stands there
  useEffect(() => say(TAP_THE_DAY), []);
  useEffect(() => { if (over) { say(over); toTop(); } }, [over]);
  // Not the coach's client any more: the page reads its own week again and says so.
  useEffect(() => {
    if (isRefused(strip.error)) void cache.invalidateQueries({ queryKey: [ROOT, clientId, open.week_start] });
  }, [strip.error, cache, clientId, open.week_start]);

  const ownWeek = mondayOf(own.day);
  /** Back: nothing has moved. Unless a tap had no answer; then the page goes where the workout stands. */
  usePreventRemove(true, () => { if (!busy.current) onEnd({ stands: whereIs(cache, clientId, ownWeek, own.id) }); });
  const tap = (to: string) => {
    if (busy.current || !strip.data) return;
    setChosen({ week, to });
    setLost(false);
    const words = takenLine(strip.data, own, to, first);
    if (words) { say(words); toTop(); }
  };
  const turn = (days: 7 | -7) => {
    if (busy.current) return;
    setChosen((now) => ({ week: weekAfter(now.week, days, today), to: null })); // quick taps count one by one
    setLost(false);
  };

  /** One tap, one request. It is never sent again by itself. */
  const move = async () => {
    if (busy.current || !goal) return;
    const now = visit.current;
    const { id } = own;
    const body = { id, from: own.day, to: goal };
    busy.current = true;
    setSending(true);
    setLost(false);
    try {
      const day = await movePlanDay(clientId, body, keyFor(keys.current, id, body));
      cache.removeQueries({ queryKey: [ROOT, clientId], type: 'inactive' }); // they know the workout on its old day
      if (visit.current !== now) return;
      const its = mondayOf(day);
      const read = await readNow(cache, clientId, its);
      if (visit.current !== now || read === 'refused') return;
      // The client may have moved it on. A week that did not load is read again: the old day must not stand under the words.
      onEnd({ stands: (read === 'read' && whereIs(cache, clientId, its, id)) || { id, day }, line: noNotice(first), moved: true });
      cache.removeQueries({ queryKey: [ROOT, clientId], predicate: (q) => q.queryKey[2] !== its });
      if (read === 'failed') void cache.resetQueries({ queryKey: [ROOT, clientId, its] });
      void HapticService.success();
    } catch (error) {
      if (visit.current !== now) return;
      const answer = (errorStatus(error) ?? 500) < 500;
      if (answer) answered(keys.current, id, body);
      const read = answer ? await readNow(cache, clientId, ownWeek) : 'failed';
      if (visit.current !== now || read === 'refused') return;
      const stands = read === 'read' ? whereIs(cache, clientId, ownWeek, id) : undefined;
      const mine = !!stands && stands.day !== goal && askedFor(keys.current, id, stands.day); // an own tap whose answer was lost
      const refusal = refusalLine(error, first, workoutName(own));
      if (refusal && read === 'read' && !mine) {
        cache.removeQueries({ queryKey: [ROOT, clientId], type: 'inactive' });
        onEnd({ stands, line: refusal });
        return;
      }
      if (mine) { keys.current = {}; setOwn({ ...own, day: stands.day }); } // the next tap starts from there
      void cache.invalidateQueries({ queryKey: [ROOT, clientId] }); // without an answer it may have moved
      if (goal < (cache.getQueryData<PlanWeek>([ROOT, clientId, ownWeek])?.today ?? today)) return; // over: the page says that
      setLost(true);
      say(DID_NOT_SAVE);
    } finally {
      busy.current = false;
      setSending(false);
      toTop();
    }
  };

  return (
    <Screen
      edges={[]} testID="plan-day" scrollRef={area} keyboardAware={false}
      header={(
        <PlanTop
          name={name} first={first} week={week} data={strip.data} place={null} failed={!strip.data && strip.isError} last={null}
          onBack={() => navigation.goBack()} onWeek={turn} onDay={tap} onUndo={null} sending={sending} move={{ own, to: goal, today }}
        />
      )}
      footer={goal ? <PrimaryButton wrap {...moveButton(own, goal)} loading={sending} onPress={() => { void move(); }} testID="plan-move" /> : undefined}
    >
      <ForestStatusBar />
      {!strip.data && strip.isError ? <LoadFailedNotice message="The plan did not load." onRetry={() => { void strip.refetch(); }} testID="plan-failed" /> : null}
      <PlanDayBody
        week={{ ...open, days: [own] }} day={own.day} draft={draft} first={first} names={names} onOpen={nothing} later={NO_CHOICES}
        card={line ? { line } : null} onMessage={nothing} taps={null} onMove={null} off
      />
    </Screen>
  );
}
