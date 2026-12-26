import React from 'react';
import { StyleCGroup, StyleCRow, StyleCSection, StyleCSwitchRow } from '../../../ui/layout/StyleCYouPage';
import type { CoachSettings } from './types';

export function SettingsToggles({ settings, onUpdateSetting, onOpenNotificationPreferences }: {
  settings: CoachSettings;
  onUpdateSetting: <K extends keyof CoachSettings>(key: K, value: CoachSettings[K]) => void;
  onOpenNotificationPreferences: () => void;
}) {
  return (
    <>
      <StyleCSection title="Notifications">
        <StyleCGroup>
          {/* HUNT-05-124 B-H05-1: the Daily Check-in, New Client Alerts and Weekly
              Summary switches were removed. The server stored them but sends no
              alert for any of them, so a coach left them on and waited for alerts
              that never came. Real channels live in Notification preferences. */}
          <StyleCRow icon="notifications-outline" label="Notification preferences" accessibilityHint="Channel and quiet-hour controls"
            onPress={onOpenNotificationPreferences} />
        </StyleCGroup>
      </StyleCSection>
      <StyleCSection title="App preferences">
        <StyleCGroup>
          <StyleCSwitchRow icon="phone-portrait-outline" label="Haptics" on={settings.hapticsEnabled} onChange={(v) => onUpdateSetting('hapticsEnabled', v)} />
        </StyleCGroup>
      </StyleCSection>
    </>
  );
}
