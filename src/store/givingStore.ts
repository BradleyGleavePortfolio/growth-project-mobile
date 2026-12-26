/**
 * SEVERAL-GIVE-M: what a coach is giving to several clients (screens/coach/several/giving.ts), apart from the pages so that
 * leaving them does not stop it. It holds clients' names: only in memory, and signing out empties it (authActions).
 */
import { create } from 'zustand';
import type { Run } from '../screens/coach/several/giving';

export const useGiving = create<{ runs: Run[] }>(() => ({ runs: [] }));
