import { useCallback, useEffect, useRef, useState } from 'react';
import { coachApi } from '../../../services/api';
import { commandCenterApi } from '../../../services/commandCenterApi';
import { useCoachStore } from '../../../store/coachStore';
import { errorMessage } from '../../../types/common';
import { loadFailureMessage } from '../../../ui/states/QuietStates';
import { bucketDateLocal, getTodayString } from '../../../utils/date';
import { notKnownInEntries, type NotKnown } from '../../../utils/log/notKnown';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import type { ClientProfile, FoodLog, WeightLog } from '../../../types';
import { answeredAsks } from '../../client/habits/checkInPayload';
import {
  type CheckInDraftFields,
  type TimelineEvent,
  type WeekSummary,
  type WorkoutSession,
} from './types';
import type { OpenSafetyAlert } from './SafetyAlertCard';
import { kcalText } from './thisWeek';
import { mapCoachWorkoutSessions, newestWorkoutsFirst, workoutTimelineSubtitle, type CoachSessionRow } from '../../../utils/workout/workoutLogging';
import { calendarDay, dayStart, instantDay, workoutDay } from '../../../utils/workout/workoutDay';
import { setVolume } from '../../../utils/workout/exerciseUnit';

/** A workout's place on the timeline: when it was stored, or its recorded day when it synced on a later day. */
function recordedAt(s: { date?: string; created_at?: string }): string {
  const day = workoutDay(s);
  if (s.created_at && instantDay(s.created_at) === day) return s.created_at;
  return dayStart(day)?.toISOString() ?? s.created_at ?? s.date ?? '';
}

const openAlertOf = (data: { error?: unknown; open_safety_alert?: OpenSafetyAlert | null }) =>
  (data.error ? null : data.open_safety_alert ?? null);

/** What the last read of the file brought: `none` is no answer (or the server refused), `old` the answer of before. */
export type FileAnswer = 'none' | 'read' | 'old';

export function useClientDetailData(clientId: string, colors: ThemeColors, coachId?: string) {
  const [profile, setProfile] = useState<(ClientProfile & { name?: string }) | null>(null);
  const [answer, setAnswer] = useState<FileAnswer>('none');
  const [foodLogs, setFoodLogs] = useState<FoodLog[]>([]);
  const [totals, setTotals] = useState<{ calories: number; protein: number; carbs: number; fat: number; notKnown?: NotKnown | null }>({ calories: 0, protein: 0, carbs: 0, fat: 0 });
  const [weightLogs, setWeightLogs] = useState<WeightLog[]>([]);
  const [workoutSessions, setWorkoutSessions] = useState<WorkoutSession[]>([]);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [weekSummaries, setWeekSummaries] = useState<WeekSummary[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(true);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [weeklyLoading, setWeeklyLoading] = useState(true);
  const [weeklyError, setWeeklyError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Mirror `refreshing` into a ref so loadData can read the latest value
  // without listing it as a useCallback dep. Including it in deps re-identifies
  // loadData on every pull-to-refresh tick, which refires the screen's
  // [clientId, loadData] effect and produces 2–3x duplicate fetches.
  const refreshingRef = useRef(refreshing);
  useEffect(() => {
    refreshingRef.current = refreshing;
  }, [refreshing]);
  const [isArchived, setIsArchived] = useState<boolean | null>(null);
  const [archiveStatusError, setArchiveStatusError] = useState<string | null>(null);
  // SAFETY-CARD: the summary's open Roman safety alert (b#1075), sent only to the client's current coach. Each
  // write names its client and only the routed client's shows, and a late read or Dismiss for a client the file
  // no longer shows changes nothing (Sol B1), so one client's alert never shows on another's file.
  const [safety, setSafety] = useState<{ clientId: string; alert: OpenSafetyAlert | null } | null>(null);
  const safetyAlert = safety?.clientId === clientId ? safety.alert : null;
  const shownClient = useRef<string | null>(clientId);
  useEffect(() => {
    shownClient.current = clientId;
    return () => { shownClient.current = null; }; // CLIENTFILE-FIX: a file gone (keyed per client) shows no one
  }, [clientId]);
  const loadArchiveStatus = useCallback(async (refresh = false) => {
    setArchiveStatusError(null);
    const roster = useCoachStore.getState();
    if (coachId && (refresh || !roster.clients.some((client) => client.id === clientId))) {
      await roster.loadClients(coachId, 'all', { silent: true });
      if (useCoachStore.getState().loadError) {
        setArchiveStatusError('Client archive status could not load. Pull down to try again.');
        return;
      }
    }
    const client = useCoachStore.getState().clients.find((row) => row.id === clientId);
    setIsArchived(client ? client.status === 'archived' : null);
    if (!client && coachId) {
      setArchiveStatusError('Client archive status could not load. Pull down to try again.');
    }
  }, [clientId, coachId]);
  useEffect(() => {
    setIsArchived(null);
    void loadArchiveStatus();
  }, [loadArchiveStatus]);

  // `quiet` (the coach comes back to the file): no loading page, and what stands stays until the answer, also when none comes.
  const load = useCallback(async (quiet: boolean) => {
    try {
      if (!quiet && !refreshingRef.current) setIsLoading(true);
      if (!quiet) setLoadError(null);
      const today = getTodayString();

      const res = await coachApi.getClientSummary(clientId, today);
      const data = res.data;
      if (shownClient.current === clientId) setSafety({ clientId, alert: openAlertOf(data) });
      setAnswer(data.error ? 'none' : 'read');
      if (data.error) return;
      // Set profile
      setProfile(data.profile ? {
        ...data.profile,
        name: data.client_name,
      } : null);

      // Set food logs (map API response to expected shape)
      type Entry = {
        id: string;
        food_item?: { name?: string; calories?: number; protein_g?: number; carbs_g?: number | null; fat_g?: number | null };
        quantity_multiplier?: number;
        meal_type?: string;
      };
      const logs = ((data.today?.entries as Entry[] | undefined) || []).map((e) => ({
        id: e.id,
        foodName: e.food_item?.name || '',
        calories: Math.round((e.food_item?.calories || 0) * (e.quantity_multiplier || 1)),
        protein: Math.round((e.food_item?.protein_g || 0) * (e.quantity_multiplier || 1)),
        carbs: Math.round((e.food_item?.carbs_g || 0) * (e.quantity_multiplier || 1)),
        fat: Math.round((e.food_item?.fat_g || 0) * (e.quantity_multiplier || 1)),
        mealType: e.meal_type,
        date: today,
      }));
      // Display-only projection — the full FoodLog shape (userId, coachId,
      // etc.) is not needed by ClientDetailScreen's read-only meal list.
      setFoodLogs(logs as unknown as FoodLog[]);

      // Set totals
      setTotals({
        calories: data.today?.total_calories || 0,
        protein: data.today?.total_protein_g || 0,
        carbs: data.today?.total_carbs_g || 0,
        fat: data.today?.total_fat_g || 0,
        notKnown: notKnownInEntries(data.today?.entries as Entry[] | undefined),
      });

      // Weight logs. The server orders them by day alone: in the order they were entered here, so of two weigh-ins on one
      // day the later one is the newest where Summary and Progress sort by day.
      type WeightRow = { id: string; weight_lbs: number; date: string | number; logged_at?: string; notes?: string };
      const rows = [...((data.weight_logs as WeightRow[] | undefined) || [])].sort((a, b) => (a.logged_at ?? '').localeCompare(b.logged_at ?? ''));
      const weights = rows.map((w) => ({
        id: w.id,
        weight: w.weight_lbs,
        unit: 'lbs',
        date: typeof w.date === 'string' ? w.date.slice(0, 10) : bucketDateLocal(new Date(w.date)),
        notes: w.notes || '',
      }));
      setWeightLogs(weights as unknown as WeightLog[]);

      // Workout sessions. The server sends WorkoutSession rows
      // (workout_name, created_at, duration_minutes, exercises[] with
      // weight_per_set / reps_per_set). The mapping used to read name /
      // completed_at / sets_data, which do not exist, so the coach saw every
      // client workout as "Workout", "In progress", 0/0 sets and 0 lbs.
      setWorkoutSessions(
        mapCoachWorkoutSessions(data.recent_workouts, data.recent_assignments) as unknown as WorkoutSession[],
      );

    } catch (err) {
      // If we have no profile yet, expose the failure so the screen can render
      // an explicit error/retry block instead of leaving the user staring at
      // the skeleton header forever.
      console.error('ClientDetailScreen: load failed', err);
      const refused = [403, 404].includes((err as { response?: { status?: number } } | null)?.response?.status ?? 0);
      setAnswer((before) => (refused || before === 'none' ? 'none' : 'old'));
      if (!quiet) setLoadError(errorMessage(err, 'Could not load this client. Please try again.'));
    } finally {
      if (!quiet) setIsLoading(false);
    }
  }, [clientId]);
  const loadData = useCallback(() => load(false), [load]);
  const readAgain = useCallback(() => load(true), [load]);

  const loadTimeline = useCallback(async (selectedDays: 7 | 30 | 90) => {
    setTimelineLoading(true);
    setTimelineError(null);
    try {
      const res = await coachApi.getClientTimeline(clientId, selectedDays);
      const data = res.data;
      if (data.error) throw new Error('Timeline unavailable');

      // COACH-DAY-ORDER-M: the server's timeline order (b#1213). Every event sits on a
      // calendar day, newest day first; inside one day meals, workouts, weights,
      // check-ins, each in its own list's order. Times never pick the place: a meal has
      // only its day, so a workout done that day sits under the meals, saved late or not.
      const placed: Array<{ day: string; rank: number; at: number; event: TimelineEvent }> = [];
      const add = (day: string, rank: number, event: TimelineEvent) => {
        placed.push({ day, rank, at: placed.length, event });
      };

      // Food events grouped by date
      const mealsByDate = new Map<string, { kinds: Set<string>; totalCals: number }>();
      for (const meal of (data.meals || [])) {
        const dateStr = (meal.date || meal.logged_at || '').slice(0, 10);
        if (!dateStr) continue;
        // A row is one food: a breakfast of three foods is one meal. A row without its meal counts by itself.
        const existing = mealsByDate.get(dateStr) || { kinds: new Set<string>(), totalCals: 0 };
        existing.kinds.add(meal.meal_type || meal.id);
        existing.totalCals += (meal.food_item?.calories || 0) * (meal.quantity_multiplier || 1);
        mealsByDate.set(dateStr, existing);
      }
      for (const [dateStr, info] of mealsByDate) {
        add(dateStr, 0, {
          id: `food_${dateStr}`,
          type: 'food',
          title: info.kinds.size === 1 ? '1 meal logged' : `${info.kinds.size} meals logged`,
          subtitle: `${kcalText(Math.round(info.totalCals))} kcal total`,
          date: dateStr + 'T12:00:00',
          icon: 'restaurant',
          iconColor: colors.primary,
        });
      }

      // Weight events
      for (const w of (data.weights || [])) {
        const dateStr = (w.date || '').slice(0, 10);
        add(dateStr, 2, {
          id: `weight_${w.id}`,
          type: 'weight',
          title: `Weight: ${w.weight_lbs} lbs`,
          subtitle: w.notes || 'Weight logged',
          date: dateStr + 'T08:00:00',
          icon: 'scale',
          iconColor: colors.info,
        });
      }

      // Workout events
      // Day, then save time, then id, newest first (newestWorkoutsFirst).
      for (const s of newestWorkoutsFirst((data.workouts || []) as CoachSessionRow[])) {
        add(workoutDay(s), 1, {
          id: `workout_${s.id}`,
          type: 'workout',
          // WorkoutSession rows carry workout_name (no name / completed_at).
          title: s.workout_name || s.name || 'Workout',
          // FU-WORKLOG2-126: what was done, not "Logged" on every row.
          subtitle: workoutTimelineSubtitle(s),
          date: recordedAt(s),
          icon: 'barbell',
          iconColor: colors.primaryDark, // Round 3: hex → token (workout event icon)
        });
      }

      // Check-in events
      for (const c of (data.checkIns || [])) {
        add(String(c.date || '').slice(0, 10), 3, {
          id: `checkin_${c.id}`,
          type: 'checkin',
          title: 'Check-in',
          // CheckIn rows carry `mood` (1-5, optional) and an ISO `date`
          // ("YYYY-MM-DDT00:00:00.000Z"): `mood_rating` read undefined and
          // appending a time to the ISO string made an Invalid Date.
          subtitle: checkInSubtitle(c),
          date: String(c.date || '').slice(0, 10) + 'T09:00:00',
          icon: 'chatbubble-ellipses',
          iconColor: colors.primary,
          checkIn: {
            id: String(c.id),
            coachId: typeof c.coach_id === 'string' ? c.coach_id : null,
            reviewed: c.reviewed_by_coach === true,
          },
          checkInDraft: checkInDraftFields(c),
        });
      }

      placed.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.rank - b.rank || a.at - b.at));
      setTimeline(placed.map((p) => p.event));
    } catch (err) {
      console.error('ClientDetailScreen: loadTimeline failed', err);
      setTimelineError(loadFailureMessage(err, 'Timeline'));
    } finally {
      setTimelineLoading(false);
    }
  }, [clientId, colors]);

  // Coach marks one check-in reviewed. The Timeline row flips to "Reviewed"
  // and the Clients list "N to review" count drops on its next load.
  const markCheckInReviewed = useCallback(async (checkInId: string) => {
    await coachApi.markCheckInReviewed(clientId, checkInId);
    setTimeline((prev) =>
      prev.map((e) =>
        e.checkIn && e.checkIn.id === checkInId
          ? { ...e, checkIn: { ...e.checkIn, reviewed: true } }
          : e,
      ),
    );
  }, [clientId]);

  // ── Weekly Summary ────────────────────────────────────────────────────────────
  const weeklyRead = useRef(0);
  const loadWeeklySummaries = useCallback(async (selectedDays: 7 | 30 | 90) => {
    const read = ++weeklyRead.current;
    // A long read that other days, or the way out of the file, have overtaken changes nothing.
    const overtaken = () => read !== weeklyRead.current || shownClient.current !== clientId;
    setWeeklyLoading(true);
    setWeeklyError(null);
    try {
      // Use the backend API to get timeline data for the selected period
      const res = await coachApi.getClientTimeline(clientId, selectedDays);
      const data = res.data;

      if (data.error) throw new Error('Weekly summary unavailable');

      const { workouts, weights } = data;
      const foodShared = data.consent?.food_macros !== false;
      // One answer holds the newest 100 foods: read on to the last one, or an older week would stand there as one without food.
      type Meal = { id: string; date?: string; logged_at?: string; quantity_multiplier?: number; food_item?: { calories?: number; protein_g?: number } };
      const meals = new Map<string, Meal>();
      let page: Meal[] = data.meals ?? [];
      for (;;) {
        const before = meals.size;
        for (const meal of page) meals.set(meal.id, meal);
        if (page.length < 100 || meals.size === before) break;
        const next = await coachApi.getClientTimeline(clientId, selectedDays, page[page.length - 1].id);
        if (overtaken()) return;
        if (next.data.error) throw new Error('Weekly summary unavailable');
        page = next.data.meals ?? [];
      }

      // Helper: get Monday of the week for a given date string
      const getMondayOf = (dateStr: string): string => {
        const d = new Date(dateStr + 'T00:00:00');
        const day = d.getDay();
        const diff = day === 0 ? -6 : 1 - day;
        d.setDate(d.getDate() + diff);
        return bucketDateLocal(d);
      };

      const getSundayOf = (mondayStr: string): string => {
        const d = new Date(mondayStr + 'T00:00:00');
        d.setDate(d.getDate() + 6);
        return bucketDateLocal(d);
      };

      const formatWeekLabel = (startStr: string, endStr: string): string => {
        const start = new Date(startStr + 'T00:00:00');
        const end = new Date(endStr + 'T00:00:00');
        const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        return `${fmt(start)} – ${fmt(end)}`;
      };

      // Build a map of weekStart -> WeekSummary
      const weekMap = new Map<string, WeekSummary>();

      const ensureWeek = (dateStr: string): WeekSummary => {
        const monday = getMondayOf(dateStr);
        if (!weekMap.has(monday)) {
          const sunday = getSundayOf(monday);
          weekMap.set(monday, {
            weekStart: monday,
            weekEnd: sunday,
            weekLabel: formatWeekLabel(monday, sunday),
            foodLogged: false,
            foodShared,
            totalCalories: 0,
            totalProtein: 0,
            totalWeightMoved: 0,
            latestWeight: null,
            workoutCount: 0,
          });
        }
        return weekMap.get(monday)!;
      };

      // Aggregate food logs
      for (const meal of meals.values()) {
        const dateStr = (meal.date || meal.logged_at || '').slice(0, 10);
        if (!dateStr) continue;
        const week = ensureWeek(dateStr);
        const quantity = meal.quantity_multiplier ?? 1;
        week.foodLogged = true;
        week.totalCalories += (meal.food_item?.calories || 0) * quantity;
        week.totalProtein += (meal.food_item?.protein_g || 0) * quantity;
      }

      // Aggregate workout sessions
      if (Array.isArray(workouts)) {
        for (const session of workouts) {
          const dateStr = workoutDay(session);
          if (!dateStr) continue;
          const week = ensureWeek(dateStr);
          week.workoutCount += 1;
          // Saved workouts carry only recorded sets in these parallel arrays.
          if (Array.isArray(session.exercises)) {
            for (const ex of session.exercises) {
              const weights = ex.weight_per_set || [];
              const reps = ex.reps_per_set || [];
              for (let i = 0; i < weights.length; i++) {
                week.totalWeightMoved += setVolume(weights[i], reps[i], ex.asked_unit);
              }
            }
          }
        }
      }

      // Latest weight per week: of its newest day the one entered last. The server orders them newest first by day alone.
      if (Array.isArray(weights)) {
        const dayOf = new Map<WeekSummary, string>();
        for (const w of [...weights].reverse().sort((a, b) => (a.logged_at ?? '').localeCompare(b.logged_at ?? ''))) {
          const dateStr = (w.date || '').slice(0, 10);
          if (!dateStr) continue;
          const week = ensureWeek(dateStr);
          const weight = w.weight_lbs || w.weight;
          if (!weight || dateStr < (dayOf.get(week) ?? '')) continue;
          week.latestWeight = weight;
          dayOf.set(week, dateStr);
        }
      }

      // Sort weeks newest first
      const sorted = Array.from(weekMap.values()).sort(
        (a, b) => new Date(b.weekStart).getTime() - new Date(a.weekStart).getTime()
      );

      if (!overtaken()) setWeekSummaries(sorted);
    } catch (err) {
      if (overtaken()) return;
      console.error('ClientDetailScreen: loadWeeklySummaries failed', err);
      setWeeklyError(loadFailureMessage(err, 'Weekly summary'));
    } finally {
      if (!overtaken()) setWeeklyLoading(false);
    }
  }, [clientId]);

  /** Dismiss (the Actions queue's route, scoped to this coach); throws on failure. Then the next open alert, if any. */
  const dismissSafetyAlert = useCallback(async (alertId: string) => {
    await commandCenterApi.dismissAlert(alertId);
    if (shownClient.current !== clientId) return; // the file shows another client now
    setSafety((shown) => (shown?.alert?.alert_id === alertId ? { clientId, alert: null } : shown));
    coachApi.getClientSummary(clientId, getTodayString()).then((res) => {
      if (shownClient.current === clientId) setSafety({ clientId, alert: openAlertOf(res.data) });
    }, () => undefined);
  }, [clientId]);

  return {
    safetyAlert,
    dismissSafetyAlert,
    profile,
    answer,
    foodLogs,
    totals,
    weightLogs,
    workoutSessions,
    timeline,
    weekSummaries,
    timelineLoading,
    timelineError,
    weeklyLoading,
    weeklyError,
    isLoading,
    loadError,
    refreshing,
    isArchived,
    archiveStatusError,
    loadArchiveStatus,
    setIsArchived,
    setTimeline,
    setWeekSummaries,
    setRefreshing,
    loadData,
    readAgain,
    loadTimeline,
    loadWeeklySummaries,
    markCheckInReviewed,
  };
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** CHECKIN-KEPT-M: every answer to the coach's own questions a day holds, one check-in after the other. */
const ownAnswers = (row: unknown) => answeredAsks(row).flatMap(({ own }) => own);

/** CHECKIN-DRAFT-M: what Roman may reply to, as the server reads it (backend private-context.service.ts checkInSent). */
export function checkInDraftFields(c: Record<string, unknown>): CheckInDraftFields {
  const note = typeof c.notes === 'string' ? c.notes.trim() : '';
  const own = ownAnswers(c);
  // A check-in's date is a server calendar date (that day at UTC midnight): the one day rule reads it.
  return { day: calendarDay(c.date as string | null | undefined), note: note || null, mood: num(c.mood), energy: num(c.energy), sleepHours: num(c.sleep_hours), ...(own.length ? { own } : null) };
}

/**
 * What the client sent in one check-in, as the coach reads it: the note, then the scores under it (CHECKIN-BOTH-M). With neither,
 * how many of the coach's own questions the client answered (CHECKIN-KEPT-M; 0 and No are answers).
 */
export function checkInSubtitle(c: {
  notes?: string | null;
  mood?: number | null;
  energy?: number | null;
  sleep_hours?: number | null;
  answers?: unknown;
}): string {
  const parts: string[] = [];
  if (typeof c.mood === 'number') parts.push(`Mood ${c.mood}/5`);
  if (typeof c.energy === 'number') parts.push(`Energy ${c.energy}/5`);
  if (typeof c.sleep_hours === 'number') parts.push(`Sleep ${c.sleep_hours} h`);
  const answered = ownAnswers(c).filter(({ value }) => value !== null).length;
  const own = answered ? `Answered ${answered} ${answered === 1 ? 'question' : 'questions'}` : 'Check-in submitted';
  return [c.notes?.trim(), parts.join(' · ')].filter(Boolean).join('\n') || own;
}
