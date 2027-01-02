import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import type { ClientsStackParamList } from '../../../navigation/CoachNavigator';
import type { IoniconName } from '../../../types/common';
import type { OwnAnswer } from '../../client/habits/checkInPayload';
import type { NotDoneRow, Replaced } from '../../../utils/workout/notDone';
import type { SavedRun } from '../../../utils/run/runLog';
import type { SavedOwn } from '../../../utils/own/ownWorkout';

// ── Types ────────────────────────────────────────────────────────────────────
export interface SessionSet {
  reps: number;
  weight: number;
  completed: boolean;
}

export interface SessionExercise {
  exerciseId: string;
  exerciseName: string;
  name?: string;
  sets: SessionSet[];
  /** The client's note on this exercise ('' when none). */
  notes?: string;
  /** The sets the coach asked for, only when the client did fewer and all of those are in `sets`. */
  askedSets?: number;
  /** The exercise of the coach that this one was done in place of, only when it is known. */
  inPlaceOf?: Replaced;
  /** RUN-LOG-M: a run in a workout of several; its numbers stand in its note. */
  run?: boolean;
}

export interface WorkoutSession {
  id: string;
  routineName: string;
  startTime: string;
  endTime?: string;
  /** The day the workout counts on, YYYY-MM-DD (utils/workout/workoutDay). */
  day?: string;
  completed: boolean;
  exercises: string; // JSON array of SessionExercise
  /** The client's note on the whole workout ('' when none). */
  notes?: string;
  /** Minutes the client trained; null when not recorded. */
  durationMinutes?: number | null;
  /** How hard the client said the workout was, 1 to 10; null when not said. */
  howHard?: number | null;
  /** The client's note for the coach at the end of a coach's workout ('' when none). */
  coachNote?: string;
  /** What the coach assigned and the client did not do in full, in the plan's order; empty: all done; null: not known. */
  notDone?: NotDoneRow[] | null;
  /** RUN-LOG-M: the workout is one run of the client's own; null for every other. */
  run?: SavedRun | null;
  /** This coach's own line under the workout ('' when none). */
  comment?: string;
  /** OWN-WORKOUT-M: a workout the client put together; null for every other. */
  own?: SavedOwn | null;
}

export interface WeekSummary {
  weekStart: string;    // ISO date string (Monday)
  weekEnd: string;      // ISO date string (Sunday)
  weekLabel: string;    // e.g. "Mar 24 – Mar 30"
  /** False: no food was logged in this week, so its food numbers say nothing. */
  foodLogged?: boolean;
  /** False: the client does not share food, so nobody here knows whether any was logged. */
  foodShared?: boolean;
  totalCalories: number;
  totalProtein: number;
  totalWeightMoved: number;
  latestWeight: number | null;
  workoutCount: number;
}

export type Props = {
  navigation: NativeStackNavigationProp<ClientsStackParamList, 'ClientDetail'>;
  route: RouteProp<ClientsStackParamList, 'ClientDetail'>;
};

export type TabKey =
  // K1-OVERVIEW: This week, the Style C file's first tab (featureFlags.coachTabsV2).
  | 'week'
  | 'summary'
  | 'logs'
  | 'progress'
  | 'healthFitness'
  | 'workouts'
  | 'timeline'
  | 'weekly'
  // PR-HK-3b — coach Sleep & Recovery tab (added after 'healthFitness' from HK-3a).
  | 'sleepRecovery';

/**
 * CHECKIN-DRAFT-M: a check-in's day (YYYY-MM-DD), its note (trimmed, null when blank) and its scores, as the server drafts from them.
 * `own` (CHECKIN-KEPT-M): the coach's own questions with the client's answers, in the order they were asked; only for the coach to
 * read, Roman does not know them. Left out when nothing of the coach's own was asked.
 */
export interface CheckInDraftFields { day: string; note: string | null; mood: number | null; energy: number | null; sleepHours: number | null; own?: OwnAnswer[] }

export interface TimelineEvent {
  id: string;
  type: 'food' | 'weight' | 'workout' | 'fasting' | 'checkin';
  title: string;
  subtitle: string;
  date: string;
  icon: IoniconName;
  iconColor: string;
  /** Check-in rows only: what the coach needs to mark it reviewed. */
  checkIn?: { id: string; coachId: string | null; reviewed: boolean };
  /** CHECKIN-DRAFT-M, check-in rows only: what Roman may reply to and the reply sheet shows. */
  checkInDraft?: CheckInDraftFields;
}

export interface CoachMealEntry {
  id: string;
  foodName: string;
  mealType: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  loggedAt: string;
  originalQuantity?: number;
  originalUnit?: string;
}
