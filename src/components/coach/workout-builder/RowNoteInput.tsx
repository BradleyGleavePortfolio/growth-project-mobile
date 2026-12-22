import React, { useCallback, useSyncExternalStore } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

/** ROW-NOTE-M: the catalog names a page's row headers have read. A name that arrives draws its own row, never the page. */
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

/** The note box of one row. Its spoken name has the exercise's, and the row's number when that exercise is there twice. */
export default function RowNoteInput({ names, id, name, twiceAt, ...input }: TextInputProps & {
  names: FoundNames;
  /** The exercise, and its name when the page has one already. */
  id: string; name?: string;
  /** This row's number, when the plan has the same exercise more than once. */
  twiceAt?: number;
}) {
  const found = useSyncExternalStore(names.subscribe, useCallback(() => names.get(id), [names, id]));
  const spoken = found ?? name;
  const label = spoken ? `Note for ${spoken}${twiceAt ? `, exercise ${twiceAt}` : ''}` : 'Note for your client';
  return <TextInput {...input} accessibilityLabel={label} />;
}
