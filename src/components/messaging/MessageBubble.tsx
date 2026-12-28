/**
 * MessageBubble — iMessage-grade DM bubble with long-press affordance.
 *
 * Renders a single chat bubble for the DM thread. The bubble itself is wrapped
 * in a Pressable that surfaces `onLongPress` which is the entry point to the
 * action sheet (Reply / Copy / Report).
 *
 * Visual rules:
 *   - own messages align right with a forest hairline
 *   - incoming messages align left on the page, without a bubble fill
 *   - replies render a quoted parent stub above the bubble body
 *   - the long-press hold triggers a selection haptic
 *   - a shared card (SHARE-B) draws on white with a sage line on either side, the coach's view of a client's Send to {coach}
 *   - a message that asks for a check-in (CHECKIN-BUTTON-M) has the button "Check in" under its words, where the page opens one
 */
import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useThreadColors, type ThreadColors } from './thread/useThreadColors';
import { forestPop, layout, neutral, typography, radius } from '../../theme/tokens';
import { RomanDraftFrame, romanMarked, romanMarkedBubble, type RomanDraftContext } from './RomanDraftMark';
import { SharedCard, sharedCardLabel } from '../share/shareCards';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import type { ShareSnapshot } from '../../api/shareCardApi';
import type { ThreadPhotos } from './threadV2';

export interface BubbleMessage {
  id: string;
  body: string;
  created_at: string;
  pending?: boolean;
  read_at?: string | null;
  parent?: {
    id: string;
    body: string;
    sender_role: 'coach' | 'client';
  } | null;
  /** messaging v2: tombstone (delete for everyone erased the content), edited, pinned in this thread. */
  deleted?: boolean;
  edited?: boolean;
  pinned?: boolean;
  drafted?: boolean;
  /** SHARE-B: the share card this message is (it has no text). */
  card?: ShareSnapshot;
  /** CHAT-PHOTO-SEE-M: its photos, drawn by StyleBBubble; this bubble shows the body, which names them. */
  photos?: ThreadPhotos;
  /** CHECKIN-BUTTON-M: it asks for a check-in (threadV2). */
  checkIn?: { ref: string | null };
}

export interface MessageBubbleProps {
  message: BubbleMessage;
  isMe: boolean;
  receipt?: React.ReactNode;
  showTimestamp?: boolean;
  onLongPress: (m: BubbleMessage) => void;
  onPressParent?: (parentId: string) => void;
  draftContext?: RomanDraftContext;
  /** Opens today's check-in. Only a page that hands it over gets the button: the client's. */
  onCheckIn?: (m: BubbleMessage) => void;
}

/**
 * CHECKIN-BUTTON-M: the ground of a message that asks for a check-in, in both bubbles. The words and the button stand on it
 * one after the other, never one in the other: the words are one button to a screen reader, and nothing inside them can be
 * reached. Any other message (no `onCheckIn`) is its words alone, as they come in.
 */
export function CheckInGround({ color, inset, marked, onCheckIn, children }: {
  color: string;
  /** The side padding of the words, so the button is as wide as they are. */
  inset: number;
  /** Roman's mark stands on the bottom corner: the room for it is under the button then, not under the words. */
  marked: boolean;
  onCheckIn?: () => void;
  children: React.ReactNode;
}): React.ReactElement {
  if (!onCheckIn) return <>{children}</>;
  return (
    <View style={[ground.box, { backgroundColor: color }, marked && romanMarkedBubble]}>
      {children}
      <PrimaryButton label="Check in" accessibilityHint="Opens today's check-in." onPress={onCheckIn} style={[ground.button, { marginHorizontal: inset }]} />
    </View>
  );
}

export function MessageBubble({
  message,
  isMe,
  receipt,
  showTimestamp = true,
  onLongPress,
  onPressParent,
  draftContext,
  onCheckIn,
}: MessageBubbleProps): React.ReactElement {
  const colors = useThreadColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const marked = romanMarked(message, draftContext);
  const card = message.deleted ? undefined : message.card;
  const checkIn = message.checkIn && !message.deleted && onCheckIn ? () => onCheckIn(message) : undefined;

  const handleLongPress = (): void => {
    HapticService.selection();
    onLongPress(message);
  };

  const formatTime = (iso: string): string => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  };

  return (
    <View
      style={[
        styles.row,
        isMe ? styles.rowRight : styles.rowLeft,
        message.pending ? styles.rowPending : undefined,
      ]}
    >
      <RomanDraftFrame marked={marked} isMe={isMe} context={draftContext} width={78} inset={14} onLongPress={handleLongPress}>
      <CheckInGround color={colors.background} inset={14} marked={marked} onCheckIn={checkIn}>
      <Pressable
        onLongPress={handleLongPress}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={
          message.deleted
            ? 'Message deleted.'
            : `${card ? sharedCardLabel(card) : `Message: ${message.body}.`}${message.edited ? ' Edited.' : ''}${message.pinned ? ' Pinned.' : ''} Long press for actions.`
        }
        accessibilityHint="Long press for message actions."
        style={({ pressed }) => [
          styles.bubble,
          card ? styles.bubbleCard : isMe ? styles.bubbleMe : styles.bubbleThem,
          marked && !checkIn && romanMarkedBubble,
          pressed && styles.bubblePressed,
        ]}
      >
        {message.parent && !message.deleted ? (
          <Pressable
            onPress={
              onPressParent && message.parent
                ? () => onPressParent(message.parent!.id)
                : undefined
            }
            style={[
              styles.replyStub,
              isMe ? styles.replyStubMe : styles.replyStubThem,
            ]}
            accessibilityRole={onPressParent ? 'button' : undefined}
            accessibilityLabel={`Replying to: ${message.parent.body}`}
          >
            <View style={styles.replyStubBar} />
            <Text
              numberOfLines={2}
              style={[
                styles.replyStubText,
                isMe ? styles.replyStubTextMe : styles.replyStubTextThem,
              ]}
            >
              {message.parent.body}
            </Text>
          </Pressable>
        ) : null}

        {message.deleted ? (
          <Text style={[styles.body, styles.bodyDeleted, isMe && styles.timeMe]}>Message deleted</Text>
        ) : card ? (
          <SharedCard card={card} />
        ) : (
          <Text style={[styles.body, isMe && styles.bodyMe]}>{message.body}</Text>
        )}
        {(showTimestamp || message.edited || message.pinned || message.pending) && <Text style={[styles.time, isMe && styles.timeMe]}>
          {message.deleted ? '' : `${message.pinned ? 'Pinned  ' : ''}${message.edited ? 'Edited  ' : ''}`}
          {showTimestamp ? formatTime(message.created_at) : ''}
          {message.pending ? '  ' : ''}
          {message.pending ? (
            <Ionicons name="time-outline" size={10} color={colors.textMuted} />
          ) : null}
        </Text>}
      </Pressable>
      </CheckInGround>
      </RomanDraftFrame>

      {receipt ? <View style={styles.receiptWrap}>{receipt}</View> : null}
    </View>
  );
}

const ground = StyleSheet.create({
  box: { borderRadius: radius.card, paddingBottom: 16 },
  button: { minHeight: layout.touchMin },
});

const makeStyles = (colors: ThreadColors) =>
  StyleSheet.create({
    row: { marginBottom: 12 },
    rowRight: { alignItems: 'flex-end' },
    rowLeft: { alignItems: 'flex-start' },
    rowPending: { opacity: 1 },

    bubble: {
      borderRadius: radius.card,
      minHeight: 44,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    bubbleMe: { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.primary },
    bubbleThem: {
      backgroundColor: colors.background,
    },
    bubbleCard: { backgroundColor: neutral[0], borderWidth: 1, borderColor: forestPop.sageLine, width: 288, maxWidth: '100%', padding: 12 },
    bubblePressed: { opacity: 0.85 },

    body: { ...typography.body, color: colors.textPrimary },
    bodyMe: { color: colors.textPrimary },
    bodyDeleted: { fontStyle: 'italic', color: colors.textMuted },

    time: { ...typography.bodySmall, fontSize: 13, color: colors.textMuted, marginTop: 4, alignSelf: 'flex-end', fontVariant: ['tabular-nums'] },
    timeMe: { color: colors.textMuted },

    receiptWrap: { marginTop: 2, alignSelf: 'flex-end' },

    replyStub: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 6,
      paddingHorizontal: 8,
      // Nested inside the 16 pt bubble: the smaller radius keeps the corners concentric.
      borderRadius: radius.control,
      minHeight: 44,
      marginBottom: 6,
    },
    replyStubMe: { backgroundColor: colors.background },
    replyStubThem: { backgroundColor: colors.background },
    replyStubBar: {
      width: StyleSheet.hairlineWidth,
      alignSelf: 'stretch',
      backgroundColor: colors.primary,
    },
    replyStubText: { ...typography.bodySmall, flex: 1, fontSize: 13 },
    replyStubTextMe: { color: colors.textMuted },
    replyStubTextThem: { color: colors.textSecondary },
  });

export default MessageBubble;
