import { getDatabase } from './database';
import { generateId } from '../utils/date';
import { PICKER_ROWS, type PickerExercise } from '../utils/workout/exerciseSearch';

// ── Types ──────────────────────────────────────────────────────────────────

export type Exercise = PickerExercise;

export interface WorkoutRoutine {
  id: string;
  userId: string;
  coachId: string;
  name: string;
  exercises: string; // JSON array of RoutineExercise
  createdAt: string;
  updatedAt: string;
}

export interface RoutineExercise {
  exerciseId: string;
  exerciseName: string;
  sets: number;
  reps: number;
  restSec: number;
  /** The library item's id (catalog uuid) the saved routine keeps, if any. */
  catalogExerciseId?: string | null;
}

export interface WorkoutSession {
  id: string;
  userId: string;
  coachId: string;
  routineId?: string;
  routineName: string;
  startTime: string;
  endTime?: string;
  completed: boolean;
  exercises: string; // JSON array of SessionExercise
  notes?: string;
  createdAt: string;
}

export interface SessionExercise {
  exerciseId: string;
  exerciseName: string;
  sets: SessionSet[];
}

export interface SessionSet {
  reps: number;
  weight: number;
  completed: boolean;
}

export interface CoachGuideline {
  id: string;
  coachId: string;
  clientId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

// ── Init tables ────────────────────────────────────────────────────────────

export async function initWorkoutTables(): Promise<void> {
  const db = await getDatabase();
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS workout_routines (
      id TEXT PRIMARY KEY NOT NULL,
      userId TEXT NOT NULL,
      coachId TEXT NOT NULL,
      name TEXT NOT NULL,
      exercises TEXT NOT NULL DEFAULT '[]',
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workout_sessions (
      id TEXT PRIMARY KEY NOT NULL,
      userId TEXT NOT NULL,
      coachId TEXT NOT NULL,
      routineId TEXT,
      routineName TEXT NOT NULL,
      startTime TEXT NOT NULL,
      endTime TEXT,
      completed INTEGER NOT NULL DEFAULT 0,
      exercises TEXT NOT NULL DEFAULT '[]',
      notes TEXT,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coach_guidelines (
      id TEXT PRIMARY KEY NOT NULL,
      coachId TEXT NOT NULL,
      clientId TEXT NOT NULL,
      content TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exercise_logs (
      id TEXT PRIMARY KEY NOT NULL,
      userId TEXT NOT NULL,
      coachId TEXT NOT NULL,
      exerciseId TEXT NOT NULL,
      exerciseName TEXT NOT NULL,
      muscle TEXT NOT NULL,
      sets TEXT NOT NULL,
      totalVolume REAL NOT NULL DEFAULT 0,
      loggedAt TEXT NOT NULL,
      createdAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_workout_sessions_user ON workout_sessions(userId);
    CREATE INDEX IF NOT EXISTS idx_workout_routines_user ON workout_routines(userId);
    CREATE INDEX IF NOT EXISTS idx_coach_guidelines_client ON coach_guidelines(clientId);
    CREATE INDEX IF NOT EXISTS idx_exercise_logs_user ON exercise_logs(userId);
    CREATE INDEX IF NOT EXISTS idx_exercise_logs_date ON exercise_logs(loggedAt);
  `);
}

// ── Exercise queries ───────────────────────────────────────────────────────

/** Our own exercise list (EXERCISE-LIST-M): the rows are in the app, so this never fails and needs no connection. */
export async function getAllExercises(): Promise<Exercise[]> {
  return PICKER_ROWS;
}

// ── Routine CRUD ───────────────────────────────────────────────────────────

export async function getRoutines(userId: string): Promise<WorkoutRoutine[]> {
  const db = await getDatabase();
  return db.getAllAsync<WorkoutRoutine>(
    'SELECT * FROM workout_routines WHERE userId = ? ORDER BY updatedAt DESC',
    [userId]
  );
}

export async function createRoutine(
  userId: string,
  coachId: string,
  name: string,
  exercises: RoutineExercise[]
): Promise<string> {
  const db = await getDatabase();
  const id = 'routine_' + generateId();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO workout_routines (id, userId, coachId, name, exercises, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, coachId, name, JSON.stringify(exercises), now, now]
  );
  return id;
}

export async function updateRoutine(
  id: string,
  name: string,
  exercises: RoutineExercise[]
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.runAsync(
    'UPDATE workout_routines SET name = ?, exercises = ?, updatedAt = ? WHERE id = ?',
    [name, JSON.stringify(exercises), now, id]
  );
}

export async function deleteRoutine(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM workout_routines WHERE id = ?', [id]);
}

// ── Session CRUD ───────────────────────────────────────────────────────────

export async function getWorkoutSessions(userId: string, limit = 20): Promise<WorkoutSession[]> {
  const db = await getDatabase();
  return db.getAllAsync<WorkoutSession>(
    'SELECT * FROM workout_sessions WHERE userId = ? ORDER BY startTime DESC LIMIT ?',
    [userId, limit]
  );
}

export async function createWorkoutSession(params: {
  userId: string;
  coachId: string;
  routineId?: string;
  routineName: string;
  exercises: SessionExercise[];
}): Promise<string> {
  const db = await getDatabase();
  const id = 'ws_' + generateId();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO workout_sessions (id, userId, coachId, routineId, routineName, startTime, completed, exercises, createdAt) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [id, params.userId, params.coachId, params.routineId || null, params.routineName, now, JSON.stringify(params.exercises), now]
  );
  return id;
}

export async function completeWorkoutSession(id: string, exercises: SessionExercise[], notes?: string): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.runAsync(
    'UPDATE workout_sessions SET endTime = ?, completed = 1, exercises = ?, notes = ? WHERE id = ?',
    [now, JSON.stringify(exercises), notes || null, id]
  );
}

// ── Coach Guidelines ───────────────────────────────────────────────────────

export async function getCoachGuidelines(clientId: string): Promise<CoachGuideline | null> {
  const db = await getDatabase();
  return db.getFirstAsync<CoachGuideline>(
    'SELECT * FROM coach_guidelines WHERE clientId = ? ORDER BY updatedAt DESC LIMIT 1',
    [clientId]
  );
}

export async function saveCoachGuideline(coachId: string, clientId: string, content: string): Promise<void> {
  const db = await getDatabase();
  const existing = await getCoachGuidelines(clientId);
  const now = new Date().toISOString();
  if (existing) {
    await db.runAsync(
      'UPDATE coach_guidelines SET content = ?, updatedAt = ? WHERE id = ?',
      [content, now, existing.id]
    );
  } else {
    const id = 'cg_' + generateId();
    await db.runAsync(
      'INSERT INTO coach_guidelines (id, coachId, clientId, content, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
      [id, coachId, clientId, content, now, now]
    );
  }
}

// ── Exercise Log CRUD ──────────────────────────────────────────────────────

export interface ExerciseLogSet {
  setNumber: number;
  weight: number;
  reps: number;
  volume: number;
}

export interface ExerciseLog {
  id: string;
  userId: string;
  coachId: string;
  exerciseId: string;
  exerciseName: string;
  muscle: string;
  sets: string; // JSON array of ExerciseLogSet
  totalVolume: number;
  loggedAt: string;
  createdAt: string;
}

export async function logExerciseWithVolume(params: {
  userId: string;
  coachId: string;
  exerciseId: string;
  exerciseName: string;
  muscle: string;
  sets: ExerciseLogSet[];
  totalVolume: number;
  loggedAt: string;
}): Promise<string> {
  const db = await getDatabase();
  const id = 'el_' + generateId();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO exercise_logs (id, userId, coachId, exerciseId, exerciseName, muscle, sets, totalVolume, loggedAt, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.userId,
      params.coachId,
      params.exerciseId,
      params.exerciseName,
      params.muscle,
      JSON.stringify(params.sets),
      params.totalVolume,
      params.loggedAt,
      now,
    ]
  );
  return id;
}

export async function getWeeklyVolume(
  userId: string,
  weekStart: string,
  weekEnd: string
): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(totalVolume), 0) as total FROM exercise_logs WHERE userId = ? AND loggedAt >= ? AND loggedAt <= ?`,
    [userId, weekStart, weekEnd]
  );
  return row?.total || 0;
}

export async function getDailyVolumeBreakdown(
  userId: string,
  weekStart: string,
  weekEnd: string
): Promise<Array<{ date: string; volume: number }>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ day: string; volume: number }>(
    `SELECT date(loggedAt) as day, SUM(totalVolume) as volume FROM exercise_logs WHERE userId = ? AND loggedAt >= ? AND loggedAt <= ? GROUP BY date(loggedAt) ORDER BY day`,
    [userId, weekStart, weekEnd]
  );
  return rows.map((r) => ({ date: r.day, volume: r.volume || 0 }));
}
