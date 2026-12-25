// Throwaway stand-in for the red run only: the shapes, with today's behaviour (nobody remembers anything).
import { create } from 'zustand';
interface TourState { userId: string | null; known: boolean; skipped: boolean; seen: string[]; unsent: { restart: boolean; skipped: boolean; seen: string[] } }
export const tourCopyKey = (userId: string): string => `tgp.tour.v1:${userId}`;
export const useTourStore = create<TourState>(() => ({ userId: null, known: false, skipped: false, seen: [], unsent: { restart: false, skipped: false, seen: [] } }));
export async function hydrateTour(_userId: string): Promise<void> {}
export async function readTourCopy(_userId: string): Promise<{ skipped: boolean; seen: string[] } | null> { return null; }
export function markSeen(_id: string): void {}
export function skipTour(): void {}
export function restartTour(): void {}
