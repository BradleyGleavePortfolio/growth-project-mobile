import { getDatabase } from './database';

export async function initEducationTables(): Promise<void> {
  const db = await getDatabase();
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS lessons (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      category TEXT NOT NULL,
      content TEXT NOT NULL,
      durationMin INTEGER NOT NULL DEFAULT 5,
      sortOrder INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_lessons_category ON lessons(category);

    CREATE TABLE IF NOT EXISTS lesson_progress (
      id TEXT PRIMARY KEY NOT NULL,
      userId TEXT NOT NULL,
      lessonId TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      completedAt TEXT,
      UNIQUE(userId, lessonId)
    );
    CREATE INDEX IF NOT EXISTS idx_lesson_progress_user ON lesson_progress(userId);
  `);
}
