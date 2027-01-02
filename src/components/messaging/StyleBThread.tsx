/**
 * Style B "Focus" parts of the chat between a coach and a client (C3B-THREAD, behind featureFlags.c3StyleB; MOCK-C3
 * slice 1). The client's page draws with them; so does a coach's page that shows StyleBBubble, the others keep
 * MessageBubble. COACH-CHAT-WHITE-M (S2_c08_dm): green on top, white below. The bar is deep forest up behind the clock; the
 * reader's own bubbles are forest, the other person's white with a sage line. The time stands inside the last bubble of a
 * group; a photo, a card or a check-in button keeps it under it. A failed send is warm (gold line, never red) with a visible
 * tap to send again; a message written offline has a dashed edge and waits. New messages slide in 250 ms on the decel curve;
 * with Reduce Motion they fade in 150 ms instead. A shared card (SHARE-B) sits on white on both sides, with the same edges
 * while it waits or fails. Photos (CHAT-PHOTO-SEE-M) stand without a bubble, their words in one right under them. A message
 * that asks for a check-in (CHECKIN-BUTTON-M) has the button "Check in" under its words.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View, type DimensionValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MonogramBadge from '../community/coach/MonogramBadge';
import { HapticService } from '../../ui/haptics/haptics.service';
import { brand, colors as palette, forestPop as fp, gold, layout, motion, neutral, radius, typography, withAlpha } from '../../theme/tokens';
import { ForestStatusBar } from '../StatusBarBand';
import { CheckInGround, type BubbleMessage } from './MessageBubble';
import { RomanDraftFrame, romanMarked, romanMarkedBubble, type RomanDraftContext } from './RomanDraftMark';
import { SharedCard, sharedCardLabel } from '../share/shareCards';
import { ChatPhotos, type PhotoGone } from './ChatPhotos';

/** `sending`: a message with photos, which takes its time. `away`: written for an earlier coach, it never goes (UNSENT-STAYS). */
export type SendState = 'sent' | 'failed' | 'waiting' | 'sending' | 'away';

/** Under a message that stays on this phone: whom it was for, and on a line of its own what a tap offers. */
export const awayLine = (name: string | undefined, hasWords: boolean) => `Not sent. This was for ${name || 'your last coach'}.\nTap to ${hasWords ? 'copy or ' : ''}delete`;
/** The same for a screen reader, in one breath. */
export const awaySaid = (line: string | undefined) => line?.replace(/[\r\n]+/g, ' ');

/** Style B time marks read "6:03 pm". */
export function timeB(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?(AM|PM)$/, (_m, p: string) => ` ${p.toLowerCase()}`);
}

/** Day mark text: "Today" and "Yesterday" by name, an older day by its date ("Fri, May 1"). */
export function dayB(iso: string): string {
  const yesterday = new Date();
  const today = yesterday.toDateString();
  yesterday.setDate(yesterday.getDate() - 1);
  const day = new Date(iso).toDateString();
  if (day === today) return 'Today';
  if (day === yesterday.toDateString()) return 'Yesterday';
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** The chat's colors, once. The app is always light. */
const c = {
  line: fp.sageLine, ink: fp.ink, muted: palette.graphite,
  mine: fp.forest, onMine: fp.onDeep, onMineMuted: fp.onDeepMuted, theirs: neutral[0], quote: fp.sage,
  // Warm, not red: gold 800 text (7.6:1 on white) on a gold 700 edge.
  warm: gold[800], warmEdge: gold[700],
} as const;

/**
 * The box to write in, on both sides: one line is 44 high, five lines show, a sixth scrolls. At very large text it is at most a
 * quarter of the phone; where the keyboard, the pinned bar and an answer's strip leave less, it gives way, and the words of those
 * two stop growing at 130 percent, so Send stays over the keys. Not everywhere: on a small phone (375 by 667 or less) at very large
 * text the band "You are offline", or the coach's green bar at 310 percent, can still push it under.
 */
const LINE = 22;
const EDGES = 22; // 10 over and under the words, and the line around them
export const boxHeightB = ({ fontScale, height }: { fontScale: number; height: number }) => ({ maxHeight: Math.min(5 * LINE * fontScale + EDGES, height / 4) });
/** The arrow of Send: green on sage, light on forest once there are words. */
export const arrowB = (on: boolean) => ({ name: 'arrow-up', size: 22, color: on ? c.onMine : fp.brand400 }) as const;
export const boxHintB = fp.n700;
export const boxB = StyleSheet.create({
  // The talk over the bar gives its room first (no height of its own), then the bar.
  talk: { flex: 1 },
  bar: {
    flexShrink: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 8, paddingBottom: 8, paddingLeft: 16, paddingRight: 10,
    backgroundColor: palette.bone, borderTopWidth: 1, borderTopColor: c.line,
  },
  // The one part of the row that shrinks: a round button may stand at its left.
  field: {
    ...typography.body, flex: 1, minWidth: 0, minHeight: layout.touchMin, paddingHorizontal: 16, paddingVertical: 10, fontSize: 15, lineHeight: LINE,
    color: c.ink, backgroundColor: c.theirs, borderWidth: 1, borderColor: c.line, borderRadius: layout.touchMin / 2,
  },
  send: { width: layout.touchMin, height: layout.touchMin, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', backgroundColor: c.mine },
  sendOff: { backgroundColor: fp.sage },
});

const initialOf = (name: string) => name.trim().charAt(0).toUpperCase();

/** One element that never changes: the strip behind the clock is asked for once, not at every draw of the bar. */
const CLOCK = <ForestStatusBar />;

export function StyleBHeader({ coachId, name, known, contactLabel, canOpenContact, onBack, onContact, right, topStyle }: {
  coachId?: string;
  name: string;
  known: boolean;
  contactLabel: string;
  canOpenContact: boolean;
  onBack: () => void;
  onContact: () => void;
  right?: React.ReactNode;
  topStyle: { paddingTop: number };
}): React.ReactElement {
  return (
    <View style={[s.header, topStyle]} testID="c3b-header">
      {CLOCK}
      <TouchableOpacity onPress={onBack} accessibilityRole="button" accessibilityLabel="Go back" style={s.icon}>
        <Ionicons name={Platform.OS === 'android' ? 'arrow-back' : 'chevron-back'} size={24} color={fp.onDeep} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={onContact}
        disabled={!canOpenContact}
        accessibilityRole={canOpenContact ? 'button' : undefined}
        accessibilityState={{ disabled: !canOpenContact }}
        accessibilityLabel={contactLabel}
        style={s.who}
      >
        <MonogramBadge personId={coachId} name={name} tile={s.avatar}>
          <View style={s.avatar}>
            {known ? <Text style={s.avatarText} maxFontSizeMultiplier={1.3}>{initialOf(name)}</Text>
              : <Ionicons name="person-outline" size={20} color={fp.gold} />}
          </View>
        </MonogramBadge>
        <View style={s.whoText}>
          <Text style={s.name} numberOfLines={1}>{name}</Text>
          {known ? <Text style={s.sub} numberOfLines={1}>Your coach</Text> : null}
        </View>
      </TouchableOpacity>
      {right ?? <View style={s.icon} />}
    </View>
  );
}

export function StyleBDayMark({ label }: { label: string }): React.ReactElement {
  return <Text style={s.day}>{label}</Text>;
}

export interface StyleBBubbleProps {
  message: BubbleMessage;
  isMe: boolean;
  state: SendState;
  /** Last of a same-sender group: carries the time and the wider gap. */
  groupEnd: boolean;
  /** Newest read client message: "Read {time}" under it. */
  readAt?: string | null;
  /** Newest client message, not read yet: main's "Sent" under it. */
  showSent?: boolean;
  animateIn: boolean;
  reduceMotion: boolean;
  onLongPress: (m: BubbleMessage) => void;
  onRetry: () => void;
  /** `away`: the line under it (awayLine). A tap on it opens the menu, as a hold does. */
  away?: string;
  /** ROMANMARK: the coach's rows carry it; a drafted one gets the Roman mark (RomanDraftFrame). */
  draftContext?: RomanDraftContext;
  /** A photo of this message that is not there: the page reads the message again (usePhotoGone). */
  onPhotoGone?: PhotoGone;
  /** Opens today's check-in. Only a page that hands it over gets the button: the client's. */
  onCheckIn?: (m: BubbleMessage) => void;
}

export function StyleBBubble({ message, isMe, state, groupEnd, readAt, showSent, animateIn, reduceMotion, onLongPress, onRetry, away, draftContext, onPhotoGone, onCheckIn }: StyleBBubbleProps): React.ReactElement {
  const marked = romanMarked(message, draftContext);
  const longPress = () => {
    HapticService.selection();
    onLongPress(message);
  };
  const apart = isMe && state === 'away';
  const failed = isMe && state === 'failed';
  const waiting = isMe && state === 'waiting';
  const card = message.deleted ? undefined : message.card;
  const photos = message.deleted ? undefined : message.photos;
  const checkIn = message.checkIn && !message.deleted && onCheckIn ? () => onCheckIn(message) : undefined;
  const filled = isMe && !failed && !waiting && !apart && !card;
  const text = filled ? c.onMine : c.ink;
  const enter = useRef(new Animated.Value(animateIn ? 0 : 1)).current;
  useEffect(() => {
    if (!animateIn) return;
    Animated.timing(enter, {
      toValue: 1,
      duration: reduceMotion ? 150 : 250,
      easing: Easing.bezier(...motion.easing.decel),
      useNativeDriver: true,
    }).start();
    // Once per mount: a message slides in when it first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lift = reduceMotion ? 0 : enter.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  const by = isMe ? 'You. ' : ''; // the side and the colour tell it to the eye only
  const photosSaid = !photos ? '' : by + (photos.items.length > 1 ? `${photos.items.length} photos.` : 'Photo.');
  const marks = `${message.edited ? ' Edited.' : ''}${message.pinned ? ' Pinned.' : ''} Long press for actions.`;
  const quoted = message.deleted ? undefined : message.parent?.body;
  const time = groupEnd ? timeB(message.created_at) : '';
  const meta = failed || waiting || apart ? '' : `${message.pinned ? 'Pinned  ' : ''}${message.edited ? 'Edited  ' : ''}${time}`.trim();
  const metaInside = !!meta && !photos && !card && !checkIn;
  const shape = isMe ? s.mine : s.theirs;
  const edge = failed || apart ? [s.edge, { borderColor: c.warmEdge }] : waiting ? [s.edge, s.dashed, { borderColor: c.muted }] : undefined;

  const pictures = photos ? (
    <ChatPhotos id={message.id} photos={photos} said={photos.words ? undefined : `${photosSaid}${marks}`} edge={edge} onSendAgain={failed ? onRetry : undefined} onLongPress={longPress} onGone={onPhotoGone} />
  ) : null;
  const bubble = (
    <Pressable
      onPress={failed ? onRetry : apart ? longPress : undefined}
      onLongPress={longPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={message.deleted
        ? `${by}Message deleted.`
        : `${photosSaid ? `${photosSaid} ` : by}${card ? sharedCardLabel(card) : `Message: ${message.body}.`}${marks}`}
      accessibilityHint="Long press for message actions."
      accessibilityValue={metaInside && time ? { text: time } : undefined} // the label says the rest
      style={({ pressed }) => [
        s.bubble,
        shape,
        filled ? { backgroundColor: c.mine } : !checkIn && s.edge,
        card && s.card,
        edge,
        marked && !checkIn && romanMarkedBubble,
        pressed && s.pressed,
      ]}
    >
      {quoted !== undefined ? (
        <View accessibilityLabel={`Replying to: ${quoted}`} style={[s.quote, { backgroundColor: filled ? withAlpha(c.onMine, 0.14) : c.quote }, waiting || failed || apart ? { borderWidth: StyleSheet.hairlineWidth, borderColor: c.line } : null]}>
          <Text numberOfLines={2} style={[s.quoteText, { color: filled ? c.onMine : c.muted }]}>{quoted}</Text>
        </View>
      ) : null}
      {message.deleted
        ? <Text style={[s.body, s.deleted, { color: filled ? c.onMine : c.muted }]}>Message deleted</Text>
        : card ? <SharedCard card={card} /> : <Text style={[s.body, { color: text }]}>{message.body}</Text>}
      {metaInside ? (
        <Text style={[s.time, { color: filled ? c.onMineMuted : c.muted }, isMe && s.timeMine, marked && (isMe ? s.markBefore : s.markAfter)]}>{meta}</Text>
      ) : null}
    </Pressable>
  );

  return (
    <Animated.View testID={`c3b-row-${message.id}`} style={[isMe ? s.right : s.left, { marginBottom: groupEnd ? 8 : 4, opacity: enter, transform: [{ translateY: lift }] }]}>
      {photos?.words ? <View style={s.overWords}>{pictures}</View> : null}
      <RomanDraftFrame marked={marked} isMe={isMe} context={draftContext} width={80} inset={16} onLongPress={longPress}>
      {checkIn ? (
        <View style={[s.edge, shape]}>
          <CheckInGround color={c.theirs} inset={16} marked={marked} onCheckIn={checkIn}>{bubble}</CheckInGround>
        </View>
      ) : !photos || photos.words ? bubble : (
        <View style={[s.withPhotos, isMe && s.right]}>
          {quoted !== undefined ? (
            <Pressable onLongPress={longPress} delayLongPress={350} accessibilityLabel={`Replying to: ${quoted}`} style={[s.quote, s.quoteAlone, s.edge]}>
              <Text numberOfLines={2} style={[s.quoteText, { color: c.muted }]}>{quoted}</Text>
            </Pressable>
          ) : null}
          {pictures}
        </View>
      )}
      </RomanDraftFrame>
      {(meta || state === 'sending') && !metaInside ? (
        <Text style={[s.meta, { color: c.muted }]}>{state === 'sending' ? [meta, 'Sending…'].filter(Boolean).join(' · ') : meta}</Text>
      ) : null}
      {waiting ? (
        <View style={s.status}>
          <Ionicons name="time-outline" size={14} color={c.muted} />
          <Text style={[s.meta, { color: c.muted }]}>Waiting to send</Text>
        </View>
      ) : null}
      {failed || apart ? (
        <TouchableOpacity onPress={apart ? longPress : onRetry} accessibilityRole="button" accessibilityLabel={apart ? awaySaid(away) : 'Not sent. Tap to send again'} style={[s.status, s.retry, apart && s.away]}>
          <Ionicons name="alert-circle-outline" size={14} color={c.warm} />
          <Text style={[s.meta, { color: c.warm }, apart && s.awayText]}>{apart ? away : 'Not sent. Tap to send again'}</Text>
        </TouchableOpacity>
      ) : null}
      {readAt ? <Text style={[s.meta, { color: c.muted }]}>{`Read ${timeB(readAt)}`}</Text> : null}
      {!readAt && showSent ? <Text style={[s.meta, { color: c.muted }]}>Sent</Text> : null}
    </Animated.View>
  );
}

/** Offline with two or more waiting: C3-S-58 under them (a single one says "Waiting to send" on its own). */
export function StyleBQueued({ count }: { count: number }): React.ReactElement | null {
  if (count < 2) return null;
  return (
    <View style={[s.queued, s.edge]}>
      <Text style={[s.meta, { color: c.ink, marginTop: 0 }]}>{`${count} messages send when you reconnect.`}</Text>
    </View>
  );
}

/** First message: one deep-forest hero card, then main's prompt. */
export function StyleBFirstCard({ coachId, coachName }: { coachId?: string; coachName: string }): React.ReactElement {
  const fade = useRef(new Animated.Value(0)).current; // index section 5: the first card fades in (no movement)
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 250, easing: Easing.bezier(...motion.easing.decel), useNativeDriver: true }).start();
  }, [fade]);
  return (
    <Animated.View style={[s.first, { opacity: fade }]} testID="c3b-first">
      <View style={[s.hero, { backgroundColor: c.mine }]}>
        <View style={s.heroTop}>
          <MonogramBadge personId={coachId} name={coachName} tile={[s.heroAvatar, { backgroundColor: c.onMine }]}>
            <View style={[s.heroAvatar, { backgroundColor: c.onMine }]}>
              <Text style={[s.heroInitial, { color: c.mine }]}>{initialOf(coachName)}</Text>
            </View>
          </MonogramBadge>
          <Text style={[s.overline, { color: c.onMineMuted }]}>Your coach</Text>
        </View>
        <Text accessibilityRole="header" style={[s.heroTitle, { color: c.onMine }]}>{`Say hello to ${coachName}`}</Text>
      </View>
      <Text style={[s.hint, { color: c.muted }]}>Start a conversation with your coach</Text>
    </Animated.View>
  );
}

const SKELETON: ReadonlyArray<readonly ['flex-start' | 'flex-end', DimensionValue, number]> = [
  ['flex-start', '58%', 44], ['flex-end', '52%', 92], ['flex-start', '66%', 60], ['flex-end', '46%', 44], ['flex-start', '62%', 52],
];

/** Loading: still shapes of the bubbles to come, the coach's at the left and the reader's own at the right. */
export function StyleBLoading(): React.ReactElement {
  return (
    <View style={s.loading} accessible accessibilityRole="progressbar" accessibilityLabel="Loading your messages" testID="c3b-loading">
      {SKELETON.map(([side, width, height], i) => (
        <View key={i} style={[side === 'flex-end' ? [s.mine, { backgroundColor: fp.sage }] : [s.theirs, s.edge], { alignSelf: side, width, height, marginBottom: 12 }]} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingBottom: 10, gap: 4, backgroundColor: fp.deep },
  icon: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  who: { flex: 1, minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: brand[500], backgroundColor: fp.forest, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: 'CormorantGaramond_600SemiBold', fontWeight: '600', fontSize: 21, lineHeight: 25, color: fp.gold },
  whoText: { flex: 1 },
  name: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 17, lineHeight: 21, color: fp.onDeep },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: fp.onDeepMuted },
  day: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 13, lineHeight: 18, color: c.muted, textAlign: 'center', marginTop: 8, marginBottom: 12 },
  right: { alignItems: 'flex-end' },
  left: { alignItems: 'flex-start' },
  withPhotos: { alignItems: 'flex-start', gap: 4 },
  overWords: { maxWidth: '80%', marginBottom: 4 }, // as wide as a bubble may be; Roman's mark belongs to the words under them
  // 44 x 44 pt at least: a one-letter reply ("k") is still a full tap and long-press target. Width: RomanDraftFrame.
  bubble: { minWidth: layout.touchMin, minHeight: layout.touchMin, paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'center' },
  mine: { borderRadius: 18, borderBottomRightRadius: radius.control },
  theirs: { borderRadius: 18, borderBottomLeftRadius: radius.control },
  card: { width: 288, maxWidth: '100%', padding: 12 },
  edge: { borderWidth: 1, borderColor: c.line, backgroundColor: c.theirs },
  dashed: { borderStyle: 'dashed' },
  pressed: { opacity: 0.85 },
  body: { ...typography.body, fontSize: 15, lineHeight: 22 },
  time: { ...typography.bodySmall, fontSize: 11.5, lineHeight: 16, marginTop: 4, fontVariant: ['tabular-nums'] },
  timeMine: { textAlign: 'right' },
  // Roman's mark lies over the bottom inner corner: the time stands beside it, in the room romanMarkedBubble leaves for it.
  markBefore: { marginLeft: 14, marginBottom: -16 },
  markAfter: { marginRight: 14, marginBottom: -16 },
  deleted: { fontStyle: 'italic' },
  quote: { borderRadius: radius.control, paddingVertical: 6, paddingHorizontal: 10, marginBottom: 6 },
  quoteAlone: { marginBottom: 0 },
  quoteText: { ...typography.bodySmall, fontSize: 13 },
  meta: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, marginTop: 4, paddingHorizontal: 4, fontVariant: ['tabular-nums'] },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  retry: { minHeight: layout.touchMin },
  away: { maxWidth: '80%' }, // as wide as a bubble may be: a long name goes on a second line
  awayText: { flexShrink: 1, textAlign: 'right' },
  queued: { alignSelf: 'flex-end', borderRadius: radius.chip, paddingHorizontal: 16, paddingVertical: 8, marginTop: 4 },
  first: { flex: 1, justifyContent: 'center', paddingVertical: 48, gap: 20 },
  hero: { borderRadius: radius.sheet, padding: 24, gap: 16 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  heroAvatar: { width: 56, height: 56, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  heroInitial: { ...typography.h2 },
  overline: { ...typography.eyebrow, lineHeight: 16 },
  heroTitle: { ...typography.h1 },
  hint: { ...typography.bodySmall, textAlign: 'center' },
  loading: { flex: 1, paddingHorizontal: 16, paddingTop: 8 },
});
