/**
 * ThreadV2Parts — the messaging v2 thread UI shared by the client and coach
 * thread screens: message and mute menus, edit sheet, pinned bar, mute bell.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { Ionicons } from '@expo/vector-icons';
import { useThreadColors, type ThreadColors } from './thread/useThreadColors';
import { typography, radius } from '../../theme/tokens';
import ActionMenu, { type ActionMenuOption } from './ActionMenu';
import { messageActionOptions, type ThreadV2Fields } from './threadV2';
import type { useThreadV2 } from '../../hooks/useThreadV2';
import { MESSAGE_BODY_MAX, MUTE_LABELS, type MuteDuration, type ThreadMessage } from '../../api/messagingV2Api';
import { PHOTO_WORD } from '../community/space-chat/SpaceReplyQuote';

export interface ThreadV2Target {
  id: string;
  body: string;
  created_at: string;
  pending?: boolean;
  v2?: ThreadV2Fields;
}

export interface ThreadV2MenusProps {
  thread: ReturnType<typeof useThreadV2>;
  target: ThreadV2Target | null;
  isMine: boolean;
  onClose: () => void;
  onReply: () => void;
  onCopy: () => void;
  onReport: () => void;
  onRetry?: (target: ThreadV2Target) => void;
  /** Given for an unsent message that can be taken away. */
  onRemove?: (target: ThreadV2Target) => void;
  /** The unsent message is never sent again: no Send again. */
  stays?: boolean;
  muteOpen: boolean;
  onMuteClose: () => void;
}

/** Long-press menu (rules in messageActionOptions), thread mute menu, edit sheet. */
export function ThreadV2Menus(p: ThreadV2MenusProps): React.ReactElement {
  const t = p.target;
  const { thread } = p;
  const options = t
    ? messageActionOptions({
        isMine: p.isMine,
        pending: !!t.pending,
        deleted: !!t.v2?.deleted,
        hasText: !!t.body && t.v2?.photos?.words !== false, // "Photo" is nobody's word: nothing to copy or edit
        pinned: !!t.v2?.pinned_at,
        createdAt: t.created_at,
        removable: !!p.onRemove,
        stays: p.stays,
      })
    : [];
  const onSelect = (key: string) => {
    if (!t) return;
    if (key === 'reply') p.onReply();
    else if (key === 'copy') p.onCopy();
    else if (key === 'report') p.onReport();
    else if (key === 'edit') thread.startEdit({ id: t.id, body: t.body });
    else if (key === 'pin' || key === 'unpin') void thread.pin(t.id, key === 'pin');
    else if (key === 'delete') thread.confirmDelete(t.id);
    else if (key === 'retry') p.onRetry?.(t);
    else if (key === 'remove') p.onRemove?.(t);
  };
  return (
    <>
      <ActionMenu visible={!!t} title={t && !t.v2?.deleted ? t.body : undefined} options={options} onSelect={onSelect} onClose={p.onClose} />
      <ActionMenu
        visible={p.muteOpen}
        title="Notifications for this conversation"
        options={muteOptions(thread.muted)}
        onSelect={(key) => void thread.setMute(key as MuteDuration)}
        onClose={p.onMuteClose}
      />
      <EditMessageSheet draft={thread.editing} busy={thread.busy} onSave={(b) => void thread.saveEdit(b)} onCancel={thread.cancelEdit} />
    </>
  );
}

export function MuteBell({ muted, onPress, color }: { muted: boolean | null; onPress: () => void; /** For a bell on the green bar. */ color?: string }): React.ReactElement {
  const colors = useThreadColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      accessibilityRole="button"
      accessibilityLabel={muted ? 'Conversation muted. Change notifications' : 'Mute or unmute this conversation'}
      testID="thread-mute-button"
      style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={muted ? 'notifications-off-outline' : 'notifications-outline'} size={22} color={color ?? colors.textPrimary} />
    </TouchableOpacity>
  );
}

type IndexScroller = { scrollToIndex: (p: { index: number; animated?: boolean; viewPosition?: number }) => void };

/** Pinned-bar tap: scroll to the message if loaded, else say how to reach it. */
export function jumpToMessage(list: IndexScroller | null, items: Array<{ id: string }>, id: string): void {
  const index = items.findIndex((m) => m.id === id);
  if (index >= 0) list?.scrollToIndex({ index, animated: true, viewPosition: 0.3 });
  else Alert.alert('Pinned message', 'That pinned message is older than the messages loaded here. Tap Load older to reach it.');
}

export function muteOptions(muted: boolean | null): ActionMenuOption[] {
  const out: ActionMenuOption[] = [];
  if (muted !== false) out.push({ key: 'off', label: MUTE_LABELS.off, icon: 'notifications-outline' });
  (['1h', '8h', '1d', '7d', 'forever'] as const).forEach((d) =>
    out.push({ key: d, label: MUTE_LABELS[d], icon: 'notifications-off-outline' }),
  );
  return out;
}

export function pinPreview(m: ThreadMessage): string {
  const text = (m.body ?? '').replace(/\s+/g, ' ').trim();
  if (text) return text;
  if (m.voice_url) return 'Voice note';
  return m.image ? PHOTO_WORD : 'Message'; // DM-PARITY-CC-KINDS-M: a photo with no caption, as space chat names it
}

/** The thread's pins (newest first); each tap jumps to the next one in turn. */
export function PinnedBar({ pins, onOpen }: { pins: ThreadMessage[]; onOpen: (id: string) => void }): React.ReactElement | null {
  const colors = useThreadColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (index >= pins.length) setIndex(0);
  }, [pins.length, index]);
  if (pins.length === 0) return null;
  const current = pins[Math.min(index, pins.length - 1)];
  const label = pins.length > 1 ? `Pinned ${Math.min(index, pins.length - 1) + 1} of ${pins.length}` : 'Pinned';
  return (
    <Pressable
      style={styles.bar}
      onPress={() => {
        onOpen(current.id);
        setIndex((i) => (i + 1) % pins.length);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${pinPreview(current)}. Tap to show it in the conversation.`}
      testID="thread-pinned-bar"
    >
      <Ionicons name="pin-outline" size={18} color={colors.primaryText} />
      <View style={styles.barText}>
        <Text style={styles.barLabel} maxFontSizeMultiplier={1.3}>{label}</Text>
        <Text style={styles.barPreview} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {pinPreview(current)}
        </Text>
      </View>
    </Pressable>
  );
}

type EditSheetProps = { draft: { id: string; body: string } | null; busy: boolean; onSave: (b: string) => void; onCancel: () => void };

/** Edit a sent message (author, 48 hours, text only). */
function EditMessageSheet({ draft, busy, onSave, onCancel }: EditSheetProps): React.ReactElement | null {
  const colors = useThreadColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [text, setText] = useState(draft?.body ?? '');
  useEffect(() => setText(draft?.body ?? ''), [draft?.id, draft?.body]);
  if (!draft) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      {/* The sheet rises above the keyboard so Save stays in view (as LogPlannedMealButton). */}
      <KeyboardAvoidingView style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityRole="button" accessibilityLabel="Cancel editing" />
        {/* Not one element: VoiceOver would not reach the box, Cancel and Save inside it. */}
        <Pressable accessible={false} style={styles.sheet} onPress={() => undefined}>
          <Text style={styles.sheetTitle}>Edit message</Text>
          <Text style={styles.sheetHint}>Both people see that the message was edited.</Text>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            multiline
            autoFocus
            maxLength={MESSAGE_BODY_MAX}
            accessibilityLabel="Edited message text"
          />
          <View style={styles.actions}>
            <Pressable onPress={onCancel} style={styles.cancel} accessibilityRole="button" accessibilityLabel="Cancel">
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => onSave(text)}
              disabled={busy || !text.trim()}
              style={[styles.save, (busy || !text.trim()) && styles.saveOff]}
              accessibilityRole="button"
              accessibilityLabel="Save edit"
              accessibilityState={{ disabled: busy || !text.trim() }}
            >
              {busy ? <ActivityIndicator size="small" color={colors.textOnDisabled} /> : <Text style={[styles.saveText, !text.trim() && { color: colors.textOnDisabled }]}>Save</Text>}
            </Pressable>
          </View>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (colors: ThreadColors) =>
  StyleSheet.create({
    bar: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 10, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.background, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    barText: { flex: 1 },
    barLabel: { ...typography.eyebrow, color: colors.textMuted },
    barPreview: { ...typography.bodySmall, fontSize: 13, color: colors.textPrimary },
    backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.background, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, padding: 16, paddingBottom: 36, gap: 10 },
    sheetTitle: { ...typography.h2, color: colors.textPrimary },
    sheetHint: { ...typography.bodySmall, fontSize: 13, color: colors.textMuted },
    input: { ...typography.body, minHeight: 80, maxHeight: 200, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, padding: 10, color: colors.textPrimary, textAlignVertical: 'top' },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 },
    cancel: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 10 },
    cancelText: { ...typography.bodySmall, color: colors.textPrimary },
    save: { minHeight: 44, paddingHorizontal: 18, paddingVertical: 10, borderRadius: radius.button, backgroundColor: colors.primary, minWidth: 72, alignItems: 'center' },
    saveOff: { backgroundColor: colors.disabledBg },
    saveText: { ...typography.bodyMd, color: colors.textOnPrimary },
  });
