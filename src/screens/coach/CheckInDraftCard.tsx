/**
 * CHECKIN-DRAFT-M (ctx#503 B-list frame; owner #203-E14 "A and drafts list"): Roman's reply to a client's check-in as a
 * card in Roman's drafts list (main's PendingAiDraftsScreen), in the one card of that list (DraftCardParts): the client's name, Check-in ·
 * {day}, Roman's words, Drafted by Roman, Not sent, Review draft (the sheet at ready) and Back to check-in (the file).
 */
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { coachInboxB as B, layout, typography } from '../../theme/tokens';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { DraftShell, DraftedByRoman } from './DraftCardParts';
import { dayWord, type CheckInDraft } from './checkInDrafts';

export function CheckInDraftCard({ draft, name, onReview, onBack }: { draft: CheckInDraft; name: string; onReview: () => void; onBack: () => void }) {
  return (
    <DraftShell kind={`Check-in · ${dayWord(draft.day)}`} name={name} testID={`checkin-draft-card-${draft.draftId}`}>
      <Text style={s.body} numberOfLines={4}>{draft.body}</Text>
      <DraftedByRoman beside="Not sent" />
      <PrimaryButton label="Review draft" onPress={onReview} haptic={false} />
      <Pressable style={s.back} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to check-in" hitSlop={4}>
        <Ionicons name="chevron-back" size={22} color={B.deep} />
        <Text style={s.backText}>Back to check-in</Text>
      </Pressable>
    </DraftShell>
  );
}

const s = StyleSheet.create({
  // ROUND-989: the frame's words are its small body (B-list-390-100: about 14 pt on a 20 pt line), four lines whole at 390 pt.
  body: { ...typography.bodySmall, color: B.body },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: layout.touchMin, alignSelf: 'flex-start' },
  backText: { ...typography.body, fontSize: 15, color: B.deep },
});
