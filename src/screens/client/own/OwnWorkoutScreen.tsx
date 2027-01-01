/**
 * OWN-WORKOUT-M: "Your own workout, like the coach's workout". The client picks each exercise while going, types what was done and
 * stops any time; or writes down afterwards what was done. It is kept on the phone at every tap (storage/ownDraft.ts) and called
 * saved once the workout queue holds it; the same sender as for a run takes it to the server. One that is saved already is opened
 * here on its page: what is corrected there is sent after it, and it can be done again.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, View } from 'react-native';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useCoachlessClient } from '../../../hooks/useCoachlessClient';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useMyCoaches } from '../../../hooks/useCalendar';
import { usePreferences } from '../../../hooks/usePreferences';
import type { WorkoutStackParamList } from '../../../navigation/ClientNavigator';
import { deleteQueuedWorkout, queueWorkout, sendQueuedWorkout } from '../../../offline';
import { keepOwnDraft, loadOwnDraft } from '../../../storage/ownDraft';
import { logger } from '../../../utils/logger';
import { addRound, answerRun, beginOwn, endRun, fixed, hasWork, onDayOf, openOwn, take, type Asked, type OpenOwn, type OwnPage } from '../../../utils/own/ownSteps';
import { ownPayload, type OwnWorkout } from '../../../utils/own/ownWorkout';
import { goesOn, stepsOf, type Step } from '../../../utils/run/runAnswers';
import { lineColors } from '../active-workout/line/lineRules';
import { RunAsk } from '../run/RunAsk';
import type { Sent } from '../run/RunSaved';
import { runWords } from '../run/runWords';
import { useWorkoutComment } from '../run/useRuns';
import { trainCoachName } from '../train/TrainToday';
import { DayPage, HoldPage, NumberPage, PickPage, RestPage, SavedPage, type OwnPageProps } from './OwnPages';
import { ownWords as w } from './ownWords';

/** An answer that takes longer is a weak signal: the page says that the workout is kept here. */
const SLOW_MS = 4000;

export default function OwnWorkoutScreen(): React.ReactElement {
  const { live, past: before = [], last, open } = useRoute<RouteProp<WorkoutStackParamList, 'OwnWorkout'>>().params;
  const navigation = useNavigation<NavigationProp<WorkoutStackParamList>>();
  const user = useCurrentUser();
  const userId = user?.id ?? '';
  const coachless = useCoachlessClient();
  const coaches = useMyCoaches(!coachless && !!userId).data;
  const coached = !coachless && !!user?.coach_id;
  const coach = coached ? trainCoachName(coaches, user?.coach_id ?? '') ?? null : null;
  const system = usePreferences().prefs.units;
  const queries = useQueryClient();

  const newKey = () => `${userId}:${Date.now()}`;
  const [o, setO] = useState<OpenOwn>(() => (open ? openOwn({ ...open, key: open.key || newKey() }) : beginOwn(newKey(), live, Date.now())));
  const [just, setJust] = useState(false);
  const [sent, setSent] = useState<Sent>(open?.refused ? 'dead_letter' : open?.key ? 'kept' : 'sent');
  const [ready, setReady] = useState(!!open);
  const here = useRef(true);
  useEffect(() => () => { here.current = false; }, []);
  const comment = useWorkoutComment(o.w.rounds[0]?.x ?? '', o.saved ? o.w.id : null, coached);
  const past = before.filter(({ id }) => !id || id !== o.w.id);

  // The app was closed over it: it is there again, on the page it stood on.
  useEffect(() => {
    if (open) return;
    void loadOwnDraft(userId).then((draft) => {
      if (hasWork(draft)) setO(draft);
      setReady(true);
    });
  }, [open, userId]);

  const keep = (next: OpenOwn | null) => { keepOwnDraft(userId, next).catch((err: unknown) => logger.warn('OwnWorkout', 'the workout was not kept', err)); };
  // One after the other, and of several that wait only the newest: a slow answer never holds the page.
  const newest = useRef<OwnWorkout | null>(null);
  const line = useRef<Promise<boolean>>(Promise.resolve(true));
  const send = async (own: OwnWorkout): Promise<boolean> => {
    if (newest.current !== own) return true;
    try {
      const payload = ownPayload(own, system);
      await queueWorkout({ clientKey: own.key, payload, userId, serverId: own.id, sessionName: String(payload.workout_name), durationMinutes: own.min });
    } catch (err) {
      logger.error('OwnWorkout', 'the workout was not kept', err);
      Alert.alert(...w.notKept);
      return false;
    }
    if (here.current) setSent('sending');
    const slow = setTimeout(() => { if (here.current) setSent((was) => (was === 'sending' ? 'kept' : was)); }, SLOW_MS);
    void sendQueuedWorkout(own.key).catch(() => 'kept' as const).then((outcome) => {
      clearTimeout(slow);
      if (here.current) setSent(outcome);
      if (outcome === 'sent') void queries.invalidateQueries({ queryKey: ['workouts'] });
    });
    return true;
  };
  const save = (own: OwnWorkout): Promise<boolean> => {
    newest.current = own;
    line.current = line.current.then(() => send(own));
    return line.current;
  };

  /** What the tap made of it: on the page, and on the phone; of a saved one on its way to the server. */
  const go = (next: OpenOwn) => {
    setO(next);
    if (!next.saved) keep(next);
    else if (next.w !== o.w) void save(next.w);
  };
  const to = (page: OwnPage, patch: Partial<OpenOwn> = {}) => go({ ...o, ask: undefined, run: undefined, ...patch, page });
  const ask = (what: Asked, back: OwnPage, more: Partial<NonNullable<OpenOwn['ask']>> = {}) => to('number', { ask: { what, back, ...more } });
  const closing = useRef(false);
  const finish = async (min: number | null) => {
    if (closing.current) return;
    closing.current = true;
    const own: OwnWorkout = { ...o.w, min, live: false };
    const kept = await save(own);
    closing.current = false;
    if (!kept) return;
    keep(null);
    setJust(true);
    setO({ w: own, page: 'saved', left: [], saved: true });
  };
  const onFinish = (typed?: number) => {
    const next = typed ? addRound(o, typed, Date.now()) : o;
    if (o.adding) { go({ ...next, page: 'saved', adding: false, ask: undefined, run: undefined }); return; }
    go({ ...next, page: 'number', run: undefined, ask: { what: 'min', back: 'rest' } });
  };
  const leave = () => {
    if (o.saved) { to('saved', { adding: false }); return; }
    if (!hasWork(o)) { keep(null); navigation.goBack(); return; }
    Alert.alert(w.leaveTitle, w.leaveBody, [
      { text: w.leaveOpen, onPress: () => navigation.goBack() },
      { text: w.throwAway, style: 'destructive', onPress: () => { keep(null); navigation.goBack(); } },
      { text: w.stay, style: 'cancel' },
    ]);
  };
  const remove = () => {
    Alert.alert(w.deleteTitle, w.deleteBody(coached), [
      { text: w.keepIt, style: 'cancel' },
      { text: w.deleteIt, style: 'destructive', onPress: () => {
        void line.current.then(() => deleteQueuedWorkout(o.w.key, o.w.id)).then(() => {
          void queries.invalidateQueries({ queryKey: ['workouts'] });
          navigation.goBack();
        }, (err: unknown) => { logger.error('OwnWorkout', 'the workout was not deleted', err); Alert.alert(...w.notDeleted); });
      } },
    ]);
  };
  const again = async () => {
    if (hasWork(await loadOwnDraft(userId))) { Alert.alert(...w.otherOpen); return; }
    const next = beginOwn(newKey(), true, Date.now(), o.w.rounds);
    setJust(false);
    setO(next);
    keep(next);
  };
  const onNumber = (value: number | null) => {
    const { ask: asked, cur, w: own } = o;
    if (!asked) return;
    const { what, i = 0, back } = asked;
    if (what === 'n') go(addRound(o, value, Date.now()));
    else if (what === 'lb' && cur) go({ ...o, cur: { ...cur, lb: value }, ask: { what: 'n', back } });
    else if (what === 'min') void finish(value);
    else if (what === 'fixMin') to(back, { w: { ...own, min: value } });
    else if (what === 'fixN' || what === 'fixLb') to(back, { w: { ...own, rounds: fixed(own.rounds, what, i, value) } });
  };
  const onRemove = () => {
    const rounds = o.w.rounds.filter((_, i) => i !== o.ask?.i);
    if (o.saved && !rounds.length && !o.w.min) remove();
    else to(rounds.length || o.saved ? o.ask?.back ?? 'rest' : 'pick', { w: { ...o.w, rounds } });
  };
  const back = () => {
    if (o.page === 'day') to(o.dayBack ?? 'pick', { dayBack: undefined, run: o.run });
    else if (o.page === 'hold') to('number', { holdFrom: null, ask: o.ask });
    else if (o.page === 'number' && o.ask) { if (o.ask.again) ask('n', o.ask.back); else to(o.ask.back === 'rest' && !o.w.rounds.length ? 'pick' : o.ask.back); }
    else if (o.page === 'pick' && o.adding && o.back === 'saved') to('saved', { adding: false });
    else if (o.page === 'pick' && o.w.rounds.length) to('rest');
    else if (o.page === 'saved') navigation.goBack();
    else leave();
  };
  const hardware = useRef(back);
  useEffect(() => { hardware.current = back; });
  const onRun = o.page === 'run';
  useEffect(() => {
    if (onRun) return undefined; // the questions of a run hear it themselves
    const heard = BackHandler.addEventListener('hardwareBackPress', () => { hardware.current(); return true; });
    return () => heard.remove();
  }, [onRun]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: lineColors.light.page }} testID="own-loading" />;
  const props: OwnPageProps = {
    o, past, onBack: back, onLeave: leave, onFinish, onNumber, onRemove,
    onPick: (x) => go(take(o, x, o.page === 'rest' ? 'rest' : 'pick')),
    onAgain: () => { if (o.cur) go(take(o, o.cur.x, 'rest')); },
    onOther: () => to('pick', { back: o.page, ...(o.saved ? { adding: true } : {}) }),
    onOnlyTime: () => ask('min', 'pick', { only: true }),
    onDays: () => to('day', { dayBack: o.page }),
    onDay: (day) => go(onDayOf(o, day)),
    onWeight: () => ask(o.ask?.what === 'fixN' ? 'fixLb' : 'lb', o.ask?.back ?? 'pick', o.ask?.what === 'fixN' ? { i: o.ask.i } : { again: true }),
    onHold: (what) => {
      if (what === 'stop') go(addRound(o, Math.max(1, Math.round((Date.now() - (o.holdFrom ?? Date.now())) / 1000)), Date.now()));
      else go({ ...o, page: 'hold', holdFrom: what === 'start' ? Date.now() : null });
    },
    onFix: (what, i) => ask(what, o.page, { i }),
    onFixRun: (i, step) => { const run = o.w.rounds[i].run; if (run) to('run', { run: { answers: run, step, i, back: o.page } }); },
  };
  if (o.page === 'run' && o.run) {
    const { run } = o;
    const change = run.i !== undefined;
    const steps = stepsOf(run.answers).filter((step) => step !== 'kind' && (o.w.live || (step !== 'when' && step !== 'hour')));
    const onStep = (step: Step) => {
      if (step === 'kind') to('pick');
      else if (!o.w.live && (step === 'hour' || step === 'when')) to('day', { dayBack: 'run', run });
      // Back to the clock: it goes on, and what it said at Stop is not the time any more.
      else go({ ...o, run: { ...run, step, answers: step === 'clock' && run.answers.clock ? { ...run.answers, clock: goesOn(run.answers.clock), seconds: undefined } : run.answers } });
    };
    const at = steps.indexOf(run.step);
    return (
      <RunAsk
        answers={run.answers} step={run.step} system={system} last={last} inside={o.w.live} change={change}
        onAnswer={(patch) => go(answerRun(o, patch, system, Date.now()))} onStep={onStep} onLeave={leave}
        onBack={() => { if (change || at <= 0) to(run.back); else onStep(steps[at - 1]); }} onFinish={() => go(endRun(o, Date.now()))}
      />
    );
  }
  if (o.page === 'saved') {
    const note = sent === 'kept' ? runWords.kept(coached ? coach ?? w.yourCoach : null) : sent === 'dead_letter' ? runWords.refused : sent === 'sent' && coached ? w.sees(coach) : '';
    return <SavedPage {...props} just={just} note={note} comment={comment} onDone={() => navigation.goBack()} onSame={() => void again()} onDelete={remove} />;
  }
  if (o.page === 'day') return <DayPage {...props} />;
  if (o.page === 'hold') return <HoldPage {...props} />;
  if (o.page === 'number' && o.ask) return <NumberPage key={`${o.ask.what}-${o.ask.i ?? o.w.rounds.length}-${o.cur?.x}-${o.cur?.lb}`} {...props} />;
  if (o.page === 'rest' && o.w.rounds.length) return <RestPage {...props} />;
  return <PickPage {...props} />;
}
