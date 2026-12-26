/**
 * COACH-AI-CONSENT (owner op 2 item 4): Settings > Privacy, the coach's own Roman switch (CAC-4). On opens
 * CoachAiConsentSheet; off withdraws at once. Re-read on focus; an unsaved withdrawal goes back on and says so.
 */
import React, { useContext, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import CoachAiConsentSheet from '../../../components/ai/CoachAiConsentSheet';
import { AI_CONSENT_SHEET_COPY } from '../../../components/ai/AiConsentSheet';
import { coachAiConsentApi, type CoachAiConsentApi } from '../../../api/coachAiConsentApi';
import { COACH_AI_CONSENT_COPY as COPY } from '../../../lib/ai/coachAiConsentCopy';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, typography } from '../../../theme/tokens';
import { StyleCProblem, StyleCRowIcon, styleCRow } from '../../../ui/layout/StyleCYouPage';

export function CoachRomanSwitch({ api = coachAiConsentApi }: { api?: CoachAiConsentApi }) {
  const sc = useTheme().semanticColors;
  const navigation = useContext(NavigationContext);
  const [on, setOn] = useState<boolean | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    const read = () => {
      void api.getStatus().then((out) => live && out.kind === 'ok' && setOn(out.status.granted));
    };
    read();
    const stop = typeof navigation?.addListener === 'function' ? navigation.addListener('focus', read) : undefined;
    return () => {
      live = false;
      stop?.();
    };
  }, [api, navigation]);

  if (on === null) return null;
  const turnOff = async () => {
    setBusy(true);
    setOn(false);
    const out = await api.withdraw();
    const saved = out.kind === 'ok' && !out.status.granted;
    setBusy(false);
    setOn(!saved);
    setFailed(!saved);
  };
  const toggle = (next: boolean) => {
    setFailed(false);
    if (next) setAsking(true);
    else void turnOff();
  };

  return (
    <>
      {/* The whole row toggles (88 pt target); the Switch stays the one accessible element. */}
      <Pressable style={styleCRow.row} onPress={() => toggle(!on)} disabled={busy} accessible={false} testID="coach-settings-roman-ai">
        <StyleCRowIcon name="shield-checkmark-outline" testID="coach-settings-roman-ai-icon" />
        <View style={s.words}>
          <Text maxFontSizeMultiplier={2} style={[styleCRow.label, { color: sc.textPrimary }]}>{COPY.switchLabel}</Text>
          <Text maxFontSizeMultiplier={2} style={s.hint}>{COPY.switchHint}</Text>
        </View>
        <Switch
          value={on}
          onValueChange={toggle}
          disabled={busy}
          trackColor={{ false: sc.border, true: sc.accent }}
          thumbColor={sc.textOnAccent}
          ios_backgroundColor={sc.border}
          accessibilityRole="switch"
          accessibilityLabel={COPY.switchLabel}
          accessibilityHint={COPY.switchHint}
          accessibilityState={{ checked: on, disabled: busy }}
          testID="coach-settings-roman-ai-switch"
        />
      </Pressable>
      {failed ? (
        <View style={s.failed}>
          <StyleCProblem role="alert" testID="coach-settings-roman-ai-failed">{AI_CONSENT_SHEET_COPY.unavailable}</StyleCProblem>
        </View>
      ) : null}
      <CoachAiConsentSheet
        visible={asking}
        api={api}
        onGranted={() => {
          setAsking(false);
          setOn(true);
        }}
        onClose={() => setAsking(false)}
        testID="coach-settings-roman-ai-sheet"
      />
    </>
  );
}

const s = StyleSheet.create({
  words: { flex: 1, minWidth: 0 },
  hint: { ...typography.bodySmall, lineHeight: 20, marginTop: 2, color: colors.graphite },
  failed: { paddingHorizontal: 16, paddingBottom: 14 },
});
