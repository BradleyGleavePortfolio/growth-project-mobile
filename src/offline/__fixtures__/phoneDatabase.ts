/**
 * CLIENT-DAY-M: the phone's own database under tests. expo-sqlite needs the phone, so `openDatabaseAsync` opens the
 * SQLite of Node in memory: the real SQL of the queue runs against a real database. `phone.write` is a slow phone: a
 * change of the database waits for it.
 */
export const phone = { write: async (_sql: string): Promise<void> => undefined };

type Value = string | number | null;
type Statement = { run: (...v: Value[]) => { changes: number | bigint }; get: (...v: Value[]) => unknown; all: (...v: Value[]) => unknown[] };
type Database = { exec: (sql: string) => void; prepare: (sql: string) => Statement; close: () => void };

export async function openDatabaseAsync() {
  const { DatabaseSync } = (process as unknown as { getBuiltinModule: (n: string) => { DatabaseSync: new (path: string) => Database } })
    .getBuiltinModule('node:sqlite');
  const db = new DatabaseSync(':memory:');
  return {
    execAsync: async (sql: string) => db.exec(sql),
    runAsync: async (sql: string, values: Value[] = []) => {
      await phone.write(sql);
      return { changes: Number(db.prepare(sql).run(...values).changes) };
    },
    getFirstAsync: async (sql: string, values: Value[] = []) => db.prepare(sql).get(...values) ?? null,
    getAllAsync: async (sql: string, values: Value[] = []) => db.prepare(sql).all(...values),
    closeAsync: async () => db.close(),
  };
}
