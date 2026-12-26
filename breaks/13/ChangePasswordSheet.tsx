/**
 * COACH-SETTINGS-C-M: Change password, with the fields and the rules it had. Closing it clears both fields. It can be left
 * while Update waits (COACH-SETTINGS-2-M): what was not sent yet is not sent then, a refusal that comes later is not said,
 * a password that was changed is, also after the limit of the call.
 */
import React, { useRef, useState } from 'react';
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
  // Goes on each time the sheet is left.
  const turn = useRef(0);
  // The password that was sent and got no answer: "the same as your current one" then means that it was set.
  const unsure = useRef('');
  const typed = useRef('');
  typed.current = password;

  const close = () => {
    turn.current += 1;
    unsure.current = '';
    onClose();
    setBusy(false);
    setPassword('');
    setAgain('');
    setError('');
  };
  const changed = (leave: boolean) => {
    successTap();
    if (leave) close();
    Alert.alert('Password updated', 'Your password has been changed.');
  };
  const update = async () => {
    setError('');
    if (password.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (password !== again) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    const mine = turn.current;
    const result = await updateSupabasePassword(password, {
      left: () => turn.current !== mine,
      onLate: () => changed(typed.current === password),
    });
    const here = turn.current === mine;
    if (!result.ok && !(here && result.same && unsure.current === password)) {
      if (!here) return;
      setBusy(false);
      if (result.unsure) unsure.current = password;
      setError(result.message);
      return;
    }
    if (here) changed(here);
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
