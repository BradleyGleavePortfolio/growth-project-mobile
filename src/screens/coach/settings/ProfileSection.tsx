import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import type { SettingsStyles } from './styles';
import { Overline } from '../../../ui';

export function ProfileSection({
  initials,
  name,
  email,
  bio,
  onOpenBio,
  onOpenPassword,
  colors,
  styles,
}: {
  initials: string;
  /** The coach's saved name (utils/userName fullNameFor): null when none, never an address. */
  name: string | null;
  email?: string;
  /** The saved words; null: no row (a sub-coach has no bio). */
  bio: string | null;
  onOpenBio: () => void;
  onOpenPassword: () => void;
  colors: ThemeColors;
  styles: SettingsStyles;
}) {
  return (
    <>
      {/* Coach Profile */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={styles.profileInfo}>
          <Text style={styles.profileRole}>Coach</Text>
          <Text style={styles.profileName} numberOfLines={2}>
            {name}
          </Text>
          <Text style={styles.profileEmail}>{email}</Text>
        </View>
      </View>

      {/* Account */}
      <Overline style={styles.sectionHeader}>Account</Overline>
      <View style={styles.section}>
        <View style={styles.row}>
          <Ionicons name="person-outline" size={20} color={colors.textSecondary} />
          {/* FIX-1092-1 (a): the label keeps its width as Email's does (W11) and takes only the free space, so a long
              saved name wraps on the right and never squeezes "Name". */}
          <Text style={[styles.rowLabelFixed, local.labelFill]}>Name</Text>
          {/* Item 5 (SE_A): a blank name says so in the muted value style. */}
          {name ? (
            <Text style={[styles.rowValue, local.valueEnd]}>
              {name}
            </Text>
          ) : (
            <Text style={styles.rowValueMuted} numberOfLines={1}>Not added yet</Text>
          )}
        </View>
        <View style={styles.divider} />
        <View style={styles.row}>
          <Ionicons name="mail-outline" size={20} color={colors.textSecondary} />
          {/* Item 4 (SE_A): the label keeps its width; the address takes one line, cut in the middle. */}
          <Text style={styles.rowLabelFixed}>Email</Text>
          <Text style={styles.rowValueEmail} numberOfLines={1} ellipsizeMode="middle">
            {email}
          </Text>
        </View>
        <View style={styles.divider} />
        {bio === null ? null : (
          <>
            <TouchableOpacity
              style={styles.row}
              onPress={onOpenBio}
              accessibilityRole="button"
              accessibilityLabel="Edit bio"
            >
              <Ionicons name="create-outline" size={20} color={colors.textSecondary} />
              <Text style={styles.rowLabel}>Bio</Text>
              <Text style={styles.rowValueMuted} numberOfLines={1}>
                {bio || 'Add a bio'}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </TouchableOpacity>
            <View style={styles.divider} />
          </>
        )}
        <TouchableOpacity
          style={styles.row}
          onPress={onOpenPassword}
          accessibilityRole="button"
          accessibilityLabel="Change password"
        >
          <Ionicons name="lock-closed-outline" size={20} color={colors.textSecondary} />
          <Text style={styles.rowLabel}>Change password</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
    </>
  );
}

// FIX-1092-1 (a): the Name row on the Email row's rule. The label never shrinks (rowLabelFixed) and grows into the free
// space, so a short name or "Not added yet" still sits at the row's end; a long name wraps, right-aligned.
const local = StyleSheet.create({
  labelFill: { flexGrow: 1 },
  valueEnd: { textAlign: 'right' },
});
