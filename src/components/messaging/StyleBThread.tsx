/**
 * Style B "Focus" parts of the chat between a coach and a client (C3B-THREAD, behind featureFlags.c3StyleB; MOCK-C3
 * slice 1). The client's page draws with them; so does a coach's page that shows StyleBBubble, the others keep
 * MessageBubble. The reader's own bubbles are forest, the other person's cream. A failed send is warm (gold line, never red)
 * with a visible tap to send again; a message written offline has a dashed edge and waits. New messages slide in 250 ms
 * on the decel curve; with Reduce Motion they fade in 150 ms instead. A shared card (SHARE-B) sits on cream on both
 * sides, with the same edges while it waits or fails. Photos (CHAT-PHOTO-SEE-M) stand without a bubble, their words in one
 * right under them. A message that asks for a check-in (CHECKIN-BUTTON-M) has the button "Check in" under its words.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, TouchableOpacity, View, type DimensionValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HapticService } from '../../ui/haptics/haptics.service';
import { Skeleton } from '../../ui/skeletons/Skeleton';
import { useTheme } from '../../theme/ThemeProvider';
import { colors as palette, gold, layout, motion, radius, typography, withAlpha } from '../../theme/tokens';
import { CheckInGround, type BubbleMessage } from './MessageBubble';
import { RomanDraftFrame, romanMarked, romanMarkedBubble, type RomanDraftContext } from './RomanDraftMark';
import { SharedCard, sharedCardLabel } from '../share/shareCards';
import { ChatPhotos, type PhotoGone } from './ChatPhotos';

/** `sending`: a message with photos, which takes its time. */
export type SendState = 'sent' | 'failed' | 'waiting' | 'sending';

/** Style B time marks read "6:03 pm". */
export function timeB(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?(AM|PM)$/, (_m, p: string) => ` ${p.toLowerCase()}`);
}

/** Day mark text: main's date label, set as a Style B serif mark. */
export function dayB(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function useB() {
  const { semanticColors: sc } = useTheme();
  return useMemo(() => ({
    page: sc.bgPrimary, surface: sc.bgSurface, ink: sc.textPrimary, muted: sc.textMuted,
    mine: sc.accent, onMine: sc.textOnAccent, theirs: palette.cream,
    // Warm, not red: gold 800 text (6.65:1 on bone) on a gold 700 edge.
    warm: gold[800], warmEdge: gold[700],
  }), [sc]);
}

const initialOf = (name: string) => name.trim().charAt(0).toUpperCase();

export function StyleBHeader({ name, known, contactLabel, canOpenContact, onBack, onContact, right, topStyle }: {
  name: string;
  known: boolean;
  contactLabel: string;
  canOpenContact: boolean;
  onBack: () => void;
  onContact: () => void;
  right?: React.ReactNode;
  topStyle: { paddingTop: number };
}): React.ReactElement {
  const c = useB();
  return (
    <View style={[s.header, topStyle, { backgroundColor: c.page }]} testID="c3b-header">
      <TouchableOpacity onPress={onBack} accessibilityRole="button" accessibilityLabel="Go back" style={s.icon}>
        <Ionicons name="chevron-back" size={24} color={c.ink} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={onContact}
        disabled={!canOpenContact}
        accessibilityRole={canOpenContact ? 'button' : undefined}
        accessibilityState={{ disabled: !canOpenContact }}
        accessibilityLabel={contactLabel}
        style={s.who}
      >
        <View style={[s.avatar, { backgroundColor: c.mine }]}>
          {known ? <Text style={[s.avatarText, { color: c.onMine }]}>{initialOf(name)}</Text>
            : <Ionicons name="person-outline" size={20} color={c.onMine} />}
        </View>
        <View style={s.whoText}>
          <Text style={[s.name, { color: c.ink }]} numberOfLines={1}>{name}</Text>
          {known ? <Text style={[s.sub, { color: c.muted }]} numberOfLines={1}>Your coach</Text> : null}
        </View>
      </TouchableOpacity>
      {right ?? <View style={s.icon} />}
    </View>
  );
}

export function StyleBDayMark({ label }: { label: string }): React.ReactElement {
  const c = useB();
  return <Text style={[s.day, { color: c.ink }]}>{label}</Text>;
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
  /** ROMANMARK: the coach's rows carry it; a drafted one gets the Roman mark (RomanDraftFrame). */
  draftContext?: RomanDraftContext;
  /** A photo of this message that is not there: the page reads the message again (usePhotoGone). */
  onPhotoGone?: PhotoGone;
  /** Opens today's check-in. Only a page that hands it over gets the button: the client's. */
  onCheckIn?: (m: BubbleMessage) => void;
}

export function StyleBBubble({ message, isMe, state, groupEnd, readAt, showSent, animateIn, reduceMotion, onLongPress, onRetry, draftContext, onPhotoGone, onCheckIn }: StyleBBubbleProps): React.ReactElement {
  const c = useB();
  const marked = romanMarked(message, draftContext);
  const longPress = () => {
    HapticService.selection();
    onLongPress(message);
  };
  const failed = isMe && state === 'failed';
  const waiting = isMe && state === 'waiting';
  const card = message.deleted ? undefined : message.card;
  const photos = message.deleted ? undefined : message.photos;
  const checkIn = message.checkIn && !message.deleted && onCheckIn ? () => onCheckIn(message) : undefined;
  const filled = isMe && !failed && !waiting && !card;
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
  const photosSaid = !photos ? '' : photos.items.length > 1 ? `${photos.items.length} photos.` : 'Photo.';
  const marks = `${message.edited ? ' Edited.' : ''}${message.pinned ? ' Pinned.' : ''} Long press for actions.`;
  const quoted = message.deleted ? undefined : message.parent?.body;
  const meta = `${message.pinned ? 'Pinned  ' : ''}${message.edited ? 'Edited  ' : ''}${groupEnd ? timeB(message.created_at) : ''}`.trim();
  const edge = failed ? [s.edge, { borderColor: c.warmEdge }] : waiting ? [s.edge, s.dashed, { borderColor: c.muted }] : undefined;

  const pictures = photos ? (
    <ChatPhotos id={message.id} photos={photos} said={photos.words ? undefined : `${photosSaid}${marks}`} edge={edge} onSendAgain={failed ? onRetry : undefined} onLongPress={longPress} onGone={onPhotoGone} />
  ) : null;
  const bubble = (
    <Pressable
      onPress={failed ? onRetry : undefined}
      onLongPress={longPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={message.deleted
        ? 'Message deleted.'
        : `${photosSaid && `${photosSaid} `}${card ? sharedCardLabel(card) : `Message: ${message.body}.`}${marks}`}
      accessibilityHint="Long press for message actions."
      style={({ pressed }) => [
        s.bubble,
        { backgroundColor: filled ? c.mine : isMe && !card ? c.surface : c.theirs },
        card && s.card,
        edge,
        filled && groupEnd && s.tail,
        marked && !checkIn && romanMarkedBubble,
        pressed && s.pressed,
      ]}
    >
      {quoted !== undefined ? (
        <View accessibilityLabel={`Replying to: ${quoted}`} style={[s.quote, { backgroundColor: filled ? withAlpha(c.onMine, 0.14) : c.page }]}>
          <Text numberOfLines={2} style={[s.quoteText, { color: filled ? c.onMine : c.muted }]}>{quoted}</Text>
        </View>
      ) : null}
      {message.deleted
        ? <Text style={[s.body, s.deleted, { color: filled ? c.onMine : c.muted }]}>Message deleted</Text>
        : card ? <SharedCard card={card} /> : <Text style={[s.body, { color: text }]}>{message.body}</Text>}
    </Pressable>
  );

  return (
    <Animated.View testID={`c3b-row-${message.id}`} style={[isMe ? s.right : s.left, { marginBottom: groupEnd ? 16 : 4, opacity: enter, transform: [{ translateY: lift }] }]}>
      {photos?.words ? <View style={s.overWords}>{pictures}</View> : null}
      <RomanDraftFrame marked={marked} isMe={isMe} context={draftContext} width={80} inset={16} onLongPress={longPress}>
      {!photos || photos.words ? <CheckInGround color={c.theirs} inset={16} marked={marked} onCheckIn={checkIn}>{bubble}</CheckInGround> : (
        <View style={[s.withPhotos, isMe && s.right]}>
          {quoted !== undefined ? (
            <Pressable onLongPress={longPress} delayLongPress={350} accessibilityLabel={`Replying to: ${quoted}`} style={[s.quote, s.quoteAlone, { backgroundColor: c.theirs }]}>
              <Text numberOfLines={2} style={[s.quoteText, { color: c.muted }]}>{quoted}</Text>
            </Pressable>
          ) : null}
          {pictures}
        </View>
      )}
      </RomanDraftFrame>
      {!failed && !waiting && (meta || state === 'sending') ? (
        <Text style={[s.meta, { color: c.muted }]}>{state === 'sending' ? [meta, 'Sending…'].filter(Boolean).join(' · ') : meta}</Text>
      ) : null}
      {waiting ? (
        <View style={s.status}>
          <Ionicons name="time-outline" size={14} color={c.muted} />
          <Text style={[s.meta, { color: c.muted }]}>Waiting to send</Text>
        </View>
      ) : null}
      {failed ? (
        <TouchableOpacity onPress={onRetry} accessibilityRole="button" accessibilityLabel="Not sent. Tap to send again" style={[s.status, s.retry]}>
          <Ionicons name="alert-circle-outline" size={14} color={c.warm} />
          <Text style={[s.meta, { color: c.warm }]}>Not sent. Tap to send again</Text>
        </TouchableOpacity>
      ) : null}
      {readAt ? <Text style={[s.meta, { color: c.muted }]}>{`Read ${timeB(readAt)}`}</Text> : null}
      {!readAt && showSent ? <Text style={[s.meta, { color: c.muted }]}>Sent</Text> : null}
    </Animated.View>
  );
}

/** Offline with two or more waiting: C3-S-58 under them (a single one says "Waiting to send" on its own). */
export function StyleBQueued({ count }: { count: number }): React.ReactElement | null {
  const c = useB();
  if (count < 2) return null;
  return (
    <View style={[s.queued, { backgroundColor: c.theirs }]}>
      <Text style={[s.meta, { color: c.ink, marginTop: 0 }]}>{`${count} messages send when you reconnect.`}</Text>
    </View>
  );
}

/** First message: one deep-forest hero card, then main's prompt. */
export function StyleBFirstCard({ coachName }: { coachName: string }): React.ReactElement {
  const c = useB();
  const fade = useRef(new Animated.Value(0)).current; // index section 5: the first card fades in (no movement)
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 250, easing: Easing.bezier(...motion.easing.decel), useNativeDriver: true }).start();
  }, [fade]);
  return (
    <Animated.View style={[s.first, { opacity: fade }]} testID="c3b-first">
      <View style={[s.hero, { backgroundColor: c.mine }]}>
        <View style={s.heroTop}>
          <View style={[s.heroAvatar, { backgroundColor: c.onMine }]}>
            <Text style={[s.heroInitial, { color: c.mine }]}>{initialOf(coachName)}</Text>
          </View>
          <Text style={[s.overline, { color: palette.cream }]}>Your coach</Text>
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

/** Loading: bubble-shaped placeholders; the pulse holds still under Reduce Motion (Skeleton). */
export function StyleBLoading(): React.ReactElement {
  return (
    <View style={s.loading} accessible accessibilityRole="progressbar" accessibilityLabel="Loading your messages" testID="c3b-loading">
      {SKELETON.map(([side, width, height], i) => (
        <View key={i} style={{ alignItems: side, marginBottom: 12 }}>
          <Skeleton width={width} height={height} borderRadius={radius.card} />
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 8, gap: 4 },
  icon: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  who: { flex: 1, minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...typography.h3, fontFamily: 'CormorantGaramond_400Regular', fontWeight: '400' },
  whoText: { flex: 1 },
  name: { ...typography.h4 },
  sub: { ...typography.bodySmall, lineHeight: 20 },
  day: { ...typography.h3, fontFamily: 'CormorantGaramond_400Regular', fontWeight: '400', textAlign: 'center', marginTop: 8, marginBottom: 16 },
  right: { alignItems: 'flex-end' },
  left: { alignItems: 'flex-start' },
  withPhotos: { alignItems: 'flex-start', gap: 4 },
  overWords: { maxWidth: '80%', marginBottom: 4 }, // as wide as a bubble may be; Roman's mark belongs to the words under them
  // 44 x 44 pt at least: a one-letter reply ("k") is still a full tap and long-press target. Width: RomanDraftFrame.
  bubble: { minWidth: layout.touchMin, minHeight: layout.touchMin, borderRadius: radius.card, paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'center' },
  tail: { borderBottomRightRadius: radius.control },
  card: { width: 288, maxWidth: '100%', padding: 12 },
  edge: { borderWidth: 1 },
  dashed: { borderStyle: 'dashed' },
  pressed: { opacity: 0.85 },
  body: { ...typography.body },
  deleted: { fontStyle: 'italic' },
  quote: { borderRadius: radius.control, paddingVertical: 6, paddingHorizontal: 10, marginBottom: 6 },
  quoteAlone: { marginBottom: 0 },
  quoteText: { ...typography.bodySmall, fontSize: 13 },
  meta: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, marginTop: 4, paddingHorizontal: 4, fontVariant: ['tabular-nums'] },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  retry: { minHeight: layout.touchMin },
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
