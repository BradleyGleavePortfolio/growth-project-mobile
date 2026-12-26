/**
 * tourStore — what the account remembers of the app tour (TOUR-KEEP-M; owner #203-E165: "if i say skip today, dont
 * show me ever again"): that the person skipped it, and which parts that person has seen. See README.md here.
 *
 * It lies in the account's settings, `"tour": { skipped, seen }` (growth-project-backend#1396), with a copy on the
 * phone. No screen knows the server: this file reads it, sends to it, and tries again. A failure says nothing on the
 * screen, because a tour is never worth an error.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import api from '../services/api'; // not usePreferences: it turns every failure into defaults, "never skipped"

const SETTINGS = '/users/me/preferences';

export interface Tour {
  skipped: boolean;
  /** Ids of what the person has seen; an id this app does not know belongs to a newer one and is kept. */
  seen: string[];
}
/** What the account has not confirmed. A restart empties the account first, then takes the rest of the same request. */
interface Unsent extends Tour {
  restart: boolean;
}
interface TourState extends Tour {
  userId: string | null;
  /** The phone has a copy, or the account has answered. Until then nobody knows, and nothing of the tour may show. */
  known: boolean;
  /** The account itself has answered since the app was opened. A tour starts by itself only then: a copy may be older than a Skip on another phone. */
  answered: boolean;
  /** The phone had no copy: a tour saved here is of version 0.5, and TourHost tells the account once how it ended. */
  fresh: boolean;
  unsent: Unsent;
  /** The tip on the screen (components/tour/TourTip) and its sentence. In memory alone: a closed app shows no tip twice. */
  open: string | null;
  line: string | null;
  /** The tip whose page is in front. It has had its one turn: what is learned after that waits for the next visit. */
  visit: string | null;
}

/** The three pages at the first opening (components/tour/TourStory), as the account keeps them. */
export const STORY = 'story';
/** They are still to come: everything else of the tour, and what must not stand beside it, waits for that. */
export const storyDue = ({ known, skipped, seen }: Pick<TourState, 'known' | 'skipped' | 'seen'>): boolean => known && !skipped && !seen.includes(STORY);

export const useTourStore = create<TourState>(() => ({
  userId: null, known: false, answered: false, fresh: false, skipped: false, seen: [], unsent: { restart: false, skipped: false, seen: [] },
  open: null, line: null, visit: null,
}));
const state = useTourStore.getState;

/** One copy per person; an ordinary sign-out keeps it, a deleted account takes it along (authActions). */
export const tourCopyKey = (userId: string): string => `tgp.tour.v1:${userId}`;

const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : []);
const union = (a: string[], b: string[]): string[] => [...new Set([...a, ...b])];
const withUnsent = (t: Tour, u: Unsent): Tour => (u.restart
  ? { skipped: u.skipped, seen: u.seen }
  : { skipped: t.skipped || u.skipped, seen: union(t.seen, u.seen) });
const isOpen = (u: Unsent): boolean => u.restart || u.skipped || u.seen.length > 0;

async function readCopy(userId: string): Promise<(Tour & { unsent: Unsent }) | null> {
  try {
    const copy = JSON.parse((await AsyncStorage.getItem(tourCopyKey(userId))) ?? 'null');
    if (typeof copy?.skipped !== 'boolean') return null;
    const { restart, skipped, seen } = copy.unsent ?? {};
    return { skipped: copy.skipped, seen: texts(copy.seen), unsent: { restart: restart === true, skipped: skipped === true, seen: texts(seen) } };
  } catch {
    return null;
  }
}

/** The same before the tabs are there, from the phone's copy. Without one nobody knows, so yes. */
export async function storyDueAtStart(userId: string): Promise<boolean> {
  const copy = await readCopy(userId);
  return !copy || storyDue({ known: true, ...copy });
}

let copyRead = false; // before that nothing is written or sent, or a tap would wipe what the copy still has to send
let flight: object | null = null; // the one request under way
let again = false; // something changed while it was
let restarted = false; // and it was a restart: that answer is about the time before it

async function save(): Promise<void> {
  const { userId, known, skipped, seen, unsent } = state();
  if (!userId || !known || !copyRead) return;
  try {
    await AsyncStorage.setItem(tourCopyKey(userId), JSON.stringify({ skipped, seen, unsent }));
  } catch {
    // The account has it, or gets it while the app is open.
  }
}

/** What the answer says of the tour: null when it makes no sense, 'older' from a server without growth-project-backend#1396. */
function tourOf(data: unknown): Tour | 'older' | null {
  if (typeof data !== 'object') return null;
  const tour = (data as { tour?: Tour } | null)?.tour;
  if (tour === undefined) return 'older';
  return typeof tour?.skipped === 'boolean' && Array.isArray(tour.seen) ? { skipped: tour.skipped, seen: texts(tour.seen) } : null;
}

/** One request at a time: everything unsent together, or the question. One attempt, and one more only for a newer tap. */
async function sync(): Promise<void> {
  const { userId, unsent: sent } = state();
  if (!userId || !copyRead || flight) return;
  const mine = (flight = {});
  again = false;
  restarted = false;
  let tour: ReturnType<typeof tourOf> = null;
  try {
    const { data } = isOpen(sent)
      ? await api.patch(SETTINGS, { tour: {
        ...(sent.restart && { restart: true }), ...(sent.seen.length > 0 && { seen: sent.seen }), ...(sent.skipped && { skipped: true }),
      } })
      : await api.get(SETTINGS);
    tour = tourOf(data);
  } catch {
    // No connection, the payment lock (403) or a server fault: hydrateTour tries again.
  }
  if (flight !== mine || state().userId !== userId) return; // signed out, or somebody else signed in
  flight = null;
  if (tour) {
    const { skipped, seen, unsent } = state();
    const held = tour === 'older' || restarted ? null : tour;
    // Only what the answer holds counts as sent.
    const left = !held ? unsent
      : { restart: false, skipped: unsent.skipped && !held.skipped, seen: unsent.seen.filter((id) => !held.seen.includes(id)) };
    useTourStore.setState({ known: true, answered: true, unsent: left, ...withUnsent(tour === 'older' ? { skipped, seen } : tour, left) });
    void save();
  }
  if (again) void sync();
}

/**
 * The person is known, or the app is back in front (TourHost). First the phone's copy, then the account, which
 * wins, with what is not sent yet on top. Called again for the same person it asks or sends only what is still open;
 * `ask` asks in any case (tips may still come on this phone and may have been skipped on another).
 */
export async function hydrateTour(userId: string, ask = false): Promise<void> {
  if (state().userId === userId) {
    if (ask || !state().answered || isOpen(state().unsent)) await sync();
    return;
  }
  copyRead = false;
  flight = null;
  // The page in front keeps its turn, or its tip would come up under a finger once the account answers.
  useTourStore.setState({ ...useTourStore.getInitialState(), userId, visit: state().visit }, true);
  const copy = await readCopy(userId);
  if (state().userId !== userId || copyRead) return;
  copyRead = true;
  const tapped = state().unsent; // while the copy was being read
  if (copy) {
    const unsent = tapped.restart ? tapped
      : { restart: copy.unsent.restart, skipped: copy.unsent.skipped || tapped.skipped, seen: union(copy.unsent.seen, tapped.seen) };
    useTourStore.setState({ known: true, unsent, ...withUnsent(copy, unsent) });
  } else useTourStore.setState({ fresh: true });
  void save();
  await sync();
}

function change(unsent: Unsent, known = state().known): void {
  if (!state().userId) return;
  useTourStore.setState({ known, unsent, ...withUnsent(state(), unsent) });
  void save();
  again = true;
  void sync();
}

/** The person has seen this part (2 to 32 letters, digits or underscores, first a small letter, or the server drops it). */
export function markSeen(id: string): void {
  if (!state().seen.includes(id)) change({ ...state().unsent, seen: [...state().unsent.seen, id] });
}

/** Skip is final, on every phone; only restartTour takes it back. */
export function skipTour(): void {
  if (!state().skipped) change({ ...state().unsent, skipped: true }, true);
}

/** "Show the tips again" in Settings: the account forgets the skip and what was seen. */
export function restartTour(): void {
  restarted = true;
  useTourStore.setState({ fresh: false }); // how a tour of version 0.5 ended no longer counts
  change({ restart: true, skipped: false, seen: [] }, true);
}

/** The page of this tip came to the front. With a line the tip opens and counts as seen at once; with null it had its turn. */
export function showTip(id: string, line: string | null): void {
  useTourStore.setState({ visit: id, open: line === null ? null : id, line });
  if (line !== null) markSeen(id);
}

/** "Got it", or Skip. */
export function closeTip(id: string): void {
  if (state().open === id) useTourStore.setState({ open: null, line: null });
}

/** The tab was left, or another page was opened over this one: the next visit is a new one. */
export function leaveTip(id: string): void {
  if (state().visit === id) useTourStore.setState({ visit: null, open: null, line: null });
}
