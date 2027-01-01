import React from 'react';
import { StyleCGroup, StyleCRow, StyleCSection } from '../../../ui/layout/StyleCYouPage';
import { SettingsRow } from './SettingsRow';

/** Account: what is saved about the coach, the bio their clients read, and the password. */
export function ProfileSection({ name, email, bio, onOpenBio, onOpenPassword, children }: {
  /** The coach's saved name (utils/userName fullNameFor): null when none, never an address. */
  name: string | null;
  email?: string;
  /** The saved words; null: not loaded; undefined: no row (a sub-coach has no bio). */
  bio?: string | null;
  onOpenBio: () => void;
  onOpenPassword: () => void;
  /** The rows after these (TwoStepRow). */
  children?: React.ReactNode;
}) {
  return (
    <StyleCSection title="Account">
      <StyleCGroup>
        <StyleCRow icon="person-outline" label="Name" value={name || 'Not added yet'} />
        <StyleCRow icon="mail-outline" label="Email" detail={email} />
        {bio === undefined ? null : (
          <SettingsRow icon="create-outline" label="Bio" detail={bio === null ? '—' : bio || 'Add a bio'} oneLine
            spoken={bio === null ? 'Bio, not loaded' : undefined} onPress={onOpenBio} />
        )}
        <StyleCRow icon="lock-closed-outline" label="Change password" onPress={onOpenPassword} />
        {children}
      </StyleCGroup>
    </StyleCSection>
  );
}
