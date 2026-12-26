import React from 'react';
import { StyleCGroup, StyleCRow, StyleCSection } from '../../../ui/layout/StyleCYouPage';

/**
 * Business: the business profile. Money opens from Payments only (C-332-12), and there is no Subscription row: coach
 * plans were removed (owner 10-06), so it would point every coach at a plan that does not exist (CF-COACH-BILLING-129).
 */
export function BillingSection({ onOpenTeamProfile }: { onOpenTeamProfile: () => void }) {
  return (
    <StyleCSection title="Business">
      <StyleCGroup>
        <StyleCRow icon="business-outline" label="Business profile" onPress={onOpenTeamProfile} />
      </StyleCGroup>
    </StyleCSection>
  );
}
