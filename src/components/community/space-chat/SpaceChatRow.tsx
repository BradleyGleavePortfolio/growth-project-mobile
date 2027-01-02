/**
 * SC-M1 (agent 168), FX-871 (agent 169): one row of the space chat, as GOAL 9 draws it (CHAT-LOOK-M, the owner's goal
 * pictures of 12-27). Rounded-square tile (members on the greens, the coach forest with a gold initial), the name exactly
 * as the server sends it, level with the tile's top, the Coach mark (VN-M1) on the coach's rows, the time ("8:02"; a
 * screen reader hears "8:02 am"), then the content 2 pt under the name. Each message kind draws in one place
 * (MessageBody): text unboxed, voice on m#848's player via SpaceVoiceNote (New / Played, SC-M2); a later kind adds a case.
 * Rows the viewer sent carry the send state beside the name (mockup 03 / 04): Sending..., and waiting offline the voice
 * card's two marks, the small circle and the struck wifi (owner 7 A, TEXT-PENDING-M), keep the text at full contrast
 * (FR-871 Sol B4: no fade); Not sent has Try again (the same Idempotency-Key)
 * and Delete. CHAT-LOOK-M: no dots on a message. A press and hold opens the screen's sheet, which has Report, Block, Delete
 * and the coach's Remove; the same are the row's screen reader actions. A row still on the phone answers a hold by asking
 * to delete it from the phone (FR-871R5, m#879 Opus B3 / Sol B4); one on its way or already taken by the server does not,
 * until the server row takes its place (FR-871R7, Sol B879-3).
 * REMOVED-BY-M2 (agent 175): a row the coach removed keeps its head and draws SpaceRemovedPlaceholder's one line in
 * place of the content, with no menu (owner #174-4).
 * SC-M3 (agent 184): a reply carries its quote above its content (SpaceReplyQuote). The row is lit while its sheet is
 * open; screen readers hear the quote first in its one label.
 * DM-PARITY-KIT-PROPS-M (owner 203-D67): for the 1:1 chats, optional `menu` (their own •••, at the row's right),
 * `edited` / `pinned` (the Style B thread's "Pinned" and "Edited" by the time, spoken after the message), `card` /
 * `drafted` (slots under the message, said after it) and `voiceKey` (what a reported voice note is kept under). A space
 * passes none of them and draws and says exactly what it did.
 * COMMUNITY-MENTIONS-M (#ALM-E88; style C #ALM-E96): `mentions` (the read's, or a row still on the phone's own) draws
 * each tag that fits the words as a forest pill (theme/mentionTag.ts), the reader's own name in the "you" look, and the
 * one label says each person named first ("mentions Jordan Lee", "mentions you"), then the words with each tag read as
 * its name. None, [] or a list that does not fit: the row draws and says exactly what it did.
 * CHAT-REACTIONS-M: the tags under a live message (SpaceReactions), said once in the one label after the words; "React" is
 * the first of the row's screen reader actions and opens the hold sheet, which has the six.
 */
import React from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, TouchableOpacity, View, type AccessibilityActionEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MonogramBadge from '../coach/MonogramBadge';
import VoiceReportedFold, { markVoiceNoteReported, useReportedVoiceNotes } from '../VoiceReportedFold';
import type { SafetyHoldBinding } from '../SafetyHold';
import { formatDuration } from '../voiceFormat';
import SpaceVoiceNote from './SpaceVoiceNote';
import SpaceRemovedPlaceholder, { type SpaceRemovedLine } from './removed/SpaceRemovedPlaceholder';
import { PIN, PinGlyph, UNPIN } from './PinnedLine';
import { ReactionTags, spokenReactions } from './SpaceReactions';
import SpaceReplyQuote, { PHOTO_WORD, photoLine, spokenQuote, type SpaceQuote } from './SpaceReplyQuote';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { brand, colors, forestPop as fp, neutral, radius, spacing, typography, voiceShades } from '../../../theme/tokens';
import type { SpaceMessage } from './spaceChatApi';
import { REJECTED_WORDS, REPLIES_OFF_LINE, type PendingState } from './spaceChatOutbox';
import { mentionPieces, spokenMentions, type MentionPiece, type ReadMention } from './mentions';
import { MENTION_TAG, MENTION_TAG_YOU } from '../../../theme/mentionTag';

/** Owner #168-13 GREY-TEXT op 1: every small grey text on this page is #2C2C2C (13.7:1 on bone #FFFDF8). */
export const SMALL_GREY = colors.graphite;
/** Member tiles on the Studio greens (mockup 05b), picked per person; light initials, except ink on leaf with a moss edge. */
type Tile = { bg: string; fg: string; edge?: string };
/** GOAL 9 .mono: the coach's tile, forest with a gold serif letter and a thin edge. */
export const COACH_TILE: Tile = { bg: fp.forest, fg: fp.gold, edge: brand[500] };
const TILES: readonly Tile[] = [
  { bg: fp.moss, fg: fp.onDeep }, { bg: brand[500], fg: fp.onDeep }, { bg: fp.leaf, fg: fp.ink, edge: fp.moss }, { bg: fp.forest, fg: fp.onDeep },
];
export function tileFor(authorId: string): Tile {
  let h = 0;
  for (let i = 0; i < authorId.length; i += 1) h = (h * 31 + authorId.charCodeAt(i)) | 0;
  return TILES[Math.abs(h) % TILES.length];
}

/** DM-PARITY-KIT-PROPS-M: what a 1:1 chat's `menu` is told about the row. */
export interface SpaceRowMenu {
  isOwn: boolean;
  reported: boolean;
  onReported: () => void;
  context: { name: string; detail: string };
  testID: string;
}
/** DM-PARITY-KIT-PROPS-M: a slot under the message and what it says after the message. */
export interface SpaceRowSlot { node: React.ReactNode; spoken?: string }

export interface SpaceChatRowProps {
  id: string;
  name: string;
  avatarUrl?: string | null;
  isCoach: boolean;
  createdAt: string;
  body: string | null;
  /** CHAT-PIN-M: a notice's title, over its text and said before it. */
  title?: string;
  voice?: SpaceMessage['voice_note'];
  /** LS-938R2 B2: a photo row's picture (SC-BE3); null when the server could not sign it (an empty frame). */
  image?: SpaceMessage['image'] | null;
  /** A voice note still in the phone's outbox (SC-M2): played from this file. */
  localUri?: string | null;
  /** LS-938R2 B5: that note's upload so far (0..1), while it sends. */
  progress?: number;
  authorId: string;
  /** Local rows only ('waiting' is drawn as sending while the phone is online: it is next in the queue). */
  state?: PendingState;
  /** FR-871R6 (Sol B871-2): the server refused this text for its words; no Try again (it cannot pass), the reason. */
  rejected?: boolean;
  /** SPACE-REPLIES-OFF-CHAT-M: a reply refused because the space takes no replies now; no Try again, its one line. */
  repliesOff?: boolean;
  onRetry?: () => void;
  onDiscard?: () => void;
  viewerUserId?: string | null;
  offline: boolean;
  /** CHAT-LOOK-M: what the hold sheet offers on this message, for a screen reader's actions on the row itself: each opens
   * SafetyMenu's own flow (its reasons, its confirms), so none of them acts at once. */
  onReport?: () => void;
  onBlock?: () => void;
  onDelete?: () => void;
  onRemove?: () => void;
  /** DM-PARITY-KIT-PROPS-M: a 1:1 chat's own menu at the row's right (a space has none: its hold sheet). */
  menu?: (m: SpaceRowMenu) => React.ReactNode;
  /** DM-PARITY-KIT-PROPS-M: the Style B thread's marks by the time ("Pinned", "Edited"), said after the message. */
  edited?: boolean;
  pinned?: boolean;
  /** CHAT-PIN-M: the coach's Pin to the top, or Unpin where `pinned`, as an action for a screen reader. */
  onPin?: () => void;
  /** DM-PARITY-KIT-PROPS-M: a shared card and a drafted reply under the message, each said after it. */
  card?: SpaceRowSlot | null;
  drafted?: SpaceRowSlot | null;
  /** DM-PARITY-KIT-PROPS-M: the id a reported voice note is kept under (a space's: its voice note id). */
  voiceKey?: string;
  /** The coach removed this row (b#1165): its one line for this viewer; no content and no menu are drawn. */
  removed?: SpaceRemovedLine | null;
  /** The author's link from a removed row to Community safety (left out where that page is not on the stack). */
  onSafety?: () => void;
  /** SC-M3: the message this row answers; `onQuote` scrolls to it when it is loaded on this page. */
  quote?: SpaceQuote | null;
  onQuote?: () => void;
  /** Press and hold opens the screen's sheet; Reply and Copy are also the row's screen reader actions. */
  onHold?: () => void;
  onReply?: () => void;
  onCopy?: () => void;
  /** The row whose sheet is open, or the one a quote just scrolled to. */
  held?: boolean;
  /** CHAT-REACTIONS-M: what stands under the message; `onReaction` adds or takes back one's own, left out where this person
   * may only read them. */
  reactions?: SpaceMessage['reactions'];
  onReaction?: (sign: string) => void;
  /** COMMUNITY-MENTIONS-M: who this text names and where (only with communitySpaceMentions on). */
  mentions?: readonly ReadMention[] | null;
}

/** One place per message kind: voice, then text, and a photo with its caption (LS-938R2 B2). */
function MessageBody(p: SpaceChatRowProps & { folded: boolean; pieces: MentionPiece[] | null; hold?: SafetyHoldBinding }): React.ReactElement | null {
  // GOAL B-06b / VN-07: a voice note this viewer reported folds to one line; the player goes.
  if (p.voice && p.folded) return <VoiceReportedFold testID={`space-chat-reported-${p.id}`} />;
  if (p.voice) {
    const mine = !!p.viewerUserId && p.authorId === p.viewerUserId;
    const send = p.state === 'waiting' && !p.offline ? 'sending' : p.state === 'sent' ? undefined : p.state;
    return (
      <SpaceVoiceNote voice={p.voice} coach={p.isCoach} mine={mine} offline={p.offline} localUri={p.localUri}
        send={send} progress={p.progress} onRetry={p.onRetry} onDiscard={p.onDiscard} hold={p.hold} />
    );
  }
  const text = p.body ? <Text style={s.body} importantForAccessibility="no" accessibilityElementsHidden>{p.pieces ? <TagPieces id={p.id} pieces={p.pieces} /> : p.body}</Text> : null;
  if (p.image === undefined) return text;
  return (
    <>
      <SpacePhoto image={p.image} testID={`space-chat-photo-${p.id}`} imageTestID={`space-chat-photo-image-${p.id}`} />
      {text}
    </>
  );
}

/** COMMUNITY-MENTIONS-M: the words in pieces, each tag a style C pill (the reader's own in the "you" look). */
function TagPieces({ id, pieces }: { id: string; pieces: MentionPiece[] }): React.ReactElement {
  let n = -1;
  return (
    <>
      {pieces.map((x, i) => {
        if (!x.mention) return <React.Fragment key={i}>{x.text}</React.Fragment>;
        n += 1;
        const you = x.mention.mine;
        return (
          <View key={i} style={[s.tag, you ? s.tagYou : null]} testID={`space-chat-tag-${id}-${n}`}>
            <Text style={[s.tagText, you ? s.tagTextYou : null]}>{x.text}</Text>
          </View>
        );
      })}
    </>
  );
}

/**
 * LS-938R2 B2: the photo at its own shape (kept between tall and wide); a link the server could not sign is the empty
 * frame. Hidden from screen readers: the host says "Photo". COACH-MEAL-PHOTO-M (203-D8): shared with the coach's food
 * review, which passes onError to re-read an expired link.
 */
export function SpacePhoto({ image, testID, imageTestID, onError }: {
  image: { url: string | null; width: number; height: number } | null; testID: string; imageTestID: string; onError?: () => void;
}): React.ReactElement {
  const shape = image ? Math.min(2, Math.max(0.5, image.width / Math.max(1, image.height))) : 4 / 3;
  return (
    <View style={[s.photo, { aspectRatio: shape }]} testID={testID} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {image?.url ? (
        <Image source={{ uri: image.url }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors testID={imageTestID} {...(onError ? { onError } : {})} />
      ) : <Ionicons name="image-outline" size={28} color={SMALL_GREY} />}
    </View>
  );
}

// TEXT-PENDING-M: "Waiting to send" is now spoken only (the head's label); a waiting text row draws the two marks instead.
const STATE_WORD: Record<'sending' | 'waiting' | 'failed', string> = { sending: 'Sending…', waiting: 'Waiting to send', failed: 'Not sent' };

export default function SpaceChatRow(p: SpaceChatRowProps): React.ReactElement {
  const local = !!p.state;
  const shown = p.state === 'waiting' && !p.offline ? 'sending' : p.state;
  // A voice note waiting offline says so in its card (GOAL 10a), so its header carries no word.
  const time = shown === 'waiting' && p.voice ? '' : shown && shown !== 'sent' ? STATE_WORD[shown] : spaceTime(p.createdAt);
  const drawnTime = time.replace(/ (am|pm)$/, ''); // GOAL 9: "8:02"; the label below says it whole
  const initial = p.name.trim().charAt(0).toUpperCase();
  const isOwn = !!p.viewerUserId && p.authorId === p.viewerUserId;
  const tile = p.isCoach ? COACH_TILE : tileFor(p.authorId);
  // FR-871R6 (m#879 Opus B4 / Sol B879-4): the report sheet shows what is reported (GOAL B-06a), and a report stays
  // done for this viewer (per account, across restarts: the voice unit's store, which keeps ids only). A reported
  // voice note folds (B-06b); a reported text keeps its place (a text fold needs words from the owner).
  const reportedIds = useReportedVoiceNotes();
  const reportId = p.voice ? p.voiceKey ?? p.voice.id : p.id;
  const reported = reportedIds.has(reportId);
  const title = p.removed || (p.voice && reported) ? undefined : p.title;
  const said = p.removed ? p.removed.text : [title, p.image !== undefined ? PHOTO_WORD : null, p.body].filter(Boolean).join('. ');
  const slots = p.removed ? '' : [p.card?.spoken, p.drafted?.spoken].filter(Boolean).map((x) => `. ${x}`).join('');
  const live = !local && !p.removed;
  const open = live && !(p.voice && reported);
  const signs = open ? spokenReactions(p.reactions) : '';
  const marks = `${p.edited ? ' Edited.' : ''}${p.pinned ? ' Pinned.' : ''}`;
  // COMMUNITY-MENTIONS-M: a text row's tags; none fit (or none sent) and the row is today's, words and label alike.
  const pieces = p.body && !p.voice && !p.removed && p.image === undefined ? mentionPieces(p.body, p.mentions, p.viewerUserId) : null;
  const spoken = pieces ? spokenMentions(pieces) : null;
  const words = [title, spoken?.words].filter(Boolean).join('. ');
  const content = spoken ? `, ${spoken.named}${words ? `: ${words}` : ''}` : said ? `. ${said}` : '';
  const label = `${p.quote && !p.removed ? spokenQuote(p.quote) : ''}${p.name}${p.isCoach ? ', Coach' : ''}, ${time}${content}${slots}${signs ? `. ${signs}` : ''}${marks ? `.${marks}` : ''}`;
  const noun = p.voice ? 'voice note' : 'message';
  const context = { name: p.name, detail: p.voice ? `voice note · ${formatDuration(p.voice.duration_ms)}` : p.image !== undefined ? photoLine(p.body) : (p.body ?? '') };
  const confirmDiscard = () => Alert.alert(`Delete this ${noun}?`, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: p.onDiscard },
  ]);
  // A row still on the phone can only be deleted from it, and not while it reads Sending… (its send cannot be called back;
  // FR-871R6, m#879 Opus B3 / Sol B879-3) nor once the server took it (FR-871R7: it is there for everyone, so a Delete here
  // would only hide it on this phone). A removed row has nothing; a voice note folded for its reporter has nothing to
  // answer or copy, and keeps the rest.
  const mine = local && p.onDiscard && shown !== 'sending' && shown !== 'sent' ? confirmDiscard : undefined;
  const acts: Record<string, [string, (() => void) | undefined]> = {
    react: ['React', open && p.onReaction ? p.onHold : undefined],
    reply: ['Reply', open ? p.onReply : undefined],
    copy: ['Copy', open ? p.onCopy : undefined],
    pin: [p.pinned ? UNPIN : PIN, open ? p.onPin : undefined],
    quote: ['Go to message', open ? p.onQuote : undefined],
    report: ['Report this content', live ? p.onReport : undefined],
    block: [`Block ${p.name.trim() || 'this member'}`, live ? p.onBlock : undefined],
    remove: ['Remove for everyone', live ? p.onRemove : undefined],
    delete: [`Delete this ${noun}`, mine ?? (live ? p.onDelete : undefined)],
  };
  const actions = Object.keys(acts).filter((n) => acts[n][1]).map((n) => ({ name: n, label: acts[n][0] }));
  const act = (e: AccessibilityActionEvent) => acts[e.nativeEvent.actionName]?.[1]?.();
  const onHold = mine ?? (live ? p.onHold : undefined);
  const hold = onHold ? { onLongPress: () => { void HapticService.mediumImpact(); onHold(); }, delayLongPress: 350 } : undefined;
  const Root = hold ? Pressable : View;
  return (
    <Root style={[s.row, p.held ? s.held : null]} testID={`space-chat-row-${p.id}`} {...(hold ? { ...hold, accessible: false } : {})}>
      <MonogramBadge avatarUrl={p.avatarUrl} name={p.name} tile={s.avatar}>
        <View style={[s.avatar, { backgroundColor: tile.bg }, tile.edge ? { borderWidth: 1, borderColor: tile.edge } : null]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden testID="space-chat-tile">
          <Text style={[p.isCoach ? s.coachInitial : s.initial, { color: tile.fg }]}>{initial}</Text>
        </View>
      </MonogramBadge>
      <View style={s.main}>
        <View style={[s.who, p.menu && !local && !p.removed ? s.whoMenu : null]} accessible accessibilityLabel={label}
          accessibilityActions={actions.length ? actions : undefined} onAccessibilityAction={act}>
          <Text style={s.name}>{p.name}</Text>
          {p.isCoach ? <Text style={s.mark}>Coach</Text> : null}
          {p.edited ? <Text style={s.time}>Edited</Text> : null}
          {shown === 'waiting' && !p.voice ? (
            // The voice card's marks to the point (SpaceVoiceNote.tsx s.played, s.wifiOff, s.strike), hidden: the label says them.
            <View style={s.waiting} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden testID={`space-chat-waiting-${p.id}`}>
              <ActivityIndicator size="small" color={SMALL_GREY} testID={`space-chat-waiting-circle-${p.id}`} />
              <View style={s.wifiOff} testID={`space-chat-waiting-wifi-off-${p.id}`}>
                <Ionicons name="wifi-outline" size={18} color={SMALL_GREY} />
                <View style={s.strike} />
              </View>
            </View>
          ) : (
            <Text style={s.time} testID={shown ? `space-chat-${shown}-${p.id}` : undefined}>{drawnTime}</Text>
          )}
          {p.pinned ? <View style={s.pinned}><PinGlyph size={12} /><Text style={s.pinnedText}>Pinned</Text></View> : null}
        </View>
        {p.removed ? (
          <View style={s.content} testID={`space-chat-content-${p.id}`}>
            <SpaceRemovedPlaceholder id={p.id} line={p.removed} onSafety={p.onSafety} />
          </View>
        ) : (
          <View style={[s.content, p.voice ? s.voiceCard : null]} testID={`space-chat-content-${p.id}`}>
            {p.quote ? <SpaceReplyQuote id={p.id} quote={p.quote} onPress={p.onQuote} hold={hold} /> : null}
            {title ? (
              <View>
                <Text style={s.title} importantForAccessibility="no" accessibilityElementsHidden testID={`space-chat-title-${p.id}`}>{title}</Text>
                <MessageBody {...p} folded={false} pieces={pieces} hold={hold} />
              </View>
            ) : <MessageBody {...p} folded={reported && !local} pieces={pieces} hold={hold} />}
            {p.card?.node ?? null}
            {p.drafted?.node ?? null}
            {open ? <ReactionTags id={p.id} reactions={p.reactions} onPress={p.onReaction} hold={hold} /> : null}
            {p.state === 'failed' && (p.rejected || p.repliesOff) ? (
              <Text style={s.reason} testID={`space-chat-${p.rejected ? 'rejected' : 'replies-off'}-${p.id}`}>{p.rejected ? REJECTED_WORDS.message : REPLIES_OFF_LINE}</Text>
            ) : null}
            {p.state === 'failed' && !p.voice ? (
              <View style={s.actions}>
                {p.rejected || p.repliesOff ? null : (
                  <TouchableOpacity onPress={p.onRetry} accessibilityRole="button" accessibilityLabel="Try again" style={s.again} testID={`space-chat-retry-${p.id}`}>
                    <Ionicons name="refresh" size={16} color={fp.onDeep} />
                    <Text style={s.againText}>Try again</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={p.onDiscard} accessibilityRole="button" accessibilityLabel="Delete" style={s.discard} testID={`space-chat-discard-${p.id}`}>
                  <Text style={s.discardText}>Delete</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        )}
      </View>
      {p.menu && !local && !p.removed ? (
        <View style={s.menu}>
          {p.menu({ isOwn, reported, onReported: () => markVoiceNoteReported(reportId), context, testID: `space-chat-menu-${p.id}` })}
        </View>
      ) : null}
    </Root>
  );
}

/**
 * Time and day marks in the formats of main's Style B thread ("6:03 pm", "Thu, Oct 22"). Kept here, not imported:
 * MessagesScreenStyleB.test.tsx (coach side unchanged) allows no other file to read the Style B thread, and this page
 * is on the coach side too.
 */
export function spaceTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?(AM|PM)$/, (_m, x: string) => ` ${x.toLowerCase()}`);
}
export function spaceDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
export function DayLine({ label }: { label: string }): React.ReactElement {
  return <Text style={s.day}>{label}</Text>;
}

/** "New messages" above the first unread row (SC-BE2's read cursor): a short lead dash, moss words, a leaf rule (05b). */
export function NewMessagesLine(): React.ReactElement {
  return (
    <View style={s.newLine} testID="space-chat-new-line" accessibilityRole="text" accessibilityLabel="New messages">
      <View style={s.newDash} />
      <Text style={s.newText}>New messages</Text>
      <View style={s.newRule} />
    </View>
  );
}

// GOAL 9 .msg / .av: 8 and 16 around, a 40 pt tile, 10 to the words, the name line (20) level with the tile's top, the
// words 2 under it. A voice note stands on the same edges, its card 6 under the name.
const AVATAR = 40;
const GAP = 10;
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: GAP, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  // SC-M3: the row a sheet or a quote points at, on the leaf wash (Slack lights the message its menu is for).
  held: { backgroundColor: voiceShades.leafWash },
  main: { flex: 1, minWidth: 0 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initial: { ...typography.bodyMd, fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  coachInitial: { fontFamily: 'CormorantGaramond_600SemiBold', fontSize: 23, lineHeight: 28 },
  who: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, minHeight: 20 },
  // DM-PARITY-KIT-PROPS-M: a 1:1 chat's own 44 pt menu, its mark level with the name.
  whoMenu: { paddingRight: 32 },
  menu: { position: 'absolute', right: spacing.xs, top: -spacing.xs },
  name: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 15, lineHeight: 20, color: fp.ink, flexShrink: 1 },
  mark: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 11, lineHeight: 14, letterSpacing: 0.22, color: fp.gold, backgroundColor: fp.deep, borderRadius: radius.chip, paddingHorizontal: spacing.sm, paddingVertical: 3, overflow: 'hidden' },
  time: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'], color: SMALL_GREY },
  // TEXT-PENDING-M: a text waiting offline, the voice card's marks (SpaceVoiceNote.tsx :155, :165-166) in SMALL_GREY.
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  wifiOff: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  strike: { position: 'absolute', width: 22, height: 2, borderRadius: 1, transform: [{ rotate: '-45deg' }], backgroundColor: SMALL_GREY },
  content: { marginTop: 2, gap: spacing.xs },
  voiceCard: { marginTop: 6 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.ink },
  // CHAT-PIN-M (d2_announce): a notice's title straight over its text; the small pin and "Pinned" beside the time.
  title: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 15.5, lineHeight: 22, color: fp.ink },
  pinned: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  pinnedText: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18, color: SMALL_GREY },
  // COMMUNITY-MENTIONS-M, ctx#678 style C (TC_F2, TC_F3): a full forest pill, 1 pt edge, 0 7 pt padding, 600 words.
  tag: {
    backgroundColor: MENTION_TAG.fill, borderColor: MENTION_TAG.edge, borderWidth: MENTION_TAG.edgeWidth, borderRadius: MENTION_TAG.radius,
    paddingHorizontal: MENTION_TAG.padX, paddingVertical: MENTION_TAG.padY,
  },
  tagYou: { backgroundColor: MENTION_TAG_YOU.fill, borderColor: MENTION_TAG_YOU.edge },
  tagText: { fontFamily: 'Inter_600SemiBold', fontWeight: MENTION_TAG.weight, fontSize: 15, lineHeight: 20, color: MENTION_TAG.text },
  tagTextYou: { color: MENTION_TAG_YOU.text },
  photo: { width: '100%', maxWidth: 280, borderRadius: radius.card, overflow: 'hidden', backgroundColor: neutral[200], borderWidth: 1, borderColor: voiceShades.hairline, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
  again: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.button, backgroundColor: fp.forest },
  againText: { ...typography.bodyMd, color: fp.onDeep },
  discard: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.sm, justifyContent: 'center' },
  discardText: { ...typography.bodyMd, color: SMALL_GREY },
  reason: { ...typography.bodySmall, color: SMALL_GREY, marginTop: spacing.xs },
  // A small sans day mark ("Thu, Oct 22"), 05b .day: 600 12 pt, 10 pt above, 4 below.
  day: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 12, lineHeight: 15, color: SMALL_GREY, textAlign: 'center', paddingTop: GAP, paddingBottom: spacing.xs },
  // 05b .newline: an 8 pt lead dash, 10 pt gaps, 600 12 pt brand 400 (#4D7059) words, a leaf rule.
  newLine: { flexDirection: 'row', alignItems: 'center', gap: GAP, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  newDash: { width: 8, height: 2, borderRadius: 1, backgroundColor: fp.leaf },
  newText: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 12, lineHeight: 15, color: fp.brand400 },
  newRule: { flex: 1, height: 2, borderRadius: 1, backgroundColor: fp.leaf },
  glyph: { width: 24, height: 24, justifyContent: 'center', gap: 3, paddingLeft: 3 }, bar: { height: 2, borderRadius: 1 },
  hash: { width: 18, height: 18 },
  hashH: { position: 'absolute', left: 3, width: 12, height: 1.6, borderRadius: 1 },
  hashV: { position: 'absolute', top: 2.5, width: 1.6, height: 13, borderRadius: 1, transform: [{ rotate: '7deg' }] },
});

/** 05b's drawer glyph (three round-capped bars, 18 / 18 / 12 pt; Opus B1 f) and the drawn hash before the space name. */
export const MenuGlyph = ({ color }: { color: string }): React.ReactElement => (
  <View style={s.glyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{[18, 18, 12].map((w, i) => <View key={i} style={[s.bar, { width: w, backgroundColor: color }]} />)}</View>
);
export const HashGlyph = ({ color }: { color: string }): React.ReactElement => (
  <View style={s.hash} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="space-chat-hash">
    {[5.95, 10.45].map((top) => <View key={top} style={[s.hashH, { top, backgroundColor: color }]} />)}
    {[5.95, 10.45].map((left) => <View key={left} style={[s.hashV, { left, backgroundColor: color }]} />)}
  </View>
);
