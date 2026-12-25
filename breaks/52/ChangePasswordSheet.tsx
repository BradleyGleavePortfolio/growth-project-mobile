/** COACH-SETTINGS-C-M: Change password, with the fields and the rules it had. Closing it clears both fields. */
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { StyleCInput } from '../../src/ui/layout/StyleCYouPage';
import { successTap } from '../../src/utils/haptics';
import { updateSupabasePassword } from '../../src/utils/supabaseAuth';
import { SettingsSheet } from '../../src/screens/coach/settings/SettingsSheet';

export function ChangePasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    onClose();
    setPassword('');
    setAgain('');
    setError('');
  };
  const update = async () => {
    setError('');
    if (password.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (password !== again && !again) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    const result = await updateSupabasePassword(password);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    successTap();
    close();
    Alert.alert('Password updated', 'Your password has been changed.');
  };

  return (
    <SettingsSheet visible={open} title="Change password" error={error} action="Update" spoken="Update password" busy={busy}
      onAction={() => void update()} onCancel={close}>
      <StyleCInput value={password} onChangeText={setPassword} placeholder="New password (min 8 chars)" secureTextEntry
        accessibilityLabel="New password" textContentType="newPassword" />
      <StyleCInput value={again} onChangeText={setAgain} placeholder="Confirm new password" secureTextEntry
        accessibilityLabel="Confirm new password" textContentType="newPassword" />
    </SettingsSheet>
  );
}
