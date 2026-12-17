/**
 * FX-871 (agent 169; Opus C5, Sol B7 on m#871): the space chat composer of mockup VOICE-B 05b. A pill field between two
 * 44 pt slots: the left slot is where SC-M4 adds "+" (photos), the right one is where SC-M2 adds the mic while the field
 * is empty; until then the left slot is empty and the right one shows Send only once there is text (no dead buttons),
 * and adding either control moves nothing. The text is this space's draft, kept on the device (owner chat-discard op 1);
 * Send hands it to the outbox, which keeps it until it is sent, so the field empties at once.
 * FR-871R6 (Sol B871-2): a text the server refused for its words (422 community.content.rejected) comes back into the
 * field to rephrase, with the thread's and the DMs' reason ("Please rephrase"), as soon as the field is empty: a newer
 * draft is never overwritten (the row keeps the text and the reason until then). Sent again it is a new message with
 * a new key; Try again on any other failure resends the same text with the same key.
 * SC-M3 (agent 184): a reply sets ReplyComposer above the bar (who is answered, the quoted first line, Cancel reply) and
 * puts the cursor in the field; a refused reply comes back with its quote. The mic is the screen's to leave out.
 * FR-909 (LO-909 B2): it waits while another reply is set too, so a newer reply is never switched; a quote whose message
 * went does not come back (the text does).
 * SPACE-STATES-M (GOAL ctx#538 s2_S5): `suggestion`, one chip above the bar while the field is empty; a tap puts its words
 * in the field (the draft) and the cursor there. It never sends.
 * DM-PARITY-KIT-PROPS-M (owner 203-D67): a 1:1 chat gives its own `draftKey` and `maxLength`; a space gives neither and
 * keeps `space:<id>` and SPACE_MESSAGE_MAX.
 * COMMUNITY-MENTIONS-M (#ALM-E88; ctx#646 Style 1, ctx#678 style C): with `mentionSpace` (communitySpaceMentions on, a
 * space only) "@" at a word start opens SpaceMentionList above the bar; a pick puts "@Name " in the box as one tag
 * (TC_F1's forest piece), a backspace at its end takes it whole and an edit inside makes it words again (mentions.ts).
 * The tags are kept beside the draft under chat_draft_tags@<user>:<draft key> (so a sign-out's chat_draft_ sweep takes
 * them), and go with Send: onSend(body, places) only when there are places, else onSend(body) as today. Without
 * `mentionSpace` nothing here differs from before.
 * FIX-1076-2: a caret the box sets (a pick, a tag taken whole, a tap inside a tag) is let go once the phone reports one,
 * at Send and when refused words come back, so typed letters land where the person typed them.
 * FIX-1076-3: a keystroke's caret is read against the words its change asked for, and while the words draw as pieces
 * the box sets a caret with new words only at their end, so on both phones the letters land where she typed them.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View, type NativeSyntheticEvent, type TextInputSelectionChangeEventData } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CHAT_DRAFT_KEY_PREFIX, useChatDraft } from '../../../lib/chatDrafts';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { cacheStorage } from '../../../storage/mmkv';
import { MENTION_TAG } from '../../../theme/mentionTag';
import {
  cursorAfter, editTags, mentionQuery, pickTag, placesFor, snapCursor, tagLabel, tagName, tagsIn, type MentionTag, type SentMention,
} from './mentions';
import SpaceMentionList from './SpaceMentionList';
import type { SpaceMember } from './spaceMembers';
import { forestPop as fp, neutral, spacing, typography, voiceShades } from '../../../theme/tokens';
import { SPACE_MESSAGE_MAX } from './spaceChatApi';
import { REJECTED_WORDS, spaceOutbox, useSpaceOutbox, type SpaceReplyTarget } from './spaceChatOutbox';
import { ReplyComposer } from '../../messaging/ReplyComposer';

export interface SpaceChatComposerProps {
  cohortId: string;
  /** `places` only when the text names someone (COMMUNITY-MENTIONS-M); otherwise one argument, as before. */
  onSend: (body: string, places?: SentMention[]) => void;
  /** SC-M4: the "+" control. */
  leading?: React.ReactNode;
  /** SC-M2: the mic, shown while the field is empty. */
  trailing?: React.ReactNode;
  /** FR-871R6 (m#879 Opus B1): the bottom safe area to keep clear while no tab bar is under the dock (0 otherwise). */
  bottomInset?: number;
  /** SC-M3: the message being answered (reply mode), and how the screen sets or clears it. */
  reply?: SpaceReplyTarget | null;
  onReply?: (target: SpaceReplyTarget | null) => void;
  /** SPACE-STATES-M: words one tap puts in the empty field (the coach's empty space). */
  suggestion?: string;
  /** DM-PARITY-KIT-PROPS-M: the device draft's key (a space's is `space:<id>`). */
  draftKey?: string;
  /** DM-PARITY-KIT-PROPS-M: the field's longest text (a space's is SPACE_MESSAGE_MAX). */
  maxLength?: number;
  /**
   * COMMUNITY-MENTIONS-M: the space's name, given only with communitySpaceMentions on (never in a 1:1 chat), and its
   * cohort row's visibility (FIX-1076-1): a tag shows the name the space's members see (tagName).
   */
  mentionSpace?: { spaceName: string; visibility?: unknown };
}

/** COMMUNITY-MENTIONS-M: the box's kept tags, read back; anything malformed is none. */
function readTags(raw: string | undefined | null): MentionTag[] {
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((t): t is MentionTag => !!t && typeof t.user_id === 'string' && typeof t.name === 'string'
      && Number.isInteger(t.start) && t.start >= 0).map(({ user_id, name, start }) => ({ user_id, name, start })) : [];
  } catch {
    return [];
  }
}
const say = (words: string) => { try { AccessibilityInfo.announceForAccessibility(words); } catch { /* no screen reader API */ } };
type Sel = { start: number; end: number };
/** FIX-1076-3: with a tag in the words the phone's field draws them as pieces and gets no `value` (web shows the words). */
const drawsPieces = (tags: readonly MentionTag[]): boolean => tags.length > 0 && Platform.OS !== 'web';

export default function SpaceChatComposer({ cohortId, onSend, leading, trailing, bottomInset = 0, reply, onReply, suggestion, draftKey, maxLength, mentionSpace }: SpaceChatComposerProps): React.ReactElement {
  const [text, setText] = useChatDraft(draftKey ?? `space:${cohortId}`);
  const body = text.trim();
  const field = useRef<TextInput>(null);
  // COMMUNITY-MENTIONS-M: the tags, kept per user and chat beside the draft; the cursor, for the "@" the list follows.
  const viewerId = useCurrentUser()?.id ?? null;
  const tagsKey = mentionSpace && viewerId ? `${CHAT_DRAFT_KEY_PREFIX}tags@${viewerId}:${draftKey ?? `space:${cohortId}`}` : null;
  const [kept, setKept] = useState<{ key: string | null; tags: MentionTag[] }>({ key: null, tags: [] });
  let tags = kept.tags;
  if (kept.key !== tagsKey) {
    let raw: string | undefined;
    try { raw = tagsKey ? cacheStorage.getString(tagsKey) : undefined; } catch { raw = undefined; }
    tags = readTags(raw);
    setKept({ key: tagsKey, tags });
  }
  useEffect(() => {
    if (!tagsKey) return;
    let alive = true;
    void Promise.resolve().then(() => cacheStorage.getStringAsync(tagsKey)).then((raw) => {
      if (alive) setKept((k) => (k.key === tagsKey && !k.tags.length ? { key: tagsKey, tags: readTags(raw) } : k));
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [tagsKey]);
  const keepTags = (next: MentionTag[]) => {
    setKept({ key: tagsKey, tags: next });
    if (!tagsKey) return;
    const k = tagsKey;
    void Promise.resolve().then(() => (next.length ? cacheStorage.set(k, JSON.stringify(next)) : cacheStorage.delete(k))).catch(() => undefined);
  };
  const live = mentionSpace ? tagsIn(text, tags) : [];
  // FIX-1076-3 (LS-1076-3-R B1): a keystroke reaches the box as its words, then its caret, with no draw between; `typed`
  // keeps the words and tags its change asked for until the next draw, so `select` reads the caret against them.
  const pinned = useRef<Sel | null>(null);
  const typed = useRef<{ text: string; live: MentionTag[]; taken: boolean } | null>(null);
  useLayoutEffect(() => { typed.current = null; });
  const [cursor, setCursor] = useState<{ text: string; at: number } | null>(null);
  const [forced, setForced] = useState<Sel | undefined>(undefined);
  const at = cursor && cursor.text === text ? cursor.at : text.length;
  const query = mentionSpace ? mentionQuery(text, at, live) : null;
  const change = (next: string) => {
    if (!mentionSpace) { setText(next); return; }
    const r = editTags(text, next, live);
    const to = r.removed ? r.removed.start : cursorAfter(text, next);
    const now = tagsIn(r.text, r.tags);
    typed.current = { text: r.text, live: now, taken: !!r.removed };
    // FIX-1076-3 (LO-1076-3-R B1): a caret sent while the words draw as pieces goes without them, and Android puts it on
    // the old words; there the phone's own caret, kept from the end, already stands where the tag was.
    if (r.removed) { say(`Removed ${r.removed.name}`); setForced(drawsPieces(now) ? undefined : { start: to, end: to }); }
    setCursor({ text: r.text, at: to });
    setText(r.text);
    if (r.tags.length !== tags.length || r.tags.some((t, i) => t.start !== tags[i]?.start || t.user_id !== tags[i]?.user_id)) keepTags(r.tags);
  };
  const select = (e: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
    if (!mentionSpace) return;
    const now = typed.current;
    // A tag this keystroke took whole: its caret is on the phone's words, which the box rewrote; change set the caret.
    if (now?.taken) { typed.current = { ...now, taken: false }; return; }
    const sel = e.nativeEvent.selection;
    const snapped = snapCursor(sel, now ? now.live : live);
    setForced(snapped !== sel ? snapped : pinned.current ?? undefined);
    setCursor({ text: now ? now.text : text, at: snapped.end });
  };
  const pick = (person: SpaceMember) => {
    if (!query) return;
    // FIX-1076-1 (OR-1210-10): the tag holds the name the space's members see, the words the server keeps; the row keeps its own.
    const name = tagName(person.display_name, mentionSpace?.visibility);
    const r = pickTag(text, live, query, at, { user_id: person.user_id, display_name: name });
    setText(r.text);
    keepTags(r.tags);
    setCursor({ text: r.text, at: r.cursor });
    // FIX-1076-3 (LO-1076-3-R B1): mid-message the phone keeps its caret's distance from the end, which is after the tag;
    // at the end of the words both phones put the caret there, so it is set only then (or where no pieces draw).
    const atEnd = r.cursor >= r.text.length;
    setForced(atEnd || !drawsPieces(tagsIn(r.text, r.tags)) ? { start: r.cursor, end: r.cursor } : undefined);
    pinned.current = { start: r.cursor, end: r.cursor };
    say(`${name}, mentioned`);
    field.current?.focus();
  };
  const send = () => {
    const places = live.length ? placesFor(text, live) : [];
    if (places.length) onSend(body, places);
    else onSend(body);
    setText('');
    pinned.current = null;
    setForced(undefined);
    if (tags.length) keepTags([]);
  };
  // The box draws each tag as TC_F1's forest piece (the phone's text field; web previews show its words).
  const pieces = drawsPieces(live) ? boxPieces(text, live) : null;
  const rejected = useSpaceOutbox(cohortId).find((r) => r.state === 'failed' && r.reason === 'rejected');
  useEffect(() => {
    if (!rejected || text.trim() !== '' || (reply && reply.id !== rejected.reply?.id)) return;
    setText(rejected.body);
    setForced(undefined);
    if (rejected.reply && !rejected.reply.gone) onReply?.(rejected.reply);
    const told = spaceOutbox.refusalShown?.(rejected.localId); // CRISIS-TEXT-SPACE-M: the queue showed it, line first
    spaceOutbox.discard(rejected.localId);
    if (!told) Alert.alert(REJECTED_WORDS.title, REJECTED_WORDS.message);
  }, [rejected, text, setText, onReply, reply]);
  useEffect(() => { if (reply) field.current?.focus(); }, [reply]);
  return (
    <>
      {reply && onReply ? <ReplyComposer target={reply} onCancel={() => onReply(null)} /> : null}
      {suggestion && !body ? (
        <View style={s.chips}>
          <TouchableOpacity
            onPress={() => { setText(suggestion); field.current?.focus(); }}
            accessibilityRole="button" accessibilityLabel={suggestion}
            style={s.chip} testID="space-chat-suggestion"
          >
            <Ionicons name="pencil-outline" size={18} color={fp.forest} />
            <Text style={s.chipText} numberOfLines={2}>{suggestion}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {mentionSpace && query ? (
        <SpaceMentionList cohortId={cohortId} spaceName={mentionSpace.spaceName} query={query.query} viewerId={viewerId} onPick={pick} />
      ) : null}
      <View style={[s.bar, leading ? null : s.noLead, bottomInset ? { paddingBottom: spacing.sm + bottomInset } : null]} testID="space-chat-composer">
        {leading ? <View style={s.slot}>{leading}</View> : null}
        <TextInput
          ref={field}
          value={pieces ? undefined : text}
          onChangeText={mentionSpace ? change : setText}
          {...(mentionSpace ? { onSelectionChange: select, selection: forced } : {})}
          placeholder="Type a message..."
          placeholderTextColor={fp.n700}
          maxLength={maxLength ?? SPACE_MESSAGE_MAX}
          multiline
          accessibilityLabel="Type a message..."
          style={s.field}
          testID="space-chat-composer-field"
        >
          {pieces}
        </TextInput>
        <View style={s.slot}>
          {body ? (
            <TouchableOpacity
              onPress={send}
              accessibilityRole="button" accessibilityLabel="Send" style={s.send} testID="space-chat-composer-send"
            >
              <Ionicons name="arrow-up" size={20} color={fp.onDeep} />
            </TouchableOpacity>
          ) : trailing}
        </View>
      </View>
    </>
  );
}

/** COMMUNITY-MENTIONS-M: the box's words in pieces, each tag a forest piece (style C). */
function boxPieces(text: string, tags: readonly MentionTag[]): React.ReactElement {
  const out: React.ReactNode[] = [];
  let from = 0;
  for (const t of [...tags].sort((a, b) => a.start - b.start)) {
    const label = tagLabel(t.name);
    if (t.start < from) continue;
    if (t.start > from) out.push(text.slice(from, t.start));
    out.push(<Text key={`t${t.start}`} style={s.tag}>{label}</Text>);
    from = t.start + label.length;
  }
  if (from < text.length) out.push(text.slice(from));
  return <Text>{out}</Text>;
}

const s = StyleSheet.create({
  // 05b .dock / .comp: a white dock (FR-871 Opus B1 a), 6 pt gaps, 8 10 8 6 padding, a 1 pt hairline; 15 pt text.
  bar: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingLeft: 6, paddingRight: 10, paddingVertical: spacing.sm,
    backgroundColor: neutral[0], borderTopWidth: 1, borderTopColor: voiceShades.hairline,
  },
  noLead: { paddingLeft: spacing.lg },
  slot: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  field: {
    ...typography.body, fontSize: 15, lineHeight: 20, flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: spacing.lg, paddingTop: 11, paddingBottom: 11,
    borderRadius: 22, borderWidth: 1, borderColor: voiceShades.track, backgroundColor: neutral[0], color: fp.ink,
  },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: fp.forest },
  // SPACE-STATES-M, GOAL s2_S5 .s2chips / .chip: 10 16 2 padding; a 44 pt pill, 1.5 pt forest edge, white, 15 pt forest words.
  chips: { flexDirection: 'row', paddingTop: 10, paddingHorizontal: spacing.lg, paddingBottom: 2 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, maxWidth: '100%', paddingVertical: 10, paddingHorizontal: spacing.lg,
    borderRadius: 22, borderWidth: 1.5, borderColor: fp.forest, backgroundColor: neutral[0],
  },
  chipText: { fontFamily: 'Inter_500Medium', fontWeight: '500', fontSize: 15, lineHeight: 20, color: fp.forest, flexShrink: 1 },
  // COMMUNITY-MENTIONS-M, TC_F1: a tag in the box (a text field draws fill and words; no edge or radius inside one).
  tag: { fontFamily: 'Inter_600SemiBold', fontWeight: MENTION_TAG.weight, backgroundColor: MENTION_TAG.fill, color: MENTION_TAG.text },
});
