import React from 'react';
import type { AccountStatus } from '../../../services/api';
import { colors, semantic } from '../../../theme/tokens';
import { StyleCGroup, StyleCRow, StyleCSection } from '../../../ui/layout/StyleCYouPage';
import { SettingsRow } from './SettingsRow';

/** Privacy and data: trust, the data export and the three states of the account's deletion. Sign out stands alone at the foot of the page. */
export function DangerZone({
  accountStatus, accountStatusLoading, deletionBusy, permanentDate, onOpenTrustCenter, onOpenDataExport, onOpenDeleteAccount, onCancelDeletion,
}: {
  accountStatus: AccountStatus | null;
  accountStatusLoading: boolean;
  deletionBusy: boolean;
  permanentDate: string | null;
  onOpenTrustCenter: () => void;
  onOpenDataExport: () => void;
  onOpenDeleteAccount: () => void;
  onCancelDeletion: () => void;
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
    </StyleCSection>
  );
}
