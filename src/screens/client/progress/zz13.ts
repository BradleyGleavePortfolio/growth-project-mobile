/**
 * WEIGH-IN-FIX-M: a client changes a weigh-in, or takes it away with Undo. The removal is held back on this phone until the
 * time for Undo is over, so Undo sends nothing and nothing is ever posted again: a new weigh-in would be the last one logged,
 * and the coach's brief compares the last two. It goes out once: after the line's eight seconds (not while VoiceOver is on),
 * when the page is left, when the app goes to the background, or when a second one is removed. An app that dies before that
 * has removed nothing. Every call goes out for the account that pressed, or not at all (saveKeys.sendQueued).
 */
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { QueryClientContext } from '@tanstack/react-query';
import { weightApi, type WeighInChange } from '../../../services/api';
import { captureAccountBinding } from '../../../services/accountBinding';
import { dropQueued, readWaterWeight, withoutFlush } from '../../../services/foodLogQueue';
import { notifyPendingFoodLogs } from '../../../services/foodLogSync';
import { sendQueued, type QueuedSendOwner } from '../../../services/saveKeys';
import { sessionGeneration } from '../../../services/sessionFence';
import { HapticService } from '../../../ui/haptics/haptics.service';
import type { WeightLog } from '../../../types';
import { holdsRemovals, removalSent } from './removalFirst';

/** Why a change is not saved: the words for the sheet, and if the day is what the server did not take. */
export type NotSaved = { words: string; day: boolean };
const NOT_SAVED: NotSaved = { words: 'That did not save. Check your connection, then try again.', day: false };
const NO_DAY_YET = 'The day cannot be changed yet. The number and the note can.';
type Held = { log: WeightLog; owner: Promise<QueuedSendOwner> };
type Answer = { response?: { status?: number; data?: { message?: unknown } } } | null;

const statusOf = (err: unknown) => (err as Answer)?.response?.status;
/** What the server says of a day it does not take is written for a person ("A weigh-in cannot lie in the future."); its check of a field is not. */
function whyNot(err: unknown): NotSaved {
  const said = [(err as Answer)?.response?.data?.message].flat()[0];
  if (statusOf(err) !== 400 || typeof said !== 'string') return NOT_SAVED;
  if (said === 'property date should not exist') return { words: NO_DAY_YET, day: false }; // a server from before growth-project-backend#1436
  return said.startsWith('A weigh-in ') ? { words: said, day: true } : NOT_SAVED;
}
async function ownerNow(): Promise<QueuedSendOwner> {
  const session = sessionGeneration(); // of the press, before anything is awaited
  return { session, binding: await captureAccountBinding().catch(() => null) };
}
const isOf = (log: WeightLog) => (other: WeightLog) =>
  other.id === log.id || (!!log.clientUuid && other.clientUuid === log.clientUuid);

/** `onRows` changes the history the page has read; `reread` reads it again. */
export function useWeighInChanges(onRows: (change: (rows: WeightLog[]) => WeightLog[]) => void, reread: () => unknown) {
  const cache = useContext(QueryClientContext);
  const [gone, setGone] = useState<WeightLog[]>([]);
  const [held, setHeld] = useState<Held | null>(null);
  const [failed, setFailed] = useState<WeightLog[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [here, setHere] = useState(true);
  const [spoken, setSpoken] = useState<boolean | null>(null); // VoiceOver; null until known, and the time stands still
  const waiting = useRef<Held | null>(null);

  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (live) setSpoken(on); }, () => undefined);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setSpoken);
    return () => { live = false; sub?.remove?.(); };
  }, []);

  const settled = useCallback(() => {
    void cache?.invalidateQueries({ queryKey: ['weight', 'history'] }); // Home's tile
    void reread();
  }, [cache, reread]);
  /** The server has it no more: the copy this phone still holds must not bring it back (a send whose answer was lost). */
  const forget = useCallback(async (log: WeightLog) => {
    if (!log.clientUuid) return;
    await dropQueued(log.clientUuid).then(notifyPendingFoodLogs).catch(() => undefined);
  }, []);
  const send = useCallback(async ({ log, owner }: Held) => {
    const remove = async () => {
      const by = await owner;
      await sendQueued(by, () => weightApi.remove(log.id)).catch((err: unknown) => { if (statusOf(err) !== 404) throw err; });
      await forget(log);
    };
    try {
      const copy = log.clientUuid ? (await readWaterWeight()).queue.some((q) => q.id === log.clientUuid) : false;
      await (copy ? withoutFlush(remove) : remove());
    } catch {
      void HapticService.error();
      setGone((all) => all.filter((l) => l.id !== log.id));
      setFailed((all) => [...all, log]);
      return;
    }
    onRows((rows) => rows.filter((l) => l.id !== log.id));
    settled();
  }, [forget, onRows, settled]);

  const take = useCallback(() => {
    const item = waiting.current;
    waiting.current = null;
    setHeld(null);
    return item;
  }, []);
  const sendHeld = useCallback(() => {
    const item = take();
    if (item) removalSent(send(item));
  }, [take, send]);
  // Always the newest, by a function that stays the same: a page that draws itself anew neither sends nor starts the time again.
  const now = useRef({ sendHeld, reread });
  useLayoutEffect(() => { now.current = { sendHeld, reread }; });
  const over = useCallback(() => now.current.sendHeld(), []);
  useEffect(() => holdsRemovals(over), [over]);
  const left = useRef(false);
  useFocusEffect(useCallback(() => {
    setHere(true);
    if (left.current) void now.current.reread();
    left.current = true;
    return () => { setHere(false); over(); };
  }, [over]));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (to) => { if (to === 'background') over(); });
    return () => sub.remove();
  }, [over]);

  const remove = (log: WeightLog) => {
    if (gone.some(isOf(log)) || waiting.current?.log.id === log.id) return;
    sendHeld();
    void HapticService.selection();
    waiting.current = { log, owner: ownerNow() };
    setHeld(waiting.current);
    setGone((all) => [...all, log]);
    setFailed((all) => all.filter((l) => l.id !== log.id));
    setNote(null);
  };
  const undo = () => {
    const item = take();
    if (item) setGone((all) => all.filter((l) => l.id !== item.log.id));
  };
  const again = () => {
    setFailed([]);
    setGone((all) => [...all, ...failed]);
    failed.forEach((log) => removalSent(send({ log, owner: ownerNow() })));
  };
  /** Null when it is done and the sheet may close. */
  const change = async (log: WeightLog, data: WeighInChange): Promise<NotSaved | null> => {
    try {
      const by = await ownerNow();
      await sendQueued(by, () => weightApi.change(log.id, data));
    } catch (err) {
      void HapticService.error();
      if (statusOf(err) !== 404) return whyNot(err);
      setGone((all) => [...all, log]);
      setNote('This weigh-in was removed already.');
      await forget(log);
      settled();
      return null;
    }
    void HapticService.success();
    onRows((rows) => rows.map((l) => (l.id !== log.id ? l
      : { ...l, weight: data.weight_lbs ?? l.weight, date: data.date ?? l.date, notes: data.notes === undefined ? l.notes : data.notes ?? '' }))
      .sort((a, b) => a.date.localeCompare(b.date)));
    setNote('Weigh-in changed.');
    settled();
    return null;
  };

  const noteOver = useCallback(() => setNote(null), []);
  const failOver = useCallback(() => setFailed([]), []);
  const timed = here && spoken === false;
  /** The dark line; its key makes the time, and what is spoken, begin anew for each weigh-in. */
  const line = held ? { key: held.log.id, text: 'Weigh-in removed.', action: 'Undo', onAction: undo, onTimeout: timed ? over : undefined }
    : failed.length ? { key: 'failed', text: 'That did not work. The weigh-in is still there.', action: 'Try again', onAction: again, onTimeout: timed ? failOver : undefined }
      : note ? { key: note, text: note, onTimeout: noteOver } : null;
  return { isGone: (log: WeightLog) => gone.some(isOf(log)), change, remove, line };
}
