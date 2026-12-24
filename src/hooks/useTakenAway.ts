import { useState } from 'react';

/** True from the server's no until its next yes: a read in between that found no signal changes nothing. */
export function useTakenAway(no: boolean, yes: boolean): boolean {
  const [taken, setTaken] = useState(no);
  if (taken ? yes : no) setTaken(!taken);
  return no || (taken && !yes);
}
