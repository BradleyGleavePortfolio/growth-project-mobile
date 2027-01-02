/**
 * Hooks over the Style B outbox (services/messageOutbox, C3B-THREAD-R1). They run while `outboxOn()`: featureFlags.c3StyleB
 * (every send) or shareSendV1 (SHARE-B: a share card, either thread style).
 *
 * useMessageOutboxDrain, mounted once by ClientNavigator next to useAiWithdrawalDrain: sends the signed-in client's
 * waiting messages when the app opens, when the signal returns and when the app comes back to the foreground, whether
 * or not the thread is open. These are the moments the food log queue (useFoodLogQueueSync) and the workout queue
 * (triggerWorkoutSync in RootNavigator) already use. Its cleanup (sign-out, another account) drops the copy in memory.
 *
 * useMessageOutbox: the thread's live view of the outbox, and each send result for the screen to show.
 * useOwnPhotos: the phone's own files of the photos that page sent, until the server's pictures stand in their place.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  drainOutbox,
  hydrateOutbox,
  outboxOn,
  readOutbox,
  releaseOutbox,
  subscribeOutbox,
  type OutboxEvent,
  type OutboxItem,
} from '../services/messageOutbox';
import { hold, letGo, uri } from '../services/chatPhotos';
import type { Row } from '../components/messaging/threadPage';
import { useCurrentUser } from './useCurrentUser';
import { isEffectivelyOnline, useNetworkStatus } from './useNetworkStatus';

export function useMessageOutboxDrain(): void {
  const uid = useCurrentUser()?.id ?? null;
  const online = isEffectivelyOnline(useNetworkStatus());
  useEffect(() => {
    if (outboxOn() && uid && online) void drainOutbox(uid);
  }, [uid, online]);
  useEffect(() => {
    if (!outboxOn() || !uid) return undefined;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void drainOutbox(uid);
    });
    return () => {
      sub.remove();
      releaseOutbox();
    };
  }, [uid]);
}

export function useMessageOutbox(uid: string | null | undefined, onEvent: (event: OutboxEvent) => void): OutboxItem[] {
  const [list, setList] = useState<OutboxItem[]>(() => (uid ? readOutbox(uid) : []));
  const handler = useRef(onEvent);
  handler.current = onEvent;
  useEffect(() => {
    if (!uid) return undefined;
    const off = subscribeOutbox((next, event) => {
      setList(next);
      if (event) handler.current(event);
    });
    void hydrateOutbox(uid).then(() => setList(readOutbox(uid)));
    return off;
  }, [uid]);
  return list;
}

/** How many open pages show a message's files: the chat can stand open in two tabs, and the files go with the last one. */
const showing = new Map<string, number>();
type SentRow = Row & { v2?: { client_message_id: string | null } };
/**
 * CHAT-PHOTO-M: what puts the phone's own files into a row whose photos this page sends or sent. The page holds them from
 * the moment their message is in the line, so no picture goes empty when the server's row takes the place of the waiting
 * one. It lets them go when the server's pictures are there, when the message left the page and when the page closes.
 */
export function useOwnPhotos<M extends SentRow>(uid: string | null | undefined, line: OutboxItem[], rows: M[]): (row: M) => M {
  const own = useRef(new Map<string, string[]>()).current;
  const [drawn, draw] = useState(0);
  const release = useCallback((key: string) => {
    const names = own.get(key);
    if (!names) return;
    own.delete(key);
    const others = (showing.get(key) ?? 1) - 1;
    if (others) showing.set(key, others);
    else if (showing.delete(key)) letGo(uid ?? '', names);
  }, [uid, own]);
  useEffect(() => {
    line.forEach(({ key, photos }) => {
      if (!uid || !photos || own.has(key)) return;
      const names = photos.map((p) => p.name);
      own.set(key, names);
      showing.set(key, (showing.get(key) ?? 0) + 1);
      hold(uid, names);
    });
    const here = new Set([...line.map((i) => i.key), ...rows.map((m) => m.v2?.photos && m.v2.client_message_id)]);
    [...own.keys()].filter((key) => !here.has(key)).forEach(release);
  }, [uid, line, rows, own, release]);
  useEffect(() => () => [...own.keys()].forEach(release), [own, release]);
  return useCallback((row: M): M => {
    const [photos, key] = [row.v2?.photos, row.v2?.client_message_id];
    const names = key && photos ? own.get(key) ?? line.find((i) => i.key === key)?.photos?.map((p) => p.name) : undefined;
    if (!uid || !key || !photos || !names) return row;
    const there = () => { release(key); draw((n) => n + 1); };
    return { ...row, v2: { ...row.v2, photos: { ...photos, own: { uris: names.map((name) => uri(uid, name)), there } } } };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- drawn: a file that was let go is drawn no more
  }, [uid, line, own, release, drawn]);
}
