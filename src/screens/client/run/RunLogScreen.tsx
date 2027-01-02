/**
 * RUN-LOG-M: a run, a walk, a ride, a row or a swim, asked question by question and saved with the last answer. It is kept
 * on the phone first (the workout queue) and only then is it called saved; the same sender takes it to the server, now or
 * when there is a signal. A run that is saved already is opened here on its page, to change one answer of it.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useCoachlessClient } from '../../../hooks/useCoachlessClient';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useMyCoaches } from '../../../hooks/useCalendar';
import { usePreferences } from '../../../hooks/usePreferences';
import type { WorkoutStackParamList } from '../../../navigation/ClientNavigator';
import { queueWorkout, sendQueuedWorkout } from '../../../offline';
import { keepRunDraft, loadRunDraft } from '../../../storage/runDraft';
import { logger } from '../../../utils/logger';
import { YOUR_COACH, atStart } from '../../../utils/userName';
import { runPayload, type SavedRun } from '../../../utils/run/runLog';
import { answersOf, canFinish, goesOn, isRunning, leftOut, nextStep, runOf, stepsOf, withAnswer, type RunAnswers, type Step } from '../../../utils/run/runAnswers';
import { trainCoachName } from '../train/TrainToday';
import { lineColors } from '../active-workout/line/lineRules';
import { RunAsk } from './RunAsk';
import { RunSaved, type Sent } from './RunSaved';
import { runWords as w } from './runWords';
import { useRunComment } from './useRuns';

/** An answer that takes longer is a weak signal: the page says that the run is kept here. */
const SLOW_MS = 4000;

export default function RunLogScreen(): React.ReactElement {
  const { last, open } = useRoute<RouteProp<WorkoutStackParamList, 'RunLog'>>().params ?? {};
  const navigation = useNavigation<NavigationProp<WorkoutStackParamList>>();
  const user = useCurrentUser();
  const userId = user?.id ?? '';
  const coachless = useCoachlessClient();
  const coaches = useMyCoaches(!coachless && !!userId).data;
  const coach = coachless || !user?.coach_id ? null : trainCoachName(coaches, user.coach_id) ?? atStart(YOUR_COACH);
  const system = usePreferences().prefs.units;
  const queries = useQueryClient();

  const [answers, setAnswers] = useState<RunAnswers>(() => (open ? answersOf(open) : {}));
  const [step, setStep] = useState<Step>('kind');
  const [saved, setSaved] = useState<SavedRun | null>(open ?? null);
  // Typed on the page "Saved": kept here while a question stands in its place, and sent with every save.
  const [words, setWords] = useState(open?.words ?? '');
  const [asking, setAsking] = useState(!open);
  const [sent, setSent] = useState<Sent>(open?.refused ? 'dead_letter' : open?.key ? 'kept' : 'sent');
  const [ready, setReady] = useState(!!open);
  const busy = useRef(false);
  const here = useRef(true);
  useEffect(() => () => { here.current = false; }, []);
  const comment = useRunComment(saved, !coachless);

  // A clock that runs, or answers the app was closed over, are there again.
  useEffect(() => {
    if (open) return;
    void loadRunDraft(userId).then((draft) => {
      if (draft) { setAnswers(draft); setStep(nextStep(draft) ?? 'felt'); }
      setReady(true);
    });
  }, [open, userId]);

  const keep = useCallback((a: RunAnswers | null) => {
    keepRunDraft(userId, a && (a.clock || canFinish(a)) ? a : null).catch((err: unknown) => logger.warn('RunLog', 'the answers were not kept', err));
  }, [userId]);

  const save = async (a: RunAnswers): Promise<boolean> => {
    const run = runOf(a, words.trim());
    if (!run || busy.current) return false;
    busy.current = true;
    const key = saved?.key ?? `${userId}:${Date.now()}`;
    try {
      const payload = runPayload(run, system);
      await queueWorkout({
        clientKey: key, payload, userId, serverId: saved?.id, sessionName: String(payload.workout_name), durationMinutes: run.seconds ? Math.round(run.seconds / 60) : null,
      });
    } catch (err) {
      logger.error('RunLog', 'the run was not kept', err);
      Alert.alert(...w.notKept);
      return false;
    } finally {
      busy.current = false;
    }
    if (!saved) keep(null);
    setSaved({ ...run, id: saved?.id ?? null, key, beganAt: null, writtenAt: null });
    setAnswers(leftOut(a, run));
    setAsking(false);
    setSent('sending');
    const slow = setTimeout(() => { if (here.current) setSent((was) => (was === 'sending' ? 'kept' : was)); }, SLOW_MS);
    void sendQueuedWorkout(key).catch(() => 'kept' as const).then((outcome) => {
      clearTimeout(slow);
      if (here.current) setSent(outcome);
      if (outcome === 'sent') void queries.invalidateQueries({ queryKey: ['workouts'] });
    });
    return true;
  };

  const onAnswer = (patch: Partial<RunAnswers>) => {
    const next = withAnswer(answers, patch);
    const then = patch.clock && !patch.clock.stoppedAt && step === 'clock' ? 'clock' : nextStep(next);
    setAnswers(next);
    if (then === null) { void save(next); return; }
    setStep(then);
    if (!saved) keep(next);
  };
  const go = (to: Step) => {
    // Back to the clock: it goes on, and what it said at Stop is not the time any more.
    const next = to === 'clock' && answers.clock ? { ...answers, clock: goesOn(answers.clock), seconds: undefined } : answers;
    setAnswers(next);
    setStep(to);
    if (!saved) keep(next);
  };
  const back = () => {
    if (saved) { setAnswers(answersOf(saved)); setAsking(false); return; }
    const steps = stepsOf(answers);
    const i = steps.indexOf(step);
    go(i > 0 ? steps[i - 1] : nextStep(answers) ?? 'felt');
  };
  const leave = () => {
    if (!isRunning(answers)) { keep(null); navigation.goBack(); return; }
    Alert.alert(w.leaveTitle, w.leaveBody, [
      { text: w.leaveOn, onPress: () => navigation.goBack() },
      { text: w.throwAway, style: 'destructive', onPress: () => { keep(null); navigation.goBack(); } },
      { text: w.stay, style: 'cancel' },
    ]);
  };

  if (!ready) return <View style={{ flex: 1, backgroundColor: lineColors.light.page }} testID="run-loading" />;
  if (saved && !asking) {
    return (
      <RunSaved
        run={saved} words={words} onWords={setWords} sent={sent} coach={coach} comment={comment} system={system}
        onChange={(to) => { setStep(to); setAsking(true); }}
        onDone={() => {
          if (words.trim() === saved.words) navigation.goBack();
          else void save(answers).then((kept) => { if (kept) navigation.goBack(); });
        }}
      />
    );
  }
  return (
    <RunAsk
      answers={answers} step={step} system={system} last={last} change={!!saved} onAnswer={onAnswer} onStep={go}
      onBack={step === 'kind' ? undefined : back} onLeave={leave} onFinish={() => void save(answers)}
    />
  );
}
