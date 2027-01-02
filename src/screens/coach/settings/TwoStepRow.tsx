/**
 * TWO-STEP-M: the last row of Account in coach Settings, and the sheet that turns two-step sign-in off. Settings
 * draws it only when the server says that it is there (useTwoStep).
 */
import React, { useState } from 'react';
import { Text } from 'react-native';
import type { SecondStepState } from '../../../services/api';
import { SecondStepError } from '../../../services/secondStep/provider';
import { turnOffTwoStep } from '../../../services/secondStep/useTwoStep';
import { StyleCRow } from '../../../ui/layout/StyleCYouPage';
import { styleCWords } from '../../../ui/layout/StyleCYouParts';
import { successTap } from '../../../utils/haptics';
import { SettingsSheet } from './SettingsSheet';

/** Breaks between its two words and never inside one. */
const LABEL = 'Two\u2011step sign\u2011in';
const NO_ANSWER = 'No answer yet. Check your connection, then tap again.';
const STAYS_ON = 'Two-step sign-in is still on. Sign out, sign in again, then turn it off.';

export function TwoStepRow({ state, onTurnOn }: { state: SecondStepState; onTurnOn: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const off = async () => {
    setBusy(true);
    setError('');
    try {
      await turnOffTwoStep();
      successTap();
      setOpen(false);
    } catch (err) {
      const reason = err instanceof SecondStepError ? err.reason : 'no_answer';
      setError(reason === 'no_answer' || reason === 'too_many' ? NO_ANSWER : STAYS_ON);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <StyleCRow icon="keypad-outline" label={LABEL} value={state.on ? 'On' : 'Off'} testID="settings-two-step"
        onPress={() => { if (!state.on) onTurnOn(); else { setError(''); setOpen(true); } }} />
      <SettingsSheet visible={open} title="Two-step sign-in is on" error={error} action="Turn off" spoken="Turn off two-step sign-in"
        busy={busy} held={busy} onAction={() => void off()} onCancel={() => setOpen(false)}>
        <Text style={styleCWords.body}>A sign-in on a new phone asks for your six digits.</Text>
        <Text style={styleCWords.body}>Moving your codes to a new phone? Turn it off, then on again.</Text>
      </SettingsSheet>
    </>
  );
}
