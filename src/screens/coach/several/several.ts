/**
 * SEVERAL-PICK-M: the plain rules for doing one thing for several clients. Who is shown and counted is not here: the
 * picking page asks the list's own functions (utils/coach/clientLookup).
 */
import { useEffect, useRef, useState } from 'react';
import { CommonActions, type NavigationState } from '@react-navigation/native';
import { broadcastsAvailable, type Broadcast } from '../../../api/broadcastsApi';
import { featureFlags } from '../../../config/featureFlags';
import { appQueryClient } from '../../../lib/blockSync';
import { useCoachStore } from '../../../store/coachStore';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors as palette } from '../../../theme/tokens';
import { joinNames } from '../../../utils/log/foodDay';
import { rosterDisplayName, type RosterClient } from '../../../utils/coach/clientRoster';
import { formatWhen } from '../broadcasts/broadcastFormat';

/** The most a message takes at once (the server's rule for picked clients). */
export const MAX_PICKED = 200;

export const clientsWord = (n: number) => `${n} ${n === 1 ? 'client' : 'clients'}`;

/** What the foot of the picking says, and whether it can be pressed. */
export function nextButton(picked: number): { label: string; ready: boolean } {
  if (picked === 0) return { label: 'Pick clients first', ready: false };
  if (picked > MAX_PICKED) return { label: `Pick ${MAX_PICKED} clients or fewer.`, ready: false };
  return { label: `Next, ${clientsWord(picked)}`, ready: true };
}

/** "2 more are picked but not shown." */
export const outOfSight = (n: number) => `${n} more ${n === 1 ? 'is' : 'are'} picked but not shown.`;

/** One short name for each: the first name, the whole name where another on `list` shares it, the email too where even that is the same. `whole`: never the first name alone. */
export function shortNames(clients: RosterClient[], list = clients, whole = false): Map<string, string> {
  const first = (c: RosterClient) => c.firstName?.trim() || rosterDisplayName(c);
  const alone = (say: (c: RosterClient) => string, c: RosterClient) => !list.some((x) => x.id !== c.id && say(x).toLowerCase() === say(c).toLowerCase());
  return new Map(clients.map((c) => {
    const name = rosterDisplayName(c);
    return [c.id, !whole && alone(first, c) ? first(c) : alone(rosterDisplayName, c) || !c.email || name === c.email ? name : `${name} (${c.email})`];
  }));
}

/** `names` cut to `keep`, then how many of `total` are left: "Maya, Ben and 7 more". Nobody known by name: "2 clients". */
function named(names: string[], total: number, keep: number): string {
  const said = names.slice(0, keep);
  const more = total - said.length;
  if (said.length === 0) return clientsWord(total);
  return joinNames(more > 0 ? [...said, `${more} more`] : said);
}

/** "Maya, Ben, Ana and Omar"; from five on "Maya, Ben and 7 more". */
export const namesLine = (names: string[], total = names.length) => named(names, total, total > 4 ? 2 : 4);

/** Who does not get it, said before the press. Never who closed the messages. */
export const closedLine = (names: string[], total: number) =>
  `${named(names, total, 3)} ${total === 1 ? 'does' : 'do'} not get it: messages between you are closed.`;
export const goneLine = (names: string[], total: number) =>
  `${named(names, total, 3)} ${total === 1 ? 'is' : 'are'} not on your list any more.`;

/** The quiet line on the list after a message went out or was planned; `planned` and `count` as they stood at the press. */
export function doneLine(sent: Pick<Broadcast, 'next_run_at' | 'send_at'>, planned: boolean, count: number | undefined): string {
  const when = planned ? sent.next_run_at ?? sent.send_at : null;
  if (when) return `Planned for ${formatWhen(when)}.`;
  return count === undefined ? 'Sent.' : `Sent to ${clientsWord(count)}.`;
}

/** The names of the picked, told apart from everybody on the coach's list. A client who leaves the list while a page stands open keeps the name it was picked by. */
export function usePickedNames(ids: string[], whole = false): (some?: string[]) => string[] {
  const clients = useCoachStore((st) => st.clients);
  const known = useRef(new Map<string, RosterClient>());
  const wanted = new Set(ids);
  for (const c of clients) if (wanted.has(c.id)) known.current.set(c.id, c);
  const names = shortNames(ids.flatMap((id) => known.current.get(id) ?? []), [...clients, ...known.current.values()], whole);
  return (some = ids) => some.flatMap((id) => names.get(id) ?? []);
}

/** Who was picked and is no client of this coach any more: named, not counted and not asked for. */
export const LEFT = 'Not on your list any more';

/** Small grey words on a light ground are graphite, as on the client list (owner #168-13). */
export function useQuietInk(): string {
  const { colorScheme, semanticColors } = useTheme();
  return colorScheme === 'dark' ? semanticColors.textMuted : palette.graphite;
}

/** A program or a meal plan can be given (the switches of the Programs tab): this needs no broadcasts. */
export const canGive = () => featureFlags.mwbPrograms || featureFlags.mealPlansV2;

const AVAILABLE = ['broadcasts', 'available'];
/** Whether the server has broadcasts; one answer for the button Broadcasts and for everything here. */
export async function broadcastsOn(): Promise<boolean> {
  const qc = appQueryClient();
  return qc ? qc.fetchQuery({ queryKey: AVAILABLE, queryFn: broadcastsAvailable, staleTime: 5 * 60_000 }) : broadcastsAvailable();
}
export function useBroadcastsOn(): boolean {
  const [on, setOn] = useState(() => appQueryClient()?.getQueryData(AVAILABLE) === true);
  useEffect(() => {
    let here = true;
    broadcastsOn().then((v) => { if (here) setOn(v); }, () => undefined); // no answer: as it was
    return () => { here = false; };
  }, []);
  return on;
}

/** The picking opened by "Change" closes, and every page under it that stands on the picked has the new ones. */
export function takePicked(ids: string[]) {
  return (state: NavigationState) => {
    const routes = state.routes.slice(0, state.index)
      .map((r) => (r.params && 'ids' in r.params || r.name === 'SelectClients' ? { ...r, params: { ...r.params, ids } } : r));
    return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
  };
}
