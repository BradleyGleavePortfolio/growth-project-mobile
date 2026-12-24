import { useSyncExternalStore } from 'react';
import { prettifyExerciseName } from '../../../utils/workout/buildActiveWorkout';

/** ROW-NOTE-M: the catalog names a page's rows have read. A name that arrives draws its own row, never the page. */
export interface FoundNames {
  get: (id: string) => string | undefined;
  set: (id: string, name: string) => void;
  subscribe: (told: () => void) => () => void;
}
export function createFoundNames(): FoundNames {
  const names = new Map<string, string>();
  const listeners = new Set<() => void>();
  return {
    get: (id) => names.get(id),
    set: (id, name) => {
      if (names.get(id) === name) return;
      names.set(id, name);
      listeners.forEach((told) => told());
    },
    subscribe: (told) => {
      listeners.add(told);
      return () => { listeners.delete(told); };
    },
  };
}

type Named = { exercise_external_id: string; display_name: string };
const nameOf = (names: FoundNames, { exercise_external_id: id, display_name }: Named) => names.get(id) ?? (display_name === id ? undefined : display_name);
/** The name a row was read or picked with; undefined while the server has not said it. */
export const useKnownName = (names: FoundNames, row: Named | undefined) => useSyncExternalStore(names.subscribe, () => row && nameOf(names, row));
/** "Pull Up + Push Up". Until a name is read, and when it never is: the phone's own, as the client's pages have it. Never the id. */
export const useNames = (names: FoundNames, rows: Named[]) => useSyncExternalStore(names.subscribe, () => (
  rows.map((r) => nameOf(names, r) ?? (prettifyExerciseName(r.exercise_external_id) || 'Exercise')).join(' + ')));
