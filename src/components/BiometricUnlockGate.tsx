/**
 * Wraps the app shell so a biometric prompt blocks rendering until the user
 * has authenticated (when they've opted in). When opt-in is off, this is a
 * pass-through and renders children immediately on first paint.
 *
 * The gate intentionally does NOT call the auth APIs — it only enforces a
 * local biometric check on top of the existing JWT session. Tokens stay in
 * SecureStore (Keychain/Keystore); the gate just prevents shoulder-surfers
 * from opening the app on an unlocked phone.
 *
 * START-HANG-134 (B36): while the gate checks, only the plain splash
 * background shows (no "Locked", no spinner). "Locked" appears only for a
 * person who turned biometric unlock on and whose unlock did not succeed:
 * the calm forest page of the app's edges (ForestEdgePage, EDGES-C-M), which
 * stays while the check they asked for runs.
 */
import React, { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '../theme/tokens';
import { EdgeSeal, ForestEdgePage } from './ForestEdgePage';
import { useBiometricGate } from '../hooks/useBiometricGate';

interface Props {
  children: React.ReactNode;
}

export default function BiometricUnlockGate({ children }: Props) {
  const { status, retry } = useBiometricGate();
  const shown = useRef(false); // the last answer was Locked
  if (status !== 'checking') shown.current = status === 'locked';

  if (status === 'unlocked') {
    return <>{children}</>;
  }

  if (status === 'checking' && !shown.current) {
    return <View testID="biometric-gate-checking" style={styles.container} />;
  }

  return (
    <ForestEdgePage
      mark={<EdgeSeal icon="lock-closed-outline" />}
      title="Locked"
      body="Use Face ID, Touch ID, or your passcode to continue."
      action={{ label: 'Unlock', onPress: retry, accessibilityLabel: 'Try unlocking again', testID: 'biometric-gate-unlock', busy: status === 'checking' }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bone },
});
