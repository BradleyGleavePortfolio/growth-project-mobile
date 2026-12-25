import React from 'react';
import type { AccountStatus } from '../../src/services/api';
import { colors, semantic } from '../../src/theme/tokens';
import { TextLink } from '../../src/ui';
import { StyleCGroup, StyleCRow, StyleCSection } from '../../src/ui/layout/StyleCYouPage';
import { SettingsRow } from '../../src/screens/coach/settings/SettingsRow';

/** Privacy and data: trust, the data export, the three states of the account's deletion, and the quiet Sign out under them. */
export function DangerZone({
  accountStatus, accountStatusLoading, deletionBusy, permanentDate, onOpenTrustCenter, onOpenDataExport, onOpenDeleteAccount, onCancelDeletion, onSignOut,
}: {
  accountStatus: AccountStatus | null;
  accountStatusLoading: boolean;
  deletionBusy: boolean;
  permanentDate: string | null;
  onOpenTrustCenter: () => void;
  onOpenDataExport: () => void;
  onOpenDeleteAccount: () => void;
  onCancelDeletion: () => void;
  onSignOut: () => void;
}) {
  return (
    <StyleCSection title="Privacy and data">
      <StyleCGroup>
        <StyleCRow icon="shield-checkmark-outline" label="Trust and privacy" onPress={onOpenTrustCenter} />
        {/* Phase 10 — GDPR Article 20 data portability */}
        <StyleCRow icon="download-outline" label="My data" accessibilityHint="Download a copy of your personal data" onPress={onOpenDataExport} />
        {accountStatusLoading ? (
          <StyleCRow icon="trash-outline" label="Account deletion" value="Checking…" />
        ) : accountStatus?.deletionScheduled ? (
          <SettingsRow icon="time-outline" color={semantic.warning.fg} label="Deletion scheduled"
            detail={permanentDate ? `Permanent on ${permanentDate} — tap to cancel` : 'Tap to cancel deletion'}
            disabled={deletionBusy} onPress={onCancelDeletion} />
        ) : (
          <SettingsRow icon="trash-outline" color={colors.error} label="Delete my account"
            hint="Opens the account deletion screen with a 14-day grace period" disabled={deletionBusy} onPress={onOpenDeleteAccount} />
        )}
      </StyleCGroup>
      <TextLink label="Sign out" underline={false} align="start" onPress={onSignOut} />
    </StyleCSection>
  );
}
