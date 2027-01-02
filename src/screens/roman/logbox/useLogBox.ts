/**
 * ROMAN-LOGS-M: what the box in Roman's chat does. Only Confirm logs (and "Log food" for a food added after it); a tap on a
 * food only chooses. Changes stay on this phone until then. Saves, the offline queue and Undo are those of a food logged by
 * hand, under the line's own key, so the box says the truth after two taps, a lost answer or a closed app.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dismissLogBox, type LogFood, type RomanLogBox } from '../../../api/romanLogBox';
import type { RomanMessage } from '../../../api/romanApi';
import { AnalyticsEvents } from '../../../analytics/events';
import { isEffectivelyOnline, useNetworkStatus } from '../../../hooks/useNetworkStatus';
import { track } from '../../../lib/analytics';
import { notifyPendingFoodLogs, subscribePendingFoodLogs } from '../../../services/foodLogSync';
import { useClientStore } from '../../../store/clientStore';
import type { MealType } from '../../../types';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { linesOf, stateOf, toLog, type KeptEntries, type LineDraft, type Queued, type ShownLine } from '../../../utils/log/logBox';
import { dropBoxLines, queuedLines, removeBoxEntry, saveBoxLine } from '../../../utils/log/logBoxSave';
import { logger } from '../../../utils/logger';

export const LOG_BOX_TROUBLE = {
  confirm: 'Not logged yet. Check the connection, then tap Confirm again. Nothing is logged twice.',
  undo: 'Still in Food. Check the connection, then tap Undo again.',
} as const;

export function useLogBox(box: RomanLogBox, userId: string | undefined, readBoxes: () => Promise<RomanMessage[] | null>) {
  const online = isEffectivelyOnline(useNetworkStatus());
  const [drafts, setDrafts] = useState<Record<number, LineDraft>>({});
  const [meal, setMeal] = useState<MealType | null>(null);
  const [kept, setKept] = useState<KeptEntries>({});
  const [queued, setQueued] = useState<Queued>({});
  const [put, setPut] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<keyof typeof LOG_BOX_TROUBLE | null>(null);
  const running = useRef(false); // two taps before the button rests are one
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);

  const lines = useMemo(() => linesOf(box, drafts, kept, queued), [box, drafts, kept, queued]);
  const state = stateOf(box, lines, put);
  // Once the server holds one of its foods, the box has that food's meal.
  const mealType: MealType = lines.some((l) => l.entry_id && l.entry_id === box.lines[l.n].entry_id) ? box.meal : meal ?? box.meal;
  const place = { date: box.day, mealType };

  const keepEntries = useCallback((entries: [string, string | null][]) => {
    const at = Date.now();
    setKept((now) => ({ ...now, ...Object.fromEntries(entries.map(([key, id]) => [key, { id, at }])) }));
  }, []);

  // The phone's queue: what it holds of this box now. A food that went out of it was sent, or taken out on Food: the server's
  // box says which, and until it has answered the box says what it said. Not read: what was sent is in the log.
  const keys = box.lines.map((l) => l.key).join(' ');
  const waited = useRef<Queued>({});
  const look = useCallback(async () => {
    const { queue, sent } = await queuedLines(keys.split(' '));
    if (!open.current) return;
    const gone = Object.keys(waited.current).filter((key) => !queue[key]);
    waited.current = queue;
    if (gone.length && !(await readBoxes())) keepEntries(sent.filter((key) => gone.includes(key)).map((key) => [key, key]));
    if (open.current) setQueued(queue);
  }, [keys, keepEntries, readBoxes]);
  useEffect(() => {
    void look();
    return subscribePendingFoodLogs(() => { void look(); });
  }, [look]);

  /** One thing at a time. */
  const run = async (work: () => Promise<keyof typeof LOG_BOX_TROUBLE | null>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setTrouble(null);
    let failed: keyof typeof LOG_BOX_TROUBLE | null = null;
    try {
      failed = await work();
    } finally {
      running.current = false;
      if (open.current) { setBusy(false); setTrouble(failed); }
    }
    if (failed) HapticService.error();
    else HapticService.success();
  };
  const readDay = (changed: boolean) => { if (userId && changed) void useClientStore.getState().refreshShownDay?.(userId, box.day, true); };

  /** Saves these foods; true when each is in the log or in the phone's queue. */
  const save = async (foods: { line: ShownLine; food: LogFood }[]): Promise<boolean> => {
    const answers = await Promise.allSettled(foods.map(({ line, food }) => saveBoxLine(line, food, place, online)));
    const saved = answers.flatMap((a, i): [string, string][] => (a.status === 'fulfilled' && a.value ? [[foods[i].line.key, a.value]] : []));
    answers.forEach((a) => { if (a.status === 'rejected') logger.warn('useLogBox.save', a.reason); });
    if (!online) { void notifyPendingFoodLogs(); await look(); }
    if (saved.length) track(AnalyticsEvents.MEAL_LOGGED, { meal_type: mealType, source: 'roman' });
    if (open.current && saved.length) keepEntries(saved);
    readDay(saved.length > 0);
    return answers.every((a) => a.status === 'fulfilled');
  };

  const confirm = () => run(async () => {
    const foods = toLog(lines).flatMap((line) => (line.food ? [{ line, food: line.food }] : []));
    return (await save(foods)) ? null : 'confirm';
  });

  const undo = () => run(async () => {
    const offline = lines.filter((l) => l.saved === 'offline').map((l) => l.key);
    let entries = lines.flatMap((l): [string, string][] => (l.entry_id ? [[l.key, l.entry_id]] : []));
    const wentOut = offline.length > 0 && (await dropBoxLines(offline));
    waited.current = {}; // taken out here, not sent
    if (offline.length) { void notifyPendingFoodLogs(); await look(); }
    // Sent from the queue, or saved by an answer without an id: the server's box knows the entry.
    if (wentOut || entries.some(([key, id]) => key === id)) {
      const now = (await readBoxes())?.find((m) => m.id === box.id)?.logBox;
      if (!now) return 'undo';
      entries = now.lines.flatMap((l): [string, string][] => (l.entry_id ? [[l.key, l.entry_id]] : []));
    }
    const answers = await Promise.allSettled(entries.map(([, id]) => removeBoxEntry(id)));
    const out = entries.filter((_, i) => answers[i].status === 'fulfilled');
    if (open.current) {
      keepEntries(out.map(([key]) => [key, null]));
      setPut(false);
    }
    readDay(out.length > 0);
    return out.length === entries.length ? null : 'undo';
  });

  // "Not now" and Remove go to the server one after the other, so that neither takes the other back.
  const told = useRef<Promise<unknown>>(Promise.resolve());
  const tell = (only?: number[]) => {
    told.current = told.current.then(() => dismissLogBox(box.id, only)).catch((err) => logger.warn('useLogBox.dismiss', err));
  };
  const notNow = () => { setPut(true); setTrouble(null); tell(); };
  const change = (n: number, draft: LineDraft) => setDrafts((now) => ({ ...now, [n]: { ...now[n], ...draft } }));

  return {
    lines, state, mealType, busy, online,
    trouble: trouble && LOG_BOX_TROUBLE[trouble],
    setMeal, confirm, undo, notNow,
    logAfterAll: () => setPut(false),
    /** A measure or a food picked, or the amount page closed: the line as the client wants it. Logs nothing. */
    choose: (n: number, food: LogFood, said: boolean) => { setTrouble(null); change(n, { food, said }); },
    /** The last food out is the whole box out: then it says "Not logged", and one tap brings it back. */
    remove: (n: number) => {
      if (lines.every((l) => l.n === n || l.removed)) { notNow(); return; }
      change(n, { removed: true });
      tell([n]);
    },
    /** "Add it" after Confirm: the food goes to the log at once, as by hand. False: it did not. */
    addNow: async (line: ShownLine, food: LogFood): Promise<boolean> => {
      if (running.current) return false;
      running.current = true;
      try {
        if (!(await save([{ line, food }]))) { HapticService.error(); return false; }
        change(line.n, { food, said: true });
        HapticService.success();
        return true;
      } finally {
        running.current = false;
      }
    },
  };
}
