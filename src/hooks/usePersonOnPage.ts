/**
 * Whose page this is, for a chat that must start over for another person. useCurrentUser answers null on every first
 * draw, so nobody and then the first person is one start: what the page was opened with (a code sheet, a half typed
 * text) stays. `start` goes up in the very draw in which another known person comes, also when nobody was signed in
 * between; as a key it leaves nothing of the last one.
 */
import { useState } from 'react';
import { useCurrentUser, type CurrentUser } from './useCurrentUser';

export function usePersonOnPage(): { person: CurrentUser | null; start: number } {
  const person = useCurrentUser();
  const [last, setLast] = useState<{ id?: string; start: number }>({ start: 0 });
  let start = last.start;
  if (person?.id && person.id !== last.id) {
    if (last.id) start += 1;
    setLast({ id: person.id, start });
  }
  return { person, start };
}
