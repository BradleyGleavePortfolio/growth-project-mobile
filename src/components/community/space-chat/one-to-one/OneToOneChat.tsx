/**
 * DM-PARITY-KIT-BODY-M (owner 203-D67, #ALM-E56: "DM's should be as close to spaces as possible ... make it exactly like
 * its laready made in other spaces"): the body every 1:1 chat will share (the client's and the coach's coaching chat,
 * client-to-client DMs and the coach's community DMs), copied once from the space chat (CommunitySpaceChatScreen.tsx at
 * phone main 2457a096, after m#1033 and m#1055 merged). It draws the space's own parts and nothing else: SpaceChatRow,
 * DayLine, NewMessagesLine and SpaceChatComposer, the New messages pill, the hold sheet (SpaceMessageSheet: Reply, Copy,
 * Report, Block {name}) and the Studio closed bar, in the space's words; the stream itself is useOneToOneStream.
 *   - Rows (the space screen :331-381): her rows still on the phone (texts, photos, voice notes) with Sending…, the
 *     waiting marks, Not sent, Try again and Delete; the server's rows with the quote that jumps to its message, Reply
 *     and Copy (a haptic, read when it runs, :303-306) as the row's actions, and the ••• menu: SafetyMenu with this
 *     chat's place and transport (DM-PARITY-KIT-PROPS-M: the app's existing 1:1 words; the chat's report and block).
 *   - The hold sheet (:614-634): Report and Block run the held row's SafetyMenu (no •••), with the same place and
 *     transport; no Block on the viewer's coach (SafetyMenu's rule).
 *   - Closed (:432-436, :570-574): the Studio closed bar where the box was, the keyboard down and the bar said once; her
 *     rows still on the phone stay where they are as Not sent (a waiting row cannot go out now), never vanishing, with
 *     Delete and no Try again (FIX-KBM-1: the server refuses it while closed).
 *   - No keyboard view and no keyboard listener: each 1:1 screen keeps its own KeyboardAvoidingView with
 *     useScreenAreaKeyboardOffset (screenAreaCensus) and hands the bottom inset to keep clear (bottomInset).
 * Space only, not copied: the header, the leave and thread lines and rows, the coach-only band and the welcome chip,
 * Space info, Back to spaces and "Messages in this space are hidden.". No screen draws this yet (the next rows move the
 * four chats onto it, one each).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, Keyboard, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { isEffectivelyOnline, useNetworkStatus } from '../../../../hooks/useNetworkStatus';
import type { VoiceOutboxItem } from '../../../../hooks/useVoiceOutbox';
import { CLOSED_LINE, ConversationClosedLine } from '../../../messaging/ConversationClosed';
import SafetyMenu, { type SafetyMenuHandle, type SafetyMenuPlace, type SafetyMenuTransport } from '../../SafetyMenu';
import { markVoiceNoteReported, useReportedVoiceNotes } from '../../VoiceReportedFold';
import { formatDuration } from '../../voiceFormat';
import SpaceChatComposer from '../SpaceChatComposer';
import SpaceChatRow, { DayLine, NewMessagesLine, SMALL_GREY, type SpaceRowMenu } from '../SpaceChatRow';
import SpaceMessageSheet from '../SpaceMessageSheet';
import { firstLine, photoLine, quoteOf, quoteOfTarget, voiceLine } from '../SpaceReplyQuote';
import { spaceRemovedLine } from '../removed/SpaceRemovedPlaceholder';
import type { SpaceMessage } from '../spaceChatApi';
import { spaceOutbox, type PendingRow, type PendingState, type SpaceReplyTarget } from '../spaceChatOutbox';
import { discardSpacePhoto, retrySpacePhoto, type SpacePhotoRow } from '../spaceChatPhotos';
import { live, useOneToOneStream, type OneToOneItem, type OneToOneList } from './useOneToOneStream';
import { colors, forestPop as fp, radius, spacing, typography } from '../../../../theme/tokens';

export type { OneToOneList } from './useOneToOneStream';

/** Who is reading: her rows on the phone carry her name and tile; her coach is never offered Block. */
export interface OneToOneViewer { id: string; name: string; isCoach: boolean; coachId?: string | null }

/** Her rows still on the phone for this chat. */
export interface OneToOnePending {
  /** Texts in the outbox under this chat's key (useSpaceOutbox(chatKey)); Try again and Delete go back to the outbox. */
  texts: PendingRow[];
  /** Photos under this chat's key (useSpacePhotos); Try again and Delete are the photo queue's own. */
  photos?: SpacePhotoRow[];
  /** Voice notes still on the phone, with their outbox's Try again and Delete. */
  voice?: { rows: Array<{ v: VoiceOutboxItem; at: string }>; retry: (id: string) => void; discard: (id: string) => void };
}

export interface OneToOneChatProps {
  /** The outbox's chat key (one-to-one/chatTransports.ts: `dm:<id>` or `cc:<id>`). */
  chatKey: string;
  /** The chat's messages, newest first, as the server pages them (names, tiles and the Coach chip from the screen). */
  messages: SpaceMessage[];
  pending: OneToOnePending;
  viewer: OneToOneViewer;
  /** The message to open at (a push or a link); else the New messages line, else the newest rows. */
  openAt?: string;
  /** A text (with the message it answers) to the chat's outbox. */
  onSend: (body: string, reply?: SpaceReplyTarget) => void;
  /** The chat's report and block routes (SafetyMenu's transport). */
  transport?: SafetyMenuTransport;
  /** Which of the app's existing 1:1 words the menu's confirms and "Report sent" use. */
  place: Exclude<SafetyMenuPlace, 'space'>;
  /** The box's slots: the + (photos) and the mic, each left out in reply mode, as a space does. */
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  list: OneToOneList;
  /** The read cursor; unset where the chat has no read route (no New line, no pill, no marks). */
  readCursor?: { last_read_at: string | null } | null;
  readSettled?: boolean;
  markRead?: (messageId: string) => Promise<boolean>;
  /** The chat is closed to her (a block either way, a refusal): the closed bar, no box, her rows kept as Not sent. */
  closed?: boolean;
  /** The server let her in on this visit (never a page restored from the cache): only then the box. */
  canPost?: boolean;
  focused?: boolean;
  /** Reply in the sheet and on the rows (off where the chat's server has no reply yet). */
  canReply?: boolean;
  /** Her own message deleted for both (SafetyMenu's Delete, confirmed first). */
  onDelete?: (m: SpaceMessage) => Promise<void>;
  onBlocked?: (userId: string) => void;
  refreshAfterBlock?: (userId: string) => Promise<void> | void;
  draftKey?: string;
  maxLength?: number;
  /** The bottom safe area to keep clear while the keyboard is down (the screen's own keyboard view knows when). */
  bottomInset?: number;
  loading?: boolean;
  /** The chat did not load: its words and Try again. */
  failure?: { message: string; onRetry: () => void } | null;
  /** Drawn while the chat has no rows. */
  empty?: React.ReactNode;
}

/** A closed chat cannot send: a row waiting to go is Not sent. */
const shownState = <S extends PendingState | SpacePhotoRow['state'] | VoiceOutboxItem['status']>(state: S, closed: boolean): S | 'failed' =>
  (closed && state === 'waiting' ? 'failed' : state);

/** FIX-KBM-1 (LO-1066 B2): another chat handed to the body is a fresh open, as a space is mounted once per space
 *  (CommunitySpaceChatScreen.tsx:108-114): a push tap keeps the chat's route and swaps its params (pushTapRouter.ts:438-440),
 *  so the chat's key starts every piece of per-chat state over (reply, the sheet, the opening place, the read mark, the pill). */
export default function OneToOneChat(p: OneToOneChatProps): React.ReactElement {
  return <Body key={p.chatKey} {...p} />;
}

function Body(p: OneToOneChatProps): React.ReactElement {
  const { messages, pending, viewer, place, transport, closed = false, canPost = true, focused = true, canReply = true } = p;
  const isOnline = isEffectivelyOnline(useNetworkStatus());
  // FIX-KBM-1 (LS-1066 B1): a message's words go with it, as in a space (useSpaceChat.ts:120-137, FR-909). It is gone once
  // its row comes back deleted or removed, a row quotes it as gone, or a read leaves it out: newer than the oldest row
  // loaded, or with the whole chat loaded (a read that let her in on this visit, canPost, with no older page). A message
  // older than the rows loaded is never gone for that alone. Then reply mode on it ends, her reply on the phone quotes
  // "Message removed", and the outbox keeps only its id for this chat. A closed chat keeps its rows, and so their words.
  const whole = canPost && !p.loading && !p.failure && !p.list.hasNextPage;
  const isGone = useMemo(() => {
    const gone = new Set<string>();
    const shown = new Set<string>();
    let oldest = '';
    for (const m of messages) {
      shown.add(m.id);
      if (m.deleted) gone.add(m.id);
      if (m.parent?.gone) gone.add(m.parent.id);
      if (!oldest || m.created_at < oldest) oldest = m.created_at;
    }
    return (t: SpaceReplyTarget) => !!t.gone || gone.has(t.id) || (!shown.has(t.id) && (whole || (!!t.at && !!oldest && t.at > oldest)));
  }, [messages, whole]);
  const texts = useMemo(() => pending.texts.map((r) => (r.reply && !r.reply.gone && isGone(r.reply)
    ? { ...r, reply: { id: r.reply.id, body: '', authorLabel: '', gone: true } } : r)), [pending.texts, isGone]);
  const { chatKey } = p;
  useEffect(() => { spaceOutbox.forget((r) => r.cohortId === chatKey && !!r.reply && isGone(r.reply)); }, [pending.texts, isGone, chatKey]);
  const s1 = useOneToOneStream({
    messages, texts, photos: pending.photos ?? [], voices: pending.voice?.rows ?? [], viewerId: viewer.id,
    readCursor: p.readCursor ?? null, readSettled: p.readSettled ?? true, openAt: p.openAt, list: p.list, focused, closed,
    markRead: p.markRead,
  });
  const { stream, listRef, jump, loaded, lit } = s1;
  const myName = useMemo(() => messages.find((m) => m.sender_user_id === viewer.id)?.sender?.name ?? viewer.name, [messages, viewer]);

  // The message a reply answers and the row whose sheet is open, only while that message is still readable here.
  const [reply, setReplyState] = useState<SpaceReplyTarget | null>(null);
  const [heldId, setHeld] = useState<string | null>(null);
  const replying = reply && !closed && !isGone(reply) ? reply : null;
  const held = heldId && !closed ? messages.find((m) => m.id === heldId && !m.deleted) : undefined;
  useEffect(() => { if (reply && !replying) setReplyState(null); }, [reply, replying]);
  useEffect(() => { if (heldId && !held) setHeld(null); }, [heldId, held]);
  const setReply = setReplyState;
  // Copy and Reply run from the sheet after it closes on iOS: they read the message as it is then, not when held.
  const now = useRef<(id: string) => SpaceMessage | undefined>(() => undefined);
  now.current = (id) => (closed ? undefined : messages.find((m) => m.id === id && !m.deleted));

  // What Reply answers: the row, or on a reply the first message of its thread (one level, as a Slack thread). None
  // where the server would refuse it: a message gone, a closed chat, a box she does not have.
  const replyTo = useCallback((m: SpaceMessage): SpaceReplyTarget | null => {
    if (!canReply || !canPost || closed || m.deleted) return null;
    if (m.parent || m.parent_message_id) {
      const q = quoteOf(m.parent ?? null);
      const root = m.parent ? messages.find((x) => x.id === m.parent?.id) : undefined;
      return m.parent && q && !q.gone
        ? { id: m.parent.id, authorLabel: q.name, body: q.text, authorId: root?.sender_user_id, at: root?.created_at } : null;
    }
    const body = m.kind === 'voice' ? voiceLine(m.voice_note?.duration_ms ?? 0)
      : m.kind === 'image' ? photoLine(m.body) : firstLine(m.body);
    return { id: m.id, authorLabel: m.sender?.name ?? '', body, authorId: m.sender_user_id, at: m.created_at };
  }, [canReply, canPost, closed, messages]);
  // Closed, no Copy at all (FIX-KBM-1, LO-1066 B1): it would read nothing (now answers none), so it would do nothing.
  const copyOf = useCallback((m: SpaceMessage) => (!closed && m.kind === 'text' && m.body && !m.deleted ? () => {
    const body = now.current(m.id)?.body;
    if (body) void Clipboard.setStringAsync(body).then(() => HapticService.success(), () => undefined);
  } : undefined), [closed]);

  // The row's •••: SafetyMenu with this chat's place and transport (Delete on her own rows, Report and Block on theirs).
  const { onDelete, onBlocked, refreshAfterBlock } = p;
  const menuOf = useCallback((m: SpaceMessage) => (x: SpaceRowMenu) => (
    <SafetyMenu
      targetType="message" targetId={m.id} authorUserId={m.sender_user_id} authorName={m.sender?.name ?? ''}
      viewerUserId={viewer.id} viewerCoachId={m.sender?.is_coach && !x.isOwn ? m.sender_user_id : viewer.coachId}
      contentNoun={m.voice_note ? 'voice note' : 'message'} context={x.context} reported={x.reported} onReported={x.onReported}
      onDelete={x.isOwn && onDelete ? () => onDelete(m) : undefined} onBlocked={onBlocked}
      place={place} transport={transport} refreshAfterBlock={refreshAfterBlock} testID={x.testID}
    />
  ), [viewer, place, transport, onDelete, onBlocked, refreshAfterBlock]);
  // Closed, a server row has no ••• and no hold (OPERATOR RULING 7427335938): a menu that draws nothing, never none at
  // all, which would bring the space's own SafetyMenu (place 'space', no transport).
  const noMenu = useCallback(() => null, []);

  const renderItem = useCallback(({ item }: { item: OneToOneItem }) => {
    if (item.type === 'day') return <DayLine label={item.label} />;
    if (item.type === 'new') return <NewMessagesLine />;
    if (item.type === 'local') {
      const r = item.r;
      return (
        <SpaceChatRow
          id={r.localId} name={myName} isCoach={viewer.isCoach} createdAt={r.createdAt} body={r.body}
          authorId={viewer.id} state={shownState(r.state, closed)} retry={!closed} onRetry={() => spaceOutbox.retry(r.localId)} onDiscard={() => spaceOutbox.discard(r.localId)}
          viewerUserId={viewer.id} offline={!isOnline} rejected={r.reason === 'rejected'}
          quote={r.reply ? quoteOfTarget(r.reply) : null}
        />
      );
    }
    if (item.type === 'photo') {
      const x = item.p;
      return (
        <SpaceChatRow
          id={x.id} name={myName} isCoach={viewer.isCoach} createdAt={x.createdAt} body={null} image={{ url: x.uri, width: x.width, height: x.height }}
          authorId={viewer.id} state={x.state} retry={!closed} onRetry={() => retrySpacePhoto(x.id)} onDiscard={() => discardSpacePhoto(x.id)}
          viewerUserId={viewer.id} offline={!isOnline}
        />
      );
    }
    if (item.type === 'voice') {
      const v = item.v;
      return (
        <SpaceChatRow
          id={v.id} name={myName} isCoach={viewer.isCoach} createdAt={item.at} body={null}
          voice={{ id: v.id, duration_ms: v.input.durationMs, waveform_peaks: v.peaks }} localUri={v.input.uri}
          authorId={viewer.id} state={shownState(v.status, closed)} progress={v.progress}
          onRetry={() => pending.voice?.retry(v.id)} onDiscard={() => pending.voice?.discard(v.id)}
          viewerUserId={viewer.id} offline={!isOnline}
        />
      );
    }
    const m = item.m;
    const answer = replyTo(m);
    const copy = copyOf(m);
    const parentId = m.parent && !m.parent.gone && loaded.has(m.parent.id) ? m.parent.id : null;
    return (
      <SpaceChatRow
        id={m.id} name={m.sender?.name ?? ''} avatarUrl={m.sender?.avatar_url} isCoach={!!m.sender?.is_coach}
        createdAt={m.created_at} body={m.body} voice={m.voice_note} authorId={m.sender_user_id}
        image={m.kind === 'image' ? m.image ?? null : undefined}
        viewerUserId={viewer.id} viewerCoachId={viewer.coachId} offline={!isOnline}
        menu={closed ? noMenu : menuOf(m)} removed={spaceRemovedLine(m, viewer.id)}
        quote={quoteOf(m.parent ?? null)} onQuote={parentId ? () => jump(parentId) : undefined}
        onHold={!closed && (answer || copy || m.sender_user_id !== viewer.id) ? () => { Keyboard.dismiss(); setHeld(m.id); } : undefined}
        onReply={answer ? () => setReply(answer) : undefined} onCopy={copy} held={held?.id === m.id || lit === m.id}
      />
    );
  }, [myName, viewer, closed, isOnline, pending.voice, replyTo, copyOf, loaded, jump, menuOf, noMenu, held, lit, setReply]);

  // The sheet's Report and Block run the held row's own SafetyMenu flows (no •••), kept from the tap until another is
  // chosen or the row leaves (a block, a delete, a closed chat).
  const heldNow = held && live(held) ? held : undefined;
  const heldReply = heldNow ? replyTo(heldNow) : null;
  const reportedIds = useReportedVoiceNotes();
  const reportIdOf = (m: SpaceMessage) => (m.voice_note ? m.voice_note.id : m.id);
  const heldTheirs = heldNow && heldNow.sender_user_id !== viewer.id ? heldNow : undefined;
  const heldCoach = !!heldTheirs && (!!heldTheirs.sender?.is_coach || heldTheirs.sender_user_id === viewer.coachId);
  const [safety, setSafety] = useState<{ id: string; to: 'reasons' | 'block'; n: number } | null>(null);
  const safetyMenu = useRef<SafetyMenuHandle>(null);
  const safetyOf = (m: SpaceMessage, to: 'reasons' | 'block') => () => setSafety((was) => ({ id: m.id, to, n: (was?.n ?? 0) + 1 }));
  const safetyFound = safety ? messages.find((m) => m.id === safety.id) : undefined;
  const safetyNow = safetyFound && live(safetyFound) && !closed ? safetyFound : undefined;
  useEffect(() => {
    if (safety?.to === 'block') safetyMenu.current?.block();
    else if (safety) safetyMenu.current?.open('reasons');
  }, [safety]);

  // The keyboard goes down with the box, and the closed bar is said once.
  useEffect(() => {
    if (!closed) return;
    Keyboard.dismiss();
    AccessibilityInfo.announceForAccessibility?.(CLOSED_LINE);
  }, [closed]);

  const inset = p.bottomInset ?? 0;
  const rows = stream.length > 0;
  return (
    <View style={s.flex} testID="one-to-one-chat">
      {p.failure && !rows ? (
        <View style={s.center} testID="space-chat-error">
          <Ionicons name={isOnline ? 'alert-circle-outline' : 'cloud-offline-outline'} size={28} color={SMALL_GREY} />
          <Text style={s.muted}>{p.failure.message}</Text>
          <TouchableOpacity onPress={p.failure.onRetry} accessibilityRole="button" accessibilityLabel="Try again" style={s.retry} testID="space-chat-reload">
            <Text style={s.retryLabel}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : p.loading && !rows ? (
        <View style={s.center} testID="space-chat-loading"><ActivityIndicator color={fp.forest} /></View>
      ) : !rows ? (
        <ScrollView style={s.flex} contentContainerStyle={s.stream} keyboardShouldPersistTaps="handled" testID="space-chat-empty">
          {p.empty ?? null}
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          inverted
          data={stream}
          keyExtractor={(i) => i.key}
          renderItem={renderItem}
          viewabilityConfigCallbackPairs={s1.viewPairs}
          onScrollBeginDrag={() => s1.setPlaced(true)}
          keyboardShouldPersistTaps="handled"
          onEndReached={() => { if (p.list.hasNextPage && !p.list.isFetchingNextPage) void p.list.fetchNextPage(); }}
          onEndReachedThreshold={0.4}
          onScrollToIndexFailed={s1.onPlaceFailed}
          contentContainerStyle={s.stream}
          testID="space-chat-list"
        />
      )}
      {s1.pill && p.readCursor && !closed ? (
        <TouchableOpacity onPress={s1.toNewest} accessibilityRole="button" accessibilityLabel="New messages" style={s.pill} testID="space-chat-pill">
          <Ionicons name="arrow-down" size={16} color={fp.onDeep} />
          <Text style={s.pillText}>New messages</Text>
        </TouchableOpacity>
      ) : null}
      {closed ? (
        <View style={[s.closedDock, inset ? { paddingBottom: spacing.sm + inset } : null]}>
          <ConversationClosedLine studio testID="space-chat-no-access" style={s.closedLine} />
        </View>
      ) : canPost ? (
        <SpaceChatComposer
          cohortId={p.chatKey}
          draftKey={p.draftKey}
          maxLength={p.maxLength}
          onSend={(body) => { p.onSend(body, replying ?? undefined); setReply(null); }}
          bottomInset={inset}
          reply={replying}
          onReply={setReply}
          trailing={p.trailing && !replying ? p.trailing : undefined}
          leading={p.leading ? (replying ? <View /> : p.leading) : undefined}
        />
      ) : null}
      {heldNow ? (
        <SpaceMessageSheet onClose={() => setHeld(null)} onCopy={copyOf(heldNow)}
          onReply={heldReply ? () => setReply(heldReply) : undefined}
          onReport={heldTheirs && !reportedIds.has(reportIdOf(heldTheirs)) ? safetyOf(heldTheirs, 'reasons') : undefined}
          onBlock={heldTheirs && heldTheirs.sender_user_id && !heldCoach ? safetyOf(heldTheirs, 'block') : undefined}
          blockName={heldTheirs ? heldTheirs.sender?.name?.trim() || 'this member' : undefined} />
      ) : null}
      {safety && safetyNow ? (
        <SafetyMenu
          key={`${safetyNow.id}-${safety.n}`} ref={safetyMenu} trigger={false}
          targetType="message" targetId={safetyNow.id} authorUserId={safetyNow.sender_user_id} authorName={safetyNow.sender?.name ?? ''}
          viewerUserId={viewer.id}
          viewerCoachId={safetyNow.sender?.is_coach && safetyNow.sender_user_id !== viewer.id ? safetyNow.sender_user_id : viewer.coachId}
          contentNoun={safetyNow.voice_note ? 'voice note' : 'message'}
          context={{ name: safetyNow.sender?.name ?? '', detail: safetyNow.voice_note ? `voice note · ${formatDuration(safetyNow.voice_note.duration_ms)}`
            : safetyNow.kind === 'image' ? photoLine(safetyNow.body) : (safetyNow.body ?? '') }}
          reported={reportedIds.has(reportIdOf(safetyNow))} onReported={() => markVoiceNoteReported(reportIdOf(safetyNow))}
          onBlocked={onBlocked} place={place} transport={transport} refreshAfterBlock={refreshAfterBlock}
          testID={`space-chat-report-${safetyNow.id}`}
        />
      ) : null}
    </View>
  );
}

// The space screen's own measures (CommunitySpaceChatScreen.tsx :655-698 at 2457a096) for the parts copied here.
const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bone },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  muted: { ...typography.body, color: SMALL_GREY, textAlign: 'center' },
  retry: { minHeight: 44, paddingHorizontal: spacing.lg, justifyContent: 'center', borderRadius: radius.button, borderWidth: 1, borderColor: fp.deep },
  retryLabel: { ...typography.bodyMd, color: fp.deep },
  stream: { paddingVertical: spacing.sm },
  pill: {
    position: 'absolute', alignSelf: 'center', bottom: 88, flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.chip, backgroundColor: fp.deep,
  },
  pillText: { ...typography.bodyMd, color: fp.onDeep },
  closedDock: { alignItems: 'center', paddingTop: 14, paddingBottom: spacing.sm, paddingHorizontal: 20, backgroundColor: colors.bone, borderTopWidth: 1, borderTopColor: fp.sageLine },
  closedLine: { borderTopWidth: 0, backgroundColor: colors.bone, minHeight: 36, paddingVertical: 0, paddingHorizontal: 0, alignSelf: 'stretch' },
});
