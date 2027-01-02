/**
 * START-SHORT, 2: one question the sign-up left for later, inside Home's "Finish your profile" notice (ProfileNudge). One
 * at a time: an answer is saved as it is given and the next question takes its place. Skip leaves one for good on this
 * phone, Not now puts all of them off. What was never answered stays without an answer everywhere.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { consultationApi } from '../../api/consultationApi';
import type { CurrentUser } from '../../hooks/useCurrentUser';
import { useSettings } from '../../hooks/useSettings';
import { CONSULTATION_VERSION } from '../../lib/consultation/definitions';
import { fillCopy } from '../../lib/consultation/engine';
import { laterQuestions, profileAsAnswered } from '../../lib/consultation/later';
import type { Answers, AnswerValue, ScreenDef } from '../../lib/consultation/types';
import { QuestionAnswers } from '../../screens/consultation/QuestionScreen';
import { Settling } from '../../screens/consultation/inSight';
import { profileApi } from '../../services/api';
import { prefsStorage } from '../../storage/mmkv';
import { useTheme } from '../../theme/ThemeProvider';
import { typography } from '../../theme/tokens';
import { quietActions } from '../../ui/sections/QuietSection';
import { useClientNeedsCoach } from '../coachless/JoinCoachState';

/** The questions left on this phone, as one list of ids; `over` once nothing is asked any more, so nothing is read again. */
export const laterKey = (userId: string) => `home.later_questions:${userId}`;
const OVER = 'over';

/** `reading`: not known yet whether there is one. */
export interface Later { question?: ScreenDef; reading: boolean; skip: () => void; save: (value: AnswerValue) => Promise<boolean> }

/** `user`: whom Home may ask now; undefined while the notice has something else to say or is put off. */
export function useLaterQuestion(user: CurrentUser | null | undefined): Later {
  const id = user?.id;
  const [asks, setAsks] = useState<{ id: string; questions: ScreenDef[] }>();
  const skipped = useRef<string[]>([]);
  /** What is left to ask, and whether the server may take an answer now. Throws when it cannot be read. */
  const left = useCallback(async () => {
    const state = await consultationApi.getState();
    if (!state?.completed || !state.answers || state.consent_recorded === false) return { questions: [], open: false, over: false };
    const questions = laterQuestions(state.answers, state.completed_at, skipped.current, Date.now());
    return { questions, over: !questions.length, open: questions.length > 0 && profileAsAnswered(state.answers, (await profileApi.get()).data ?? {}) };
  }, []);
  const read = useCallback(async () => {
    if (!id) return;
    try {
      const kept = (await prefsStorage.getStringAsync(laterKey(id))) ?? '';
      skipped.current = kept ? kept.split(',') : [];
      const { questions, open, over } = kept === OVER ? { questions: [], open: false, over: false } : await left();
      setAsks({ id, questions: open ? questions : [] });
      if (over) await prefsStorage.set(laterKey(id), OVER);
    } catch {
      setAsks((now) => (now?.id === id ? now : { id, questions: [] })); // not read: nothing is asked until the next start
    }
  }, [id, left]);
  // Also when Edit profile saved something: that may be the end of the questions.
  useEffect(() => { void read(); }, [read, user?.profile]);
  const mine = id && asks?.id === id ? asks : undefined;
  const question = mine?.questions[0];
  const done = () => setAsks((now) => now && { ...now, questions: now.questions.slice(1) });
  return {
    question,
    reading: !!id && !mine,
    skip: () => {
      if (!id || !question) return;
      skipped.current = [...skipped.current, question.id];
      prefsStorage.set(laterKey(id), skipped.current.join()).catch(() => undefined);
      done();
    },
    save: async (value) => {
      if (!question) return false;
      try {
        // Read again right before: the profile may have been changed since Home was opened.
        if (!(await left()).open) { setAsks({ id: id as string, questions: [] }); return false; }
        await consultationApi.save({ version: CONSULTATION_VERSION, answers: { [question.id]: value } });
        done();
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** The question, its answers, and Skip beside Not now. One answer of a few is saved with the tap, more than one with Save. */
export default function LaterQuestion({ later, onNotNow }: { later: Later; onNotNow: () => void }) {
  const { semanticColors: sc } = useTheme();
  const question = later.question as ScreenDef;
  const ctx = { coachless: useClientNeedsCoach() };
  const [answers, setAnswers] = useState<Answers>({});
  const [state, setState] = useState<'open' | 'saving' | 'failed'>('open');
  const many = !question.single;
  const value = answers[question.id];
  const { updateSetting } = useSettings();
  const busy = useRef(false); // at once, not with the next drawing: a second fast tap would save twice and pass over the next question
  const save = async (next: AnswerValue) => {
    if (busy.current) return;
    busy.current = true;
    setState('saving');
    const saved = await later.save(next);
    if (saved && question.id === 'N3') updateSetting('mealsPerDay', Number(next)); // what Settings shows, from now on
    busy.current = false;
    setState(saved ? 'open' : 'failed');
  };
  const action = (label: string, onPress: () => void, color: string, off = false) => (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} testID={`later-${label.toLowerCase().replace(' ', '-')}`}
      style={({ pressed }) => [quietActions.action, { opacity: pressed ? 0.6 : 1 }]}>
      <Text style={[quietActions.label, { color }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View ph-no-capture testID={`later-${question.id}`}>
      <Text style={{ ...typography.eyebrow, color: sc.textMuted, marginBottom: 6 }}>FINISH YOUR PROFILE</Text>
      <Text accessibilityRole="header" style={{ ...typography.body, color: sc.textPrimary }}>{question.question}</Text>
      <Text style={{ ...typography.bodySmall, color: sc.textMuted, marginTop: 4, marginBottom: 12 }}>{fillCopy(question.sub ?? question.why ?? '', ctx)}</Text>
      {/* Words of one's own are for the sign-up pages and the chat: no field opens in the middle of Home. */}
      <QuestionAnswers together screen={{ ...question, detail: undefined, big: false }} answers={answers} ctx={ctx} now={new Date()}
        onAnswer={(key, next) => { setAnswers({ [key]: next }); if (!many && next != null) void save(next); }} />
      {state === 'failed' ? <Text accessibilityLiveRegion="polite" style={{ ...typography.bodySmall, color: sc.textPrimary, marginTop: 8 }}>Could not save your answer. Try again.</Text> : null}
      <View style={quietActions.row}>
        {many ? action('Save', () => { if (value != null) void save(value); }, sc.accentText, !Array.isArray(value) || !value.length || state === 'saving') : null}
        {action('Skip', later.skip, sc.textMuted)}
        {action('Not now', onNotNow, sc.textMuted)}
      </View>
      <Settling />
    </View>
  );
}
