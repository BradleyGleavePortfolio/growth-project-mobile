/**
 * HabitsScreen — API-first via React Query (Fix #2).
 *
 * Reads come exclusively from the backend through useHabits / useHabitLogs /
 * useTodayCheckIn. Writes use useLogHabit / useCreateHabit /
 * useSaveCheckIn mutations, which auto-invalidate the relevant query keys.
 *
 * The local-SQLite functions (getDailyCheckIn / saveDailyCheckIn / seedHabits)
 * are no longer referenced — the persisted React Query cache (24h max) covers
 * offline reads, and the server is the single source of truth for writes.
 */

import React, { useEffect, useState, useMemo, useRef, type RefObject } from 'react';
import { AccessibilityInfo, View, Text, Platform, RefreshControl, Alert, StyleSheet } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { addDays, getLocalWeekStart, getTodayString } from '../../utils/date';
import { useTheme } from '../../theme/ThemeProvider';
import { errorMessage } from '../../types/common';
import {
  useHabits,
  useHabitLogs,
  useLogHabit,
  useCreateHabit,
  useDeleteHabit,
  useTodayCheckIn,
  useCheckInAsk,
  useSaveCheckIn,
  type ApiHabit,
  type ApiHabitLog,
} from '../../hooks/useApi';
import HapticPressable from '../../components/HapticPressable';
import { Headline, Lede, Overline, PrimaryButton, QuietSection, Screen, TextLink } from '../../ui';
import { QuietError, QuietLoading } from '../../ui/states/QuietStates';

import { makeStyles } from './habits/styles';
import { type HabitView, type TabMode } from './habits/constants';
import { HabitCard } from './habits/HabitCard';
import { CheckInError, CheckInLoading, CheckInPage, CheckInSaved } from './habits/CheckInPage';
import { MoodEnergyPicker } from './habits/MoodEnergyPicker';
import { CoachQuestions, QuestionsNotLoaded } from './habits/CoachQuestions';
import { answeredLast, askOnPage, buildCheckInPayload, DAILY_ASKS, ownValue, savedAnswers, type CheckInAnswers, type DailyAsk, type OwnValue } from './habits/checkInPayload';
import { AddHabitSheet } from './habits/AddHabitSheet';
import CompetencePill from '../../components/roman/CompetencePill';
import RomanAvatar from '../../components/roman/RomanAvatar';
import FadeInView from '../../components/FadeInView';
import { HapticService } from '../../ui/haptics/haptics.service';
import { romanStreak, type RomanStreakTier } from '../../lib/roman/copy';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useToday } from '../../hooks/useToday';
import { useClientNeedsCoach } from '../../components/coachless/JoinCoachState';
import { forestPop, radius, typography } from '../../theme/tokens';
import { featureFlags } from '../../config/featureFlags';
import { ProtectedScreen } from '../../entitlements/ProtectedScreen';
import HabitsRing from './habits/ring/HabitsRing';

const CHOOSE_FIRST = 'Choose an answer or write a line first.';
/** Where an answer to one of the daily four stands. */
const ANSWER: Record<DailyAsk, keyof CheckInAnswers> = { mood: 'mood', energy: 'energy', sleep: 'sleepHours', note: 'notes' };

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const word = (n: number) => WORDS[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Today's habits as one sentence ("Two of three done today."). */
export function habitsSummary(done: number, total: number): string {
  if (total === 1) return done ? 'Done for today.' : 'One habit waiting today.';
  if (done >= total) return `All ${word(total)} done today.`;
  if (done === 0) return `${cap(word(total))} habits waiting today.`;
  return `${cap(word(done))} of ${word(total)} done today.`;
}

interface HabitsScreenProps {
  onSaved?: () => void;
  /** The side that is open. It stands in the route, so what leads to the form knows which side is there; its two tabs ask for the other. */
  initialTab?: TabMode;
  onTab?: (side: TabMode) => void;
  /** The chat message whose check-in it was opened for. */
  ask?: string;
  /** The route's params: a new object each time something leads here, also where it names the same. */
  opening?: object;
}

/**
 * CHECKIN-KEPT-M: each check-in the chat opens is a page of its own, and what names no message (Home, "Open today's check-in")
 * opens the page of today. Over a page that is open it does so too, but for one thing: what is typed there and not saved keeps
 * that page, until the next way in. The page's own two tabs are no way in.
 */
export default function HabitsScreen({ ask, opening, onTab, ...props }: HabitsScreenProps) {
  const [page, setPage] = useState({ ask, named: ask, opening, visit: 0 });
  const turning = useRef(false);
  const unsaved = useRef(false);
  if (ask !== page.named || opening !== page.opening) {
    const stays = turning.current || (ask ? ask === page.ask : unsaved.current);
    setPage({ ask: stays ? page.ask : ask, named: ask, opening, visit: page.visit + (stays ? 0 : 1) });
  }
  useEffect(() => { turning.current = false; }, [opening]);
  return <HabitsPage key={page.visit} ask={page.ask} unsaved={unsaved} onTab={(side) => { turning.current = true; onTab?.(side); }} {...props} />;
}

function HabitsPage({ onSaved, initialTab: tab = 'habits', onTab, ask, unsaved }: HabitsScreenProps & { unsaved: RefObject<boolean> }) {
  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);
  useToday(); // drawn again when the day turns and when the app comes to the front: a page left open over night is the new day's
  const today = getTodayString();
  const [openedOn] = useState(today);
  const [showAddModal, setShowAddModal] = useState(false);

  // Server reads (React Query). B1 (owner ruling 10-08 23:5x): check-ins are
  // the client's own basic function, open to every client with or without a
  // package, so the read never waits on the entitlement check.
  const habitsQ = useHabits();
  const logsQ = useHabitLogs(today);

  // Server writes
  const logHabit = useLogHabit();
  const createHabit = useCreateHabit();
  const createHabitInFlight = useRef(false);
  const deleteHabit = useDeleteHabit();
  const saveCheckIn = useSaveCheckIn();
  const checkInOnItsWay = useRef(false); // from the tap on, before the button can show it: a second quick tap sends nothing
  const firstName = (useCurrentUser()?.firstName ?? '').trim() || 'there';
  // Roman is locked for a client with no coach (the app's Roman lock test), so no streak line for them (OPERATOR RULING 6325497927).
  const romanLocked = useClientNeedsCoach();
  const romanStreakOn = featureFlags.romanChat && featureFlags.romanStreakBackendLive && !romanLocked;

  // CHECKIN-FINISH-M: only what the client changed since the last save. The rest of the page is today's row as it is saved,
  // so nothing is there that nobody chose, and neither a later read nor a new day takes a change away.
  const [changes, setChanges] = useState<CheckInAnswers>({});
  /** The day on which Save was tapped with nothing to save: the page says so until the first answer. */
  const [askedOn, setAskedOn] = useState<string | null>(null);
  // CHECKIN-KEPT-M: the same for the coach's own questions, in the check-in they are for. While there are any, a page opened
  // from Home stays with that check-in, also when the coach sends a newer one.
  const [own, setOwn] = useState<{ ask: string; typed: Record<string, OwnValue> } | null>(null);
  const [insisted, setInsisted] = useState<{ id: string; times: number } | null>(null);
  const askQ = useCheckInAsk(ask ?? own?.ask, today, !romanLocked);
  // From Home, once the answers of a check-in stand on the page, just saved or from before, the page stays with that one for the
  // day, and longer while an answer to it waits. `id` null: the day was saved with nothing asked. `day` holds the answers.
  const [held, setHeld] = useState<{ id: string | null; day: string; on: string } | null>(null);
  const holds = held && (held.on === today || own?.ask === held.id) ? held : null;
  // From Home a check-in that another day holds, by the read or by a save of this page, is over, unless an answer to it waits here.
  const over = askQ.data?.date ?? (askQ.data?.id === held?.id ? held?.day : undefined);
  const got = (!ask && !own && over && over !== today ? null : askQ.data) ?? null;
  /** The day this page reads and saves: the one that holds the answers already, else today. */
  const day = holds?.day ?? got?.date ?? today;
  const todayCheckInQ = useTodayCheckIn(day);
  const qc = useQueryClient();
  const [checkInToast, setCheckInToast] = useState(false);
  const [lastCheckInDate, setLastCheckInDate] = useState<string | null>(null);

  // Add-habit modal form
  const [newName, setNewName] = useState('');
  const [newTarget, setNewTarget] = useState('1');
  const [newUnit, setNewUnit] = useState('times');

  useEffect(() => {
    const row = todayCheckInQ.data as { date?: string } | null | undefined;
    if (row?.date) setLastCheckInDate(String(row.date).slice(0, 10));
  }, [todayCheckInQ.data]);

  // Build the per-habit view model from three independent queries.
  // Server rows may carry extra cosmetic fields the ApiHabit type does not yet
  // model. Read them through Record indexing rather than any-typing the row.
  const allHabits = (habitsQ.data || []).map((row) => {
    const h = row as ApiHabit & Partial<{ icon: string; color: string; frequency: string; target_count: number; target_value: number; unit: string; emoji: string }>;
    return {
      id: h.id,
      name: h.name,
      icon: h.icon || h.emoji || 'checkmark-circle',
      color: h.color || sc.accent,
      frequency: h.frequency || 'daily',
      targetCount: h.target_count || h.target_value || 1,
      unit: h.unit || 'times',
    };
  });
  const logsMap = new Map<string, { completed: boolean; count: number }>(
    (logsQ.data || []).map((row) => {
      const l = row as ApiHabitLog & Partial<{ habitId: string; count: number }>;
      return [
        l.habit_id || l.habitId || '',
        { completed: l.completed ?? false, count: l.value ?? l.count ?? 0 },
      ] as [string, { completed: boolean; count: number }];
    }),
  );
  const weekStart = getLocalWeekStart();
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const todayIndex = weekDates.indexOf(today);
  const habits: HabitView[] = allHabits.map((h, index) => ({
    ...h,
    log: logsMap.get(h.id) || null,
    runDays: 0,
    weekDots: weekDates.map((date) =>
      date === today
        ? (logsMap.get(h.id)?.completed ?? false)
        : (habitsQ.data?.[index].logs?.some((log) => log.completed && log.date.slice(0, 10) === date) ?? false),
    ),
  }));

  const refreshing =
    habitsQ.isRefetching || logsQ.isRefetching || todayCheckInQ.isRefetching;

  const onRefresh = () => {
    habitsQ.refetch();
    logsQ.refetch();
    todayCheckInQ.refetch();
    if (!romanLocked) void askQ.refetch();
  };

  // A confirmed save for today stands on the POST reply alone, so a day re-read that fails or is still on its way
  // cannot hide the saved state or the milestone (S-842-1).
  const savedReply = saveCheckIn.isSuccess && saveCheckIn.variables?.date === day ? saveCheckIn.data : undefined;
  const todayRow = (todayCheckInQ.data ?? savedReply ?? null) as { coach_reviewed_at?: string | null } | null;
  // Else it is with the one answered today, and an open one takes its place only if the coach sent that later.
  const stands = ask ? undefined : holds ? holds.id : own ? own.ask : answeredLast(todayRow);
  const compare = !holds && !!stands && !!got;
  const standsQ = useCheckInAsk(compare ? stands : '', today, compare);
  // The check-in the form stood with last. Until the two are compared the form stays with it, and never goes back to loading.
  const stood = useRef<string | null | undefined>(undefined);
  const newer = compare && (standsQ.first ? got.id === stood.current : standsQ.data?.id === stands && Number(got.sentAt) > Number(standsQ.data.sentAt));
  const read = stands === undefined || got?.id === stands || newer ? got : null;
  const asked = askOnPage(read, todayRow, day, stands);
  /** One check-in of the coach that nobody answered yet is not saved, whatever the day holds already. */
  const checkInSaved = todayRow != null && !(asked && !asked.date && (ask || asked.own.length));
  // ED.6 — coach's most-recent review of today's check-in (ISO or null). Read
  // straight off the check-in row the backend already returns; null while no
  // coach review exists OR the backend FEATURE_ROMAN_COACH_REVIEWED_AT flag is
  // OFF (the column stays NULL), so the pill stays hidden.
  const coachReviewedAt = todayRow?.coach_reviewed_at ?? null;

  const saved = savedAnswers(todayRow);
  // Opened from the chat, only those of the daily four that the coach picked; one the client changed before that was known stays.
  const picked: readonly string[] = ask && asked && (asked.own.length || asked.ask.length) ? asked.ask : DAILY_ASKS;
  const asks = (what: DailyAsk) => picked.includes(what) || ANSWER[what] in changes;
  const answers: CheckInAnswers = Object.fromEntries(DAILY_ASKS.filter(asks).map((what) => [ANSWER[what], { ...saved, ...changes }[ANSWER[what]]]));
  // A line of nothing is no line; only over a saved one is it something to save: it takes that line away.
  const checkIn = buildCheckInPayload({ ...answers, date: day, notes: answers.notes?.trim() || saved.notes ? answers.notes : undefined });
  const typed = own && own.ask === asked?.id ? own.typed : {};
  /** The coach's own questions whose answer the client changed; a value that is undefined is no number yet. */
  const changedOwn = (asked?.own ?? []).filter((q) => q.id in typed).map((q) => ({ id: q.id, before: q.value, value: ownValue(q.kind, typed[q.id]) })).filter((q) => q.value !== q.before);
  // As the day turns, an own answer that was put back as it was saved waits no longer.
  const [late, setLate] = useState(false);
  useEffect(() => { const id = setTimeout(() => setLate(true), 3); return () => clearTimeout(id); }, []);
  const [turned, setTurned] = useState(today);
  if (turned !== today) { setTurned(today); if (!changedOwn.length) setOwn(null); }
  const nothingToSave = Object.keys(checkIn).length === 1 && !changedOwn.length && !asked?.own.some((q) => q.value !== null);
  const standing: Record<string, unknown> = buildCheckInPayload({ ...saved, date: day });
  const dirty = changedOwn.length > 0 || Object.entries(checkIn).some(([key, value]) => value !== standing[key]);
  useEffect(() => { unsaved.current = dirty; });
  const change = (next: (now: CheckInAnswers) => CheckInAnswers) => {
    setAskedOn(null);
    // A tap that lands as the day turns is the new day's answer: yesterday's row is not what it is held against.
    const row = getTodayString() === today ? saved : {};
    setChanges((mine) => ({ ...mine, ...next({ ...row, ...mine }) }));
  };
  const changeOwn = (id: string, value: OwnValue) => {
    if (!asked) return;
    setAskedOn(null);
    setInsisted(null);
    setOwn((mine) => ({ ask: asked.id, typed: { ...(mine?.ask === asked.id ? mine.typed : null), [id]: value } }));
  };
  // Nothing goes from under the finger: only the first read keeps the form back, and a failed one hides no unsaved answer.
  const waiting = ((stood.current === undefined && (askQ.first || standsQ.first)) || todayCheckInQ.isLoading || late) && today === openedOn;
  useEffect(() => { if (!waiting) stood.current = asked?.id ?? null; });
  const unread = todayCheckInQ.isError && todayCheckInQ.data === undefined && !Object.keys(changes).length && !own;
  /** The questions did not load. Never said over questions that stand there with their answers. */
  const unasked = !romanLocked && askQ.data === undefined && !asked?.own.length;
  if (!ask && !holds && !waiting && !standsQ.first && !unasked && asked?.date === today) setHeld({ id: asked.id, day: today, on: today });
  const dailyAlone = waiting ? !ask : !asked?.own.length && DAILY_ASKS.every((what) => picked.includes(what));
  // ROMAN-EXTRAS-M (#161-2 op 1): the server's check-in streak, from the save reply or today's row. On the day it
  // reaches 3, 7 or 30, Roman's line takes the place of "Check-in saved" (coached clients only).
  const milestone = romanStreakOn && checkInSaved && day === today
    ? streakMilestone(savedReply) ?? streakMilestone(todayCheckInQ.data)
    : null;

  const handleToggle = (habit: HabitView) => {
    const newCompleted = !habit.log?.completed;
    logHabit.mutate(
      {
        id: habit.id,
        date: today,
        completed: newCompleted,
        value: newCompleted ? habit.targetCount || 1 : 0,
      },
      {
        onSuccess: () => {
          if (newCompleted) onSaved?.();
        },
        onError: (err) => {
          Alert.alert("Couldn't update habit", errorMessage(err, 'The habit was not updated. Try again.'));
        },
      },
    );
  };

  const handleDelete = (habit: HabitView) => {
    Alert.alert(
      'Delete habit',
      `Remove ${habit.name}? Its history stays.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteHabit.mutate(habit.id, {
              onError: (err) => {
                Alert.alert("Couldn't delete habit", errorMessage(err, 'The habit was not deleted. Try again.'));
              },
            });
          },
        },
      ],
    );
  };

  const handleAddHabit = () => {
    if (createHabitInFlight.current || !newName.trim()) return;
    createHabitInFlight.current = true;
    createHabit.mutate(
      {
        name: newName.trim(),
        category: 'custom',
        target_value: parseInt(newTarget) || 1,
        unit: newUnit || 'times',
      },
      {
        onSuccess: () => {
          setShowAddModal(false);
          setNewName('');
          setNewTarget('1');
          setNewUnit('times');
        },
        onError: (err) => {
          Alert.alert("Couldn't create habit", errorMessage(err, 'The habit was not created. Try again.'));
        },
        onSettled: () => {
          createHabitInFlight.current = false;
        },
      },
    );
  };

  const handleSaveCheckIn = () => {
    if (checkInOnItsWay.current) return;
    if (nothingToSave) {
      setAskedOn(today);
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(CHOOSE_FIRST); // Android reads the live line
      return;
    }
    const wrong = changedOwn.find((q) => q.value === undefined);
    if (wrong) {
      setInsisted((before) => ({ id: wrong.id, times: (before?.times ?? 0) + 1 }));
      return;
    }
    // Which check-in of the coach this answers, and only the own answers that changed. None while it was not read: the day
    // that holds its answers is not known then. One that was answered from the chat today goes along only with a new answer.
    const answered = asked && (read || changedOwn.length) ? { id: asked.id, own: changedOwn.map(({ id, value }) => ({ id, value: value ?? null })) } : undefined;
    // Only fields POST /check-ins accepts: sending sleep_quality / stress
    // made every save fail with a 400 and the coach never got a check-in.
    checkInOnItsWay.current = true;
    saveCheckIn.mutate(
      { ...checkIn, ...(answered && { ask: answered }) },
      {
        onSuccess: (reply) => {
          // The answer is the row as it stands now; what changed while it was on its way is not in it and stays.
          qc.setQueryData(['check-ins', 'day', day], reply);
          setChanges((mine) => Object.fromEntries(Object.entries(mine).filter(([key, value]) => value !== changes[key as keyof CheckInAnswers])));
          setOwn((mine) => {
            const rest = Object.entries(mine?.typed ?? {}).filter(([id, value]) => value !== typed[id]);
            return mine && rest.length ? { ask: mine.ask, typed: Object.fromEntries(rest) } : null;
          });
          if (!ask && !unasked) setHeld({ id: asked?.id ?? null, day, on: today });
          setLastCheckInDate(day);
          if (romanStreakOn && streakMilestone(reply)) void HapticService.success();
          setCheckInToast(true);
          setTimeout(() => setCheckInToast(false), 2200);
        },
        onSettled: () => { checkInOnItsWay.current = false; },
      },
    );
  };

  const completedCount = habits.filter((h) => h.log?.completed).length;
  const dateLabel = new Date(today + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const tabButton = (mode: TabMode, label: string) => {
    const on = tab === mode;
    return (
      <HapticPressable
        intent="light"
        disableAnimation
        style={({ pressed }) => [styles.tab, on && styles.tabActive, pressed && styles.pressed]}
        onPress={() => onTab?.(mode)}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        testID={`habits-tab-${mode}`}
      >
        <Text style={on ? styles.tabLabelActive : styles.tabLabel}>{label}</Text>
      </HapticPressable>
    );
  };

  const addSheet = (
    <AddHabitSheet
      visible={showAddModal}
      onClose={() => setShowAddModal(false)}
      newName={newName}
      setNewName={setNewName}
      newTarget={newTarget}
      setNewTarget={setNewTarget}
      newUnit={newUnit}
      setNewUnit={setNewUnit}
      onAdd={handleAddHabit}
      isSaving={createHabit.isPending}
      sc={sc}
      styles={styles}
    />
  );

  // HB-B1: concept B, the ring, behind habitsRing (off: the list below). Check-in stays today's tab.
  if (featureFlags.habitsRing && tab === 'habits') {
    return (
      <>
        <HabitsRing
          habits={habitsQ.data}
          loading={habitsQ.isLoading}
          failed={habitsQ.isError}
          refreshing={refreshing}
          onRefresh={onRefresh}
          onAdd={() => setShowAddModal(true)}
          onCheckIn={() => onTab?.('checkin')}
          onSaved={onSaved}
        />
        {addSheet}
      </>
    );
  }

  // CHECKIN-C-M: the check-in as the owner picked it (C8 C_checkin). Its own page, so its masthead can share the Habits tab's.
  if (tab === 'checkin') {
    return (
      <ProtectedScreen openToCoachless>
        <CheckInPage
          tabsOnBar={featureFlags.habitsRing}
          onHabits={() => { setAskedOn(null); setInsisted(null); onTab?.('habits'); }}
          sc={sc}
          justSaved={checkInToast}
          daily={dailyAlone}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={sc.textOnAccent} colors={[sc.accent]} />}
          footer={!waiting && !unread ? (
            <>
              {nothingToSave && askedOn === today ? (
                <Text style={[streakStyles.ask, { color: sc.textPrimary }]} maxFontSizeMultiplier={2} accessibilityLiveRegion="polite">{CHOOSE_FIRST}</Text>
              ) : null}
              <PrimaryButton
                label={checkInSaved ? 'Update check-in' : 'Save check-in'}
                onPress={handleSaveCheckIn}
                loading={saveCheckIn.isPending}
                testID="checkin-save"
              />
            </>
          ) : undefined}
        >
          {waiting ? (
            <CheckInLoading sc={sc} />
          ) : unread ? (
            <CheckInError
              message="Today's check-in did not load. Check your connection, then try again."
              onRetry={() => { void todayCheckInQ.refetch(); if (!romanLocked && !askQ.data) void askQ.refetch(); }}
              retrying={todayCheckInQ.isRefetching}
              sc={sc}
            />
          ) : (
            <>
              {milestone ? (
                <FadeInView duration={300} style={{ ...streakStyles.card, backgroundColor: sc.bgSurface }}>
                  <View style={streakStyles.row} accessibilityLiveRegion="polite" testID="checkin-streak">
                    <RomanAvatar crop={milestone === 3 ? 'neutral' : 'smile'} size={40} />
                    <Text style={[streakStyles.line, { color: sc.textPrimary }]}>
                      {romanStreak({ tier: milestone, firstName, mode: milestone === 3 ? 'default' : 'celebration' })}
                    </Text>
                  </View>
                </FadeInView>
              ) : checkInToast ? (
                <CheckInSaved live styles={styles} sc={sc}>Check-in saved</CheckInSaved>
              ) : checkInSaved ? (
                <CheckInSaved styles={styles} sc={sc}>{`Saved ${day === today ? 'for today' : shortDay(day)}. Change anything and update.`}</CheckInSaved>
              ) : null}
              {lastCheckInDate && lastCheckInDate !== day ? (
                <Text style={[styles.note, { marginBottom: 8 }]}>{`Last check-in ${shortDay(lastCheckInDate)}`}</Text>
              ) : null}

              {/* ED.6 — coach-is-watching micro-signal, gated by the mobile flag; it
                  renders only once a coach has reviewed today's check-in. */}
              {featureFlags.romanCompetencePill && checkInSaved && coachReviewedAt ? (
                <View style={styles.reviewed}>
                  <CompetencePill
                    reviewedAt={coachReviewedAt}
                    surface="checkIn"
                    placement="bottom"
                    testID="checkin-competence-pill"
                  />
                </View>
              ) : null}

              {unasked ? (
                <QuestionsNotLoaded onRetry={() => void askQ.refetch()} retrying={askQ.isFetching} sc={sc} />
              ) : null}
              {asked?.own.length ? <CoachQuestions own={asked.own} typed={typed} onChange={changeOwn} insisted={insisted} sc={sc} styles={styles} /> : null}
              <MoodEnergyPicker
                asks={asks}
                mood={answers.mood}
                setMood={(mood) => change((now) => (now.mood === mood ? {} : { mood }))}
                energy={answers.energy}
                setEnergy={(energy) => change((now) => (now.energy === energy ? {} : { energy }))}
                sleepHours={answers.sleepHours}
                setSleepHours={(next) => change((now) => ({ sleepHours: next(now.sleepHours) }))}
                notes={answers.notes ?? ''}
                setNotes={(notes) => change(() => ({ notes }))}
                sc={sc}
                styles={styles}
              />
            </>
          )}
        </CheckInPage>
      </ProtectedScreen>
    );
  }

  return (
    // Under the Home stack's back-only native header inside the tab bar: the
    // header owns the top inset and the tab bar the bottom (no paddingTop 60).
    <Screen
      edges={[]}
      scrollClearsKeyboard
      testID="habits-screen"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={sc.accent} colors={[sc.accent]} />
      }
    >
      <View style={styles.header}>
        <Overline>{dateLabel}</Overline>
        <Headline level="h1">Habits & check-in</Headline>
      </View>

      <View style={styles.tabRow} accessibilityRole="tablist">
        {tabButton('habits', 'Habits')}
        {tabButton('checkin', 'Daily check-in')}
      </View>

      {habitsQ.isLoading || logsQ.isLoading ? (
        <QuietLoading label="Loading habits" rows={3} testID="habits-loading" />
      ) : habitsQ.isError || logsQ.isError ? (
        <QuietError
          layout="inline"
          message="Habits did not load. Check your connection, then try again."
          onRetry={onRefresh}
          retrying={refreshing}
          testID="habits-error"
        />
      ) : habits.length === 0 ? (
        <QuietSection style={{ borderTopWidth: 0 }}>
          <Overline>Today</Overline>
          <Text style={styles.narrative}>No habits yet.</Text>
          <Lede size="small">Add a daily habit to start tracking it here.</Lede>
        </QuietSection>
      ) : (
        <>
          <QuietSection style={{ borderTopWidth: 0, marginBottom: 8 }}>
            <Overline>Today</Overline>
            <Text style={styles.narrative} testID="habits-summary">
              {habitsSummary(completedCount, habits.length)}
            </Text>
            <Lede size="small">Tap a habit to mark it done. Hold it to delete.</Lede>
          </QuietSection>
          <Overline>This week</Overline>
          {habits.map((habit) => (
            <HabitCard
              key={habit.id}
              habit={habit}
              onToggle={handleToggle}
              onLongPress={handleDelete}
              todayIndex={todayIndex}
              sc={sc}
              styles={styles}
            />
          ))}
        </>
      )}

      <TextLink
        label="Add habit"
        tone="accent"
        underline={false}
        align="start"
        onPress={() => setShowAddModal(true)}
        accessibilityHint="Opens the new habit sheet"
        style={styles.addLink}
        testID="habits-add"
      />
      {addSheet}
    </Screen>
  );
}

const shortDay = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/** The milestone on a check-in row or save reply (`streak: { days, milestone }`), or null. */
function streakMilestone(row: unknown): RomanStreakTier | null {
  const m = (row as { streak?: { milestone?: unknown } | null } | null | undefined)?.streak?.milestone;
  return m === 3 || m === 7 || m === 30 ? m : null;
}

const streakStyles = StyleSheet.create({
  // A leaf wash over the surface colour (the Style A boards' streak card), with a leaf edge.
  card: { marginBottom: 16, borderRadius: radius.card, borderWidth: 1, borderColor: `${forestPop.leaf}66`, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: `${forestPop.leaf}24` },
  line: { flex: 1, fontFamily: 'CormorantGaramond_400Regular', fontSize: 21, lineHeight: 27 },
  ask: { ...typography.bodySmall, textAlign: 'center' },
});
