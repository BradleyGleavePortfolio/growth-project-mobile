/**
 * SC-M3 (agent 184): the sheet a press and hold on a space chat row opens (GOAL C6CHAT-S-V2 c04, without its reactions:
 * one sheet in the page's white, 24 top corners, a grab, icon rows). Reply and Copy carry MessageActionSheet's labels and icons; Copy is
 * on text rows only. The sheet's Cancel and its scrim's "Close" are the space info sheet's and SafetyMenu's.
 * CHAT-LOOK-M (GOAL 9, "No dots button on a message"): this sheet is where Report, Block {name}, Delete (the viewer's own)
 * and the coach's Remove for everyone are, in SafetyMenu's words. The screen runs each through SafetyMenu's way in once
 * this sheet has gone, so this sheet runs no flow.
 * As in SafetyMenu, on iOS what a row does runs once the sheet has gone (the Modal's onDismiss), so the keyboard Reply
 * brings up never meets a closing sheet.
 * REPORT-ANY-M (#200-S4, c04): Report and Block {name} after Copy, in c04's order.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SheetHairline } from './SpaceStreamLines';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, forestPop as fp, radius, semantic, spacing, withAlpha } from '../../../theme/tokens';

export interface SpaceMessageSheetProps {
  /** LEAVE-MUTE-M (D2b, Style 1 s1_L8): the held message's thread as the server keeps it for her (null: neither). */
  thread?: 'muted' | 'left' | null;
  /** Mute thread (LM-01), or Unmute thread (LM-02) on a muted one; given only on a thread's first message. */
  onMuteThread?: () => void;
  /** Leave thread (LM-03), or Follow thread (LM-04) on a left one. */
  onLeaveThread?: () => void;
  onReply?: () => void;
  onCopy?: () => void;
  /** REPORT-ANY-M: SafetyMenu's Report (its words, icon and spoken label), for another person's message. */
  onReport?: () => void;
  /** REPORT-ANY-M: SafetyMenu's Block {name}, where this person may be blocked (canBlockInSpace). */
  onBlock?: () => void;
  blockName?: string;
  /** CHAT-LOOK-M: SafetyMenu's Remove for everyone, the coach's on another person's message. */
  onRemove?: () => void;
  /** CHAT-LOOK-M: SafetyMenu's Delete, on the viewer's own message; `noun` is what it is ("message", "voice note"). */
  onDelete?: () => void;
  noun?: string;
  /** This viewer already reported it: SafetyMenu's own line, "Reported", stands where Report stood. */
  reported?: boolean;
  onClose: () => void;
}

export default function SpaceMessageSheet({ onReply, onCopy, onReport, onBlock, blockName, onRemove, onDelete, noun = 'message', reported, onClose, thread, onMuteThread, onLeaveThread }: SpaceMessageSheetProps): React.ReactElement {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(true);
  const after = useRef<(() => void) | null>(null);
  const gone = () => {
    const next = after.current;
    after.current = null;
    onClose();
    next?.();
  };
  // Unmounted mid-close (the page left): still do what was asked.
  useEffect(() => () => { after.current?.(); }, []);
  const close = (next?: () => void) => {
    after.current = next ?? null;
    if (Platform.OS === 'ios') setOpen(false);
    else gone();
  };
  const row = (icon: keyof typeof Ionicons.glyphMap, label: string, run: () => void, id: string, spoken = label, tint?: string) => (
    <TouchableOpacity onPress={() => close(run)} accessibilityRole="button" accessibilityLabel={spoken} style={s.row} testID={`space-chat-sheet-${id}`}>
      <Ionicons name={icon} size={22} color={tint ?? fp.forest} />
      <Text style={[s.rowText, tint ? { color: tint } : null]}>{label}</Text>
    </TouchableOpacity>
  );
  const threadRows = !!(onMuteThread || onLeaveThread);
  return (
    <Modal transparent visible={open} animationType="slide" statusBarTranslucent onRequestClose={() => close()} onDismiss={gone}>
      <View style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityRole="button" accessibilityLabel="Close" testID="space-chat-sheet-scrim" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + spacing.sm }]} accessibilityViewIsModal onAccessibilityEscape={() => close()} testID="space-chat-sheet">
          <View style={s.grab} />
          <ScrollView style={s.rows} alwaysBounceVertical={false} testID="space-chat-sheet-rows">
            {onReply ? row('return-up-back-outline', 'Reply', onReply, 'reply') : null}
            {onCopy ? row('copy-outline', 'Copy', onCopy, 'copy') : null}
            {threadRows ? <SheetHairline /> : null}
            {onMuteThread ? (thread === 'muted' ? row('notifications-outline', 'Unmute thread', onMuteThread, 'unmute-thread')
              : row('notifications-off-outline', 'Mute thread', onMuteThread, 'mute-thread')) : null}
            {onLeaveThread ? (thread === 'left' ? row('enter-outline', 'Follow thread', onLeaveThread, 'follow-thread')
              : row('exit-outline', 'Leave thread', onLeaveThread, 'leave-thread')) : null}
            {threadRows && (onReport || reported || (onBlock && blockName) || onRemove || onDelete) ? <SheetHairline /> : null}
            {onReport ? row('flag-outline', 'Report', onReport, 'report', 'Report this content') : null}
            {reported ? (
              <View accessible accessibilityLabel="Reported" accessibilityState={{ disabled: true }} style={s.row} testID="space-chat-sheet-reported">
                <Ionicons name="checkmark" size={22} color={fp.n700} />
                <Text style={[s.rowText, { color: fp.n700 }]}>Reported</Text>
              </View>
            ) : null}
            {onBlock && blockName ? row('remove-circle-outline', `Block ${blockName}`, onBlock, 'block', undefined, semantic.danger.fg) : null}
            {onRemove ? row('trash-outline', 'Remove for everyone', onRemove, 'remove', undefined, semantic.danger.fg) : null}
            {onDelete ? row('trash-outline', `Delete ${noun}`, onDelete, 'delete', `Delete this ${noun}`, semantic.danger.fg) : null}
          </ScrollView>
          <TouchableOpacity onPress={() => close()} accessibilityRole="button" accessibilityLabel="Cancel" style={s.cancel} testID="space-chat-sheet-cancel">
            <Text style={s.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.4) },
  // As tall as its rows; on a short phone or with large letters they scroll and Cancel stays under them.
  sheet: { maxHeight: '92%', backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 8 },
  rows: { flexGrow: 0 },
  grab: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 10, backgroundColor: fp.sageLine },
  // c04's rows: a 22 pt forest icon, 16 pt words, 48 pt tall (c04 draws 41; 44 is the floor); SafetyMenu's centred Cancel
  // (600 16, 44 tall) under them.
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  rowText: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 21, color: fp.ink, flexShrink: 1 },
  cancel: { minHeight: 44, marginTop: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 16, lineHeight: 20, color: fp.forest },
});
