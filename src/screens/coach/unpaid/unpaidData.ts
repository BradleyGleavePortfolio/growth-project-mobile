/**
 * The clients whose plan stayed unpaid and closed by itself on day 10, and the coach's choice for each (UNPAID-CHOICE-BE).
 * The server keeps the list, the order and who still waits; the phone keeps nothing past the page. Home's card and the
 * page read the same list, and an answer to a choice reaches both at once, also when its page was left before it came.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import api from '../../../services/api';
import { appQueryClient } from '../../../lib/blockSync';
import { sessionGeneration } from '../../../services/sessionFence';
import { useCoachStore } from '../../../store/coachStore';

export interface UnpaidItem {
  id: string;
  clientId: string;
  clientName: string | null;
  planName: string;
  amountCents: number | null;
  currency: string | null;
  unpaidSince: string;
  closedSince: string;
  /** Stripe has ended the plan: a payment can not bring it back, only a new purchase. */
  planEnded: boolean;
  /** The free packages that are still open, newest first; at least one. */
  freeNames: string[];
  /** Remove was chosen and the payments are still being stopped: nothing to choose any more. */
  removing: boolean;
}
export type Choice = 'remove' | 'keep';
/** What came of a choice. `left`: how many still wait, when the server said so. The last two changed nothing: ask again. */
export type Answer =
  | { kind: 'kept' | 'removed' | 'paid' | 'chosen' | 'removing' | 'gone'; item: UnpaidItem; left: number | null }
  | { kind: 'unchanged' | 'unanswered' };

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const day = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
const names = (v: unknown): string[] => (Array.isArray(v) ? v.map(text).filter((n): n is string => n !== null) : []);

function parseItem(v: unknown): UnpaidItem | null {
  const r = (v ?? {}) as Record<string, unknown>;
  const [id, clientId, planName, unpaidSince, closedSince, freeNames] = [text(r.id), text(r.client_id), text(r.plan_name), day(r.unpaid_since), day(r.closed_since), names(r.free_plan_names)];
  if (!id || !clientId || !planName || !unpaidSince || !closedSince || freeNames.length === 0 || (r.state !== 'waiting' && r.state !== 'removing')) return null;
  return {
    id, clientId, planName, unpaidSince, closedSince, freeNames, clientName: text(r.client_name),
    amountCents: typeof r.amount_cents === 'number' ? r.amount_cents : null, currency: text(r.currency),
    planEnded: r.plan_ended === true, removing: r.state === 'removing',
  };
}

/** The list, longest first; null when the answer is not the list, one entry that makes no sense included. */
export function parseUnpaid(v: unknown): UnpaidItem[] | null {
  const rows = (v as { items?: unknown } | null | undefined)?.items;
  if (!Array.isArray(rows)) return null;
  const items = rows.map(parseItem);
  return items.some((i) => i === null) ? null : (items as UnpaidItem[]);
}

export const waitingOf = (items: readonly UnpaidItem[] | null): UnpaidItem[] => (items ?? []).filter((i) => !i.removing);

/** Everybody who shows the list now: an answer changes what they show, then each reads anew. */
const shown = new Set<(change: (items: UnpaidItem[]) => UnpaidItem[]) => void>();

/** Read on opening, on each return to the front and on `reload`; the newest read counts. `items` is the last list that came. */
export function useUnpaid() {
  const focused = useIsFocused();
  const [state, setState] = useState<{ items: UnpaidItem[] | null; failed: boolean }>({ items: null, failed: false });
  const newest = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++newest.current;
    let items: UnpaidItem[] | null = null;
    try { items = parseUnpaid((await api.get('/v1/coach/unpaid-choices')).data); } catch { /* the same as an answer that is no list */ }
    if (mine === newest.current) setState((was) => (items ? { items, failed: false } : { ...was, failed: true }));
  }, []);
  useEffect(() => { if (focused) void reload(); }, [focused, reload]);
  useEffect(() => {
    const hear = (change: (items: UnpaidItem[]) => UnpaidItem[]) => {
      setState((was) => ({ ...was, items: was.items && change(was.items) }));
      void reload();
    };
    shown.add(hear);
    return () => { shown.delete(hear); newest.current += 1; };
  }, [reload]);
  /** "Try again": the page waits for the new answer, it does not keep saying that there is none. */
  const again = useCallback(() => { setState({ items: null, failed: false }); void reload(); }, [reload]);
  return { ...state, reload, again };
}

/** The code of a refusal, never its message (UNPAID-CHOICE-BE, point 4). */
const REFUSED: Record<string, Extract<Answer, { item: UnpaidItem }>['kind']> = {
  PAID_MEANWHILE: 'paid', CHOICE_ALREADY_MADE: 'chosen', REMOVE_PENDING: 'removing', UNPAID_CHOICE_NOT_FOUND: 'gone',
};

async function ask(item: UnpaidItem, choice: Choice): Promise<Answer> {
  try {
    const { data } = await api.post(`/v1/coach/unpaid-choices/${encodeURIComponent(item.id)}`, { choice });
    const r = (data ?? {}) as Record<string, unknown>;
    if (r.choice !== choice) return { kind: 'unanswered' };
    const free = names(r.free_plan_names);
    return {
      kind: choice === 'keep' ? 'kept' : 'removed', left: typeof r.left === 'number' ? r.left : null,
      item: { ...item, planEnded: typeof r.plan_ended === 'boolean' ? r.plan_ended : item.planEnded, freeNames: free.length ? free : item.freeNames },
    };
  } catch (err) {
    const { status, data } = (err as { response?: { status?: number; data?: { code?: unknown } } })?.response ?? {};
    const kind = REFUSED[String(data?.code)];
    if (kind) return { kind, item, left: null };
    // Only a refusal says that nothing was done; a server that broke off may have done it. The same choice again is safe.
    return { kind: data?.code === 'STRIPE_UNREACHABLE' || (status !== undefined && status < 500) ? 'unchanged' : 'unanswered' };
  }
}

/** Sends the choice. Null when the coach signed out before the answer: it is nobody's then. */
export async function sendChoice(item: UnpaidItem, choice: Choice): Promise<Answer | null> {
  const session = sessionGeneration();
  const answer = await ask(item, choice);
  if (session !== sessionGeneration()) return null;
  if (!('item' in answer)) return answer;
  const { kind } = answer;
  if (kind === 'removed') offTheRoster(item.clientId);
  const change = (items: UnpaidItem[]) => (kind === 'removing' ? items.map((i) => (i.id === item.id ? { ...i, removing: true } : i)) : items.filter((i) => i.id !== item.id));
  shown.forEach((hear) => hear(change));
  return answer;
}

/**
 * Off the active list everywhere the phone keeps one: the roster behind Home, Clients and Messages, and New message's.
 * Every page that also lists archived clients reads its list again as it comes to the front.
 */
function offTheRoster(clientId: string): void {
  useCoachStore.setState(({ clients }) => ({ clients: clients.filter((c) => c.id !== clientId) }));
  void appQueryClient()?.invalidateQueries({ queryKey: ['coach', 'dm-roster'] });
}
