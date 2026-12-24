/**
 * CLIENT-FOLLOWS-C-M (K1 Style C, C_follows and C_sessions): what one client follows now, and that client's past sessions,
 * from GET /coach/clients/:id/follows and /sessions/past. The program's week and today's meals are the client's day and
 * come worked out from the server; a session's day and hour are the coach's, on this phone. An earlier coach is never named.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { NavigationAction, NavigationState } from '@react-navigation/native';
import { formatDayLabel, formatTime } from '../../../calendar/calendarTime';
import { coachApi } from '../../../services/api';
import { errorStatus } from '../../../types/common';

export type SetBy = 'you' | 'team' | 'earlier';
/** `scheduled` on a past session: it took place and nobody marked it. */
export type SessionState = 'completed' | 'no_show' | 'canceled' | 'scheduled';
interface Program { id: string; name: string; weeks: number; week: number; set_by: SetBy | null }
/** `mine`: this coach can open the plan. */
interface MealPlan { id: string; name: string; meals: number; set_by: SetBy | null; mine: boolean }
export interface ClientFollows {
  today: string; programs: Program[]; meal_plans: MealPlan[];
  last_session: { start_at: string; status: SessionState; with: SetBy } | null;
  next_session: { id: string; start_at: string; title: string; status: SessionState } | null;
}
export interface PastSession { id: string; start_at: string; end_at: string; status: SessionState; with: SetBy; recap: string | null }
/** `totals` comes with the first page only. */
export interface PastSessions { sessions: PastSession[]; more: boolean; totals: { count: number; first_at: string | null; with_you: number } | null }

// ── Words (listed under "New words for the owner") ──

export const NO_SESSIONS = 'No past sessions yet.';
const WHO: Record<SetBy, string> = { you: 'you', team: 'your team', earlier: 'an earlier coach' };
const STATE: Partial<Record<SessionState, string>> = { completed: 'Completed', no_show: 'Missed', canceled: 'Cancelled' };
const line = (...parts: (string | null | false)[]) => parts.filter(Boolean).join(' · ');
const setBy = (who: SetBy | null) => who && `set by ${WHO[who]}`;
export const withWhom = (who: SetBy) => `with ${WHO[who]}`;
/** Nobody marked it: the coach or the team still can; of an earlier coach's session there is nothing to say. */
export const stateWord = (s: { status: SessionState; with: SetBy }) => STATE[s.status] ?? (s.with === 'earlier' ? null : 'Waiting for an outcome');

const part = (d: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', options).format(d);
/** ", 2025" on a day that is not of this year. */
const otherYear = (d: Date, before = ', ') => (d.getFullYear() === new Date().getFullYear() ? '' : `${before}${d.getFullYear()}`);
const monthDay = (d: Date) => part(d, { month: 'short', day: 'numeric' });
/** "Oct 8" */
export const shortDay = (iso: string) => `${monthDay(new Date(iso))}${otherYear(new Date(iso))}`;
/** "Thursday, October 8", for a screen reader. */
export const longDay = (iso: string) => `${formatDayLabel(new Date(iso))}${otherYear(new Date(iso))}`;

/** Only numbers that fit: "week 9 of 8" is not said. */
export const weekFits = (p: Program) => p.week >= 1 && p.week <= p.weeks;
export const programLine = (p: Program) => line('Program', weekFits(p) && `week ${p.week} of ${p.weeks}`, setBy(p.set_by));
export const mealsLine = (m: MealPlan) => line("Today's meals", m.meals === 1 ? '1 meal' : `${m.meals} meals`, setBy(m.set_by));
export const lastLine = (s: NonNullable<ClientFollows['last_session']>) => line(`Last on ${shortDay(s.start_at)}`, stateWord(s)?.toLowerCase() ?? null);
export function nextLine(s: NonNullable<ClientFollows['next_session']>): string {
  const d = new Date(s.start_at);
  return line(`${part(d, { weekday: 'short' })} ${monthDay(d)}`, formatTime(d).toLowerCase().replace(/\s/g, '\u00A0'), s.title.trim());
}

const NUMBERS = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const inWords = (n: number) => NUMBERS[n] ?? String(n);
/** "Three since September. Three with you." Null when there is no session. */
export function totalsLine(t: PastSessions['totals']): string | null {
  if (!t?.count || !t.first_at) return null;
  const first = new Date(t.first_at);
  return `${inWords(t.count)} since ${part(first, { month: 'long' })}${otherYear(first, ' ')}. ${inWords(t.with_you)} with you${t.with_you ? '' : ' yet'}.`;
}

// ── The read ──

/** `gone`: the server has no such route yet, or the client is no longer this coach's. */
export type FollowsRead =
  | { kind: 'loading' } | { kind: 'error' } | { kind: 'gone' }
  /** `again`: the answer is an older one, while a read again runs or after it failed. It stays, but it says no "nothing yet". */
  | { kind: 'ok'; follows: ClientFollows; again?: 'reading' | 'failed' };

/** `active`: Summary is the open tab of the Style C file. The screen's own `navigation` says when the coach comes back to it. */
export function useClientFollows(clientId: string, active: boolean, navigation: { addListener?(type: 'focus', cb: () => void): () => void }) {
  const [read, setRead] = useState<FollowsRead>({ kind: 'loading' });
  const seq = useRef(0);

  // As useThisWeek: a number per read, so an old answer never lands on a new one; `fresh` shows the still cards first.
  const load = useCallback(async (fresh: boolean) => {
    const mine = ++seq.current;
    setRead((now) => (fresh ? { kind: 'loading' } : now.kind === 'ok' ? { ...now, again: 'reading' } : now));
    try {
      const follows = (await coachApi.getClientFollows(clientId)).data as ClientFollows;
      if (mine === seq.current) setRead({ kind: 'ok', follows });
    } catch (err) {
      if (mine !== seq.current) return;
      if (errorStatus(err) === 404) setRead({ kind: 'gone' });
      else setRead((now) => (now.kind === 'loading' ? { kind: 'error' } : now.kind === 'ok' ? { ...now, again: 'failed' } : now));
    }
  }, [clientId]);

  // Never with the file itself: when Summary opens, each time it opens, and on the way back from another page while it is open.
  useEffect(() => { if (active) void load(false); }, [active, load]);
  useEffect(() => (active ? navigation.addListener?.('focus', () => { void load(false); }) : undefined), [active, navigation, load]);

  return { read, retry: () => load(true), refresh: () => load(false) };
}

interface FromTheFile {
  navigate(name: string, params?: object): void;
  dispatch(action: NavigationAction): void;
  getParent(): { getState(): { routes: readonly { name: string; state?: unknown }[] } } | undefined;
}
/**
 * The coach's own day plan, in Programs right over the coach's list, as openTarget (navigation/coachInbox.ts) opens a chat.
 * A plan that stands open there makes way for a page of its own: the builder keeps the name typed on it, and would save it
 * on the next plan it is handed.
 */
export function openDayPlan(navigation: FromTheFile, planId: string): void {
  const programs = navigation.getParent()?.getState().routes.find((r) => r.name === 'Templates')?.state as NavigationState | undefined;
  if (!programs?.key || programs.routes.length < 2) {
    navigation.navigate('Templates', { screen: 'DayPlanBuilder', params: { planId }, initial: false });
    return;
  }
  const routes = [programs.routes[0], { name: 'DayPlanBuilder', params: { planId } }];
  navigation.dispatch({ type: 'RESET', payload: { ...programs, index: 1, routes }, target: programs.key }); // CommonActions.reset
  navigation.navigate('Templates');
}
