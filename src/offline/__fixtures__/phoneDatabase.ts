/**
 * CLIENT-DAY-M: the phone's own database under tests. expo-sqlite needs the phone, so `openDatabaseAsync` opens the
 * SQLite of Node in memory: the real SQL of the queue runs against a real database. `phone.write` is a slow phone: a
 * change of the database waits for it.
 */
type Value = string | number | null;
export const phone = { write: async (_sql: string, _values?: Value[]): Promise<void> => undefined };

type Statement = { run: (...v: Value[]) => { changes: number | bigint }; get: (...v: Value[]) => unknown; all: (...v: Value[]) => unknown[] };
type Database = { exec: (sql: string) => void; prepare: (sql: string) => Statement; close: () => void };

const open = (): Database => {
  const { DatabaseSync } = (process as unknown as { getBuiltinModule: (n: string) => { DatabaseSync: new (path: string) => Database } })
    .getBuiltinModule('node:sqlite');
  return new DatabaseSync(':memory:');
};
const asPhone = (db: Database, closeAsync = async () => db.close()) => ({
  execAsync: async (sql: string) => db.exec(sql),
  runAsync: async (sql: string, values: Value[] = []) => {
    await phone.write(sql, values);
    return { changes: Number(db.prepare(sql).run(...values).changes) };
  },
  getFirstAsync: async (sql: string, values: Value[] = []) => db.prepare(sql).get(...values) ?? null,
  getAllAsync: async (sql: string, values: Value[] = []) => db.prepare(sql).all(...values),
  closeAsync,
});
export const openDatabaseAsync = async () => asPhone(open());

/** A phone whose database stays when the app is closed (`jest.resetModules`), with its rows of workouts to look at and to put there. */
export function keptPhone() {
  const db = open();
  const there = () => db.prepare(`SELECT name FROM sqlite_master WHERE name = 'workout_logs'`).get() !== undefined;
  return {
    openDatabaseAsync: async () => asPhone(db, async () => undefined),
    get rows() { return (there() ? db.prepare('SELECT * FROM workout_logs ORDER BY rowid').all() : []) as Array<Record<string, Value>>; },
    clear: () => { if (there()) db.exec('DELETE FROM workout_logs'); },
    /** Once the app has opened its database. */
    put: (...rows: object[]) => rows.forEach((row) => db.prepare(`INSERT INTO workout_logs (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`).run(...Object.values(row))),
  };
}
