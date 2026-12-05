/**
 * DM-PARITY-KIT-BODY-M (owner 203-D67, #ALM-E56: "make it exactly like its laready made in other spaces"): the stream of
 * a 1:1 chat, copied once from the space chat (screens/community/CommunitySpaceChatScreen.tsx at phone main 2457a096,
 * after m#1033 and m#1055 merged), so the four 1:1 chats read, open and move exactly as a space does:
 *   - day lines and the "New messages" line (the space screen :150-174): oldest to newest, a day line between days, the
 *     New line above the first live row by someone else after the read cursor; reversed for the inverted list;
 *   - the opening place (:185-239): at the message asked for, else at the New line, once per visit after the read
 *     cursor has answered, loading older pages (at most 10) until that row is loaded; tried again while the rows around
 *     it have not measured; a new message asked for starts the visit over (:275-284);
 *   - the pill (:241-254): someone else posts while the row that was newest is off screen; it goes once that row is seen;
 *     a closed chat has none;
 *   - read marks (:255-264): the newest live row seen, only while in front, after the chat opened in place, never while
 *     it is closed; a failed mark is tried again with the next row seen;
 *   - a quote's jump (:307-314): to the quoted row, lit for 1.5 s (:269-274).
 * The space's own parts stay there: its leave and thread lines (leaveMute.ts weaveStream) and its coach-only rules. The
 * chat hands the rows (its messages newest first, as the server pages them, and its rows still on the phone) and its read
 * cursor; nothing here reads or sends.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FlatList, ViewToken } from 'react-native';
import { featureFlags } from '../../../../config/featureFlags';
import type { VoiceOutboxItem } from '../../../../hooks/useVoiceOutbox';
import { isCoachRemoved } from '../removed/SpaceRemovedPlaceholder';
import { spaceDay } from '../SpaceChatRow';
import type { SpaceMessage } from '../spaceChatApi';
import type { PendingRow } from '../spaceChatOutbox';
import type { SpacePhotoRow } from '../spaceChatPhotos';

export type OneToOneItem =
  | { type: 'msg'; key: string; m: SpaceMessage }
  | { type: 'local'; key: string; r: PendingRow }
  | { type: 'voice'; key: string; v: VoiceOutboxItem; at: string }
  | { type: 'photo'; key: string; p: SpacePhotoRow }
  | { type: 'day'; key: string; label: string }
  | { type: 'new'; key: string };

/** The chat's pages as the stream needs them (a space reads them off its useInfiniteQuery). */
export interface OneToOneList {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  /** Pages loaded so far: the opening place loads at most 10 (300 rows), as a space does. */
  pageCount: number;
  fetchNextPage: () => unknown;
}

export interface OneToOneStreamInput {
  /** The chat's messages, newest first, as the server pages them. */
  messages: SpaceMessage[];
  /** Her rows still on the phone: texts (the outbox), photos and voice notes. */
  texts: PendingRow[];
  photos: SpacePhotoRow[];
  voices: Array<{ v: VoiceOutboxItem; at: string }>;
  viewerId: string | null;
  /** The read cursor (null: none, or the chat has no read route: no New line and no pill). */
  readCursor: { last_read_at: string | null } | null;
  /** The read cursor answered or failed: the opening place and read marks wait for it. */
  readSettled: boolean;
  /** The message to open at (a push or a link); else the New line. */
  openAt?: string;
  list: OneToOneList;
  /** In front: only then are rows marked read. */
  focused: boolean;
  closed: boolean;
  /** Resolves false when the mark did not land, so the next row seen tries again. */
  markRead?: (messageId: string) => Promise<boolean>;
}

// The kinds this page draws (LS-938R2 B2: a photo too); a coach's removal draws in place whatever the kind.
const kindDrawn = (m: SpaceMessage) => (m.kind === 'voice' ? featureFlags.communityVoiceNotes : m.kind === 'text' || m.kind === 'image');
export const live = (m: SpaceMessage): boolean =>
  kindDrawn(m) && !m.deleted && (m.kind === 'voice' ? !!m.voice_note : m.kind === 'image' || !!m.body);
const drawable = (m: SpaceMessage) => live(m) || (kindDrawn(m) && isCoachRemoved(m));

/** Seen: most of the row is on screen, or the row fills most of the screen (one taller than the screen). */
const VIEWABLE = [{ itemVisiblePercentThreshold: 60 }, { viewAreaCoveragePercentThreshold: 60 }];

export function useOneToOneStream(p: OneToOneStreamInput) {
  const { messages, texts, photos, voices, viewerId, readCursor, readSettled, openAt, list, focused, closed, markRead } = p;
  // Oldest -> newest with day lines and the New messages line, then reversed for the inverted list.
  const stream = useMemo(() => {
    const rows: Array<{ at: string; item: OneToOneItem; mine: boolean }> = [
      ...messages.filter(drawable).map((m) => ({ at: m.created_at, item: { type: 'msg', key: m.id, m } as OneToOneItem, mine: m.sender_user_id === viewerId })),
      ...texts.filter((r) => r.state !== 'sent' || !messages.some((m) => m.id === r.serverId))
        .map((r) => ({ at: r.createdAt, item: { type: 'local', key: r.localId, r } as OneToOneItem, mine: true })),
      ...voices.map(({ v, at }) => ({ at, item: { type: 'voice', key: v.id, v, at } as OneToOneItem, mine: true })),
      ...photos.filter((x) => x.state !== 'sent' || !messages.some((m) => m.id === x.serverId))
        .map((x) => ({ at: x.createdAt, item: { type: 'photo', key: x.id, p: x } as OneToOneItem, mine: true })),
    ].sort((a, b) => a.at.localeCompare(b.at));
    const lastRead = readCursor?.last_read_at ?? null;
    const out: OneToOneItem[] = [];
    let day = '';
    let newDrawn = false;
    for (const row of rows) {
      const d = spaceDay(row.at);
      if (d !== day) { day = d; out.push({ type: 'day', key: `day-${row.at}`, label: d }); }
      if (lastRead && !newDrawn && !row.mine && row.item.type === 'msg' && live(row.item.m) && row.at > lastRead) {
        newDrawn = true;
        out.push({ type: 'new', key: 'new-line' });
      }
      out.push(row.item);
    }
    return out.reverse();
  }, [messages, texts, readCursor, viewerId, voices, photos]);

  // Open at the message asked for, else at the New messages line, once per visit after the read cursor has answered.
  // Older pages load first until that row is loaded (the asked-for row, or the oldest unread one) or there are none.
  const listRef = useRef<FlatList<OneToOneItem>>(null);
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const [placed, setPlaced] = useState(false);
  const [seenRows, setSeenRows] = useState<ReadonlySet<string>>(() => new Set());
  const [seenTall, setSeenTall] = useState<ReadonlySet<string>>(() => new Set());
  const seen = useMemo(() => new Set([...seenRows, ...seenTall]), [seenRows, seenTall]);
  const viewPairs = useRef([setSeenRows, setSeenTall].map((set, i) => ({
    viewabilityConfig: VIEWABLE[i],
    onViewableItemsChanged: ({ viewableItems }: { viewableItems: ViewToken[] }) => set(new Set(viewableItems.map((v) => v.key))),
  }))).current;
  // The row to open at, tried again (a few frames at most) while the rows around it have not measured yet; the row a
  // quote scrolls to, while that scroll is on its way. Both are this visit's: a new message asked for starts it over.
  const visit = useRef({ openAt, tries: 0, jumping: null as number | null });
  const placedRef = useRef(false);
  placedRef.current = placed;
  const toRow = useCallback((index: number) => listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false }), []);
  const onPlaceFailed = useCallback((info: { index: number; averageItemLength: number }) => {
    const v = visit.current;
    listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
    // A quote's message far off screen: once more, once the guess has brought its rows in.
    if (v.jumping === info.index) {
      v.jumping = null;
      setTimeout(() => { if (visit.current === v) listRef.current?.scrollToIndex({ index: info.index, viewPosition: 0.5, animated: true }); }, 100);
      return;
    }
    if (v.tries >= 5) return;
    v.tries += 1;
    setTimeout(() => { if (visit.current === v && !placedRef.current) toRow(info.index); }, 50);
  }, [toRow]);
  useEffect(() => {
    if (target !== undefined || !readSettled || stream.length === 0) return;
    const lastRead = readCursor?.last_read_at;
    const oldest = messages[messages.length - 1];
    const short = openAt ? !stream.some((i) => i.key === openAt) : !!lastRead && !!oldest && oldest.created_at > lastRead;
    // At most 10 pages (300 rows): past that the line sits above the oldest row loaded (C, edge, deferred to 10k clients).
    if (short && list.hasNextPage && list.pageCount < 10) {
      if (!list.isFetchingNextPage) void list.fetchNextPage();
      return;
    }
    const index = stream.findIndex((i) => (openAt ? i.key === openAt : i.type === 'new'));
    const v = visit.current;
    setTarget(index > 0 ? stream[index].key : null);
    // Else at the newest rows, where a fresh open starts (the newest message asked for, one not held here, nothing unread).
    requestAnimationFrame(() => {
      if (visit.current !== v) return;
      if (index > 0) toRow(index);
      else listRef.current?.scrollToOffset({ offset: 0, animated: false });
    });
  }, [stream, openAt, target, readSettled, readCursor, messages, list, toRow]);
  // In place once the row it opened at is on screen (or the person scrolls); only then do read marks count.
  useEffect(() => { if (!placed && (target === null || (!!target && seen.has(target)))) setPlaced(true); }, [placed, target, seen]);

  // The pill: someone else posts while the row that was newest is off screen; it goes once the newest row is seen. A
  // closed chat has none and nothing lights it; open again, it starts as on a fresh open.
  const [pill, setPill] = useState(false);
  const newest = messages.find(live);
  const prevNewest = useRef<{ id: string; at: string } | undefined>(undefined);
  useEffect(() => {
    if (closed) { prevNewest.current = undefined; setPill(false); return; }
    if (!newest || newest.id === prevNewest.current?.id) return;
    const prev = prevNewest.current;
    prevNewest.current = { id: newest.id, at: newest.created_at };
    // Only a newer row: a removal that leaves an older row newest is not a new message.
    if (prev !== undefined && newest.created_at > prev.at && !seen.has(prev.id) && newest.sender_user_id !== viewerId) setPill(true);
  }, [newest, seen, viewerId, closed]);
  useEffect(() => { if (newest && seen.has(newest.id)) setPill(false); }, [newest, seen]);
  // Read up to the newest row actually on screen; a failed mark is tried again with the next one seen. None while closed.
  const newestSeen = placed && focused && !closed && markRead ? messages.find((m) => live(m) && seen.has(m.id)) : undefined;
  const marked = useRef('');
  useEffect(() => {
    if (!newestSeen || !markRead || newestSeen.created_at <= (marked.current || readCursor?.last_read_at || '')) return;
    const before = marked.current;
    marked.current = newestSeen.created_at;
    void markRead(newestSeen.id).then((ok) => { if (!ok && marked.current === newestSeen.created_at) marked.current = before; });
  }, [newestSeen, markRead, readCursor]);

  // The row a quote just scrolled to.
  const [lit, setLit] = useState<string | null>(null);
  useEffect(() => {
    if (!lit) return undefined;
    const t = setTimeout(() => setLit(null), 1500);
    return () => clearTimeout(t);
  }, [lit]);
  // A new message asked for opens the page again at it, as a fresh open: the place, its retries, a quote's scroll on its
  // way and the row it lit start over. What the chat holds (its rows, read marks, pill, sheets, reply) stays.
  useEffect(() => {
    if (visit.current.openAt === openAt) return;
    visit.current = { openAt, tries: 0, jumping: null };
    setTarget(undefined);
    setPlaced(false);
    setLit(null);
  }, [openAt]);
  const loaded = useMemo(() => new Set(stream.map((i) => i.key)), [stream]);
  const jump = useCallback((id: string) => {
    const index = stream.findIndex((i) => i.key === id);
    if (index < 0) return;
    visit.current.jumping = index;
    listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
    setLit(id);
  }, [stream]);
  const toNewest = useCallback(() => { listRef.current?.scrollToOffset({ offset: 0, animated: true }); setPill(false); }, []);

  return { stream, listRef, viewPairs, onPlaceFailed, setPlaced, pill, toNewest, loaded, jump, lit };
}
