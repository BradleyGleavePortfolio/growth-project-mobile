/**
 * COACH-SETTINGS-C-M: Edit bio. Its words, its limit and what became of a save come from useCoachBio. Until the saved bio
 * was read the box is closed; with no answer it leaves its place to that sentence and "Try again" (COACH-SETTINGS-2-M).
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { colors, typography } from '../../src/theme/tokens';
import { StyleCInput } from '../../src/ui/layout/StyleCYouPage';
import { SettingsSheet } from '../../src/screens/coach/settings/SettingsSheet';
import { BIO_LIMIT, type useCoachBio } from '../../src/screens/coach/settings/useCoachBio';

export function BioSheet({ bio }: { bio: ReturnType<typeof useCoachBio> }) {
  if (bio.unread === 'never') {
    return (
      <SettingsSheet visible={bio.open} title="Edit bio" error={bio.unread} action="Try again" spoken="Try again" busy={false}
        onAction={() => void bio.read()} onCancel={bio.close} />
    );
  }
  const reading = bio.unread === '';
  return (
    <SettingsSheet visible={bio.open} title="Edit bio" error={bio.error} action="Save" spoken="Save bio" busy={bio.saving || reading}
      held={bio.saving} onAction={() => void bio.save()} onCancel={bio.close}>
      {/* The box grows with its words and the sheet scrolls: one thing to scroll, not one in another. */}
      <StyleCInput value={bio.words} onChangeText={bio.type} placeholder={reading ? undefined : 'Tell your clients about yourself...'} accessibilityLabel="Bio"
        multiline scrollEnabled={false} maxLength={BIO_LIMIT} textAlignVertical="top" editable={!bio.saving && !reading} style={s.box} />
      <Text style={s.count}>{bio.words.length}/{BIO_LIMIT}</Text>
    </SettingsSheet>
  );
}

const s = StyleSheet.create({
  box: { minHeight: 120 },
  count: { ...typography.bodySmall, color: colors.graphite, textAlign: 'right', marginTop: -4, fontVariant: ['tabular-nums'] },
});
