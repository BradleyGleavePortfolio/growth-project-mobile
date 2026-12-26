import { createContext } from 'react';

/** COACH-BOOK-M: the week's page tells the Calendar's bar that it stands, so that the plus is drawn. An older server has no such page, and books nothing. */
export const WeekStands = createContext<(stands: boolean) => void>(() => undefined);
