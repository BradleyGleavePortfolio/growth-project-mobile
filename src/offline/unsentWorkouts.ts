import { getDatabase } from './database';

export interface UnsentWorkout { key: string; serverId: string | null; refused: boolean; body: Record<string, unknown> }

/** RUN-LOG-M: the workouts of the signed-in client that the server does not have as they are, oldest first. It only reads. */
export async function listUnsentWorkouts(userId: string): Promise<UnsentWorkout[]> {
  if (!userId) return [];
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ client_key: string | null; server_id: string | null; sync_status: string; payload: string }>(
    `SELECT client_key, server_id, sync_status, payload FROM workout_logs
      WHERE payload IS NOT NULL AND client_key IS NOT NULL AND user_id = ? AND sync_status IN ('pending', 'dead_letter')
      ORDER BY logged_at`,
    [userId],
  );
  return rows.flatMap((row) => {
    try {
      return [{ key: row.client_key ?? '', serverId: row.server_id || null, refused: row.sync_status === 'dead_letter', body: JSON.parse(row.payload) as Record<string, unknown> }];
    } catch {
      return []; // a row nobody can read is never sent either (sendQueuedRow)
    }
  });
}
