import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { coachPackagesApi, isLivePackage, isWelcomePackage, type CoachPackage } from '../../../api/packagesApi';
import { colors, typography } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { errorMessage } from '../../../types/common';

const WELCOME_COPY = {
  label: 'Give this to everyone who joins',
  line: 'A client who joins without paying starts with what is in it. People who pay get the package they buy.',
  replaces: (name: string) => `This replaces “${name}”.`,
};

/**
 * START-SELF: one free package a coach gives to everyone who joins. Only for a package the server would take (live and
 * free), and only when the server knows the choice: an older one sends no `welcome`, and the line stays away.
 */
export default function WelcomeLine({ pkg, onSaved }: { pkg: CoachPackage; onSaved: (welcome: boolean) => void }) {
  const sc = useTheme().semanticColors;
  const [asked, setAsked] = useState<boolean | null>(null);
  const [failed, setFailed] = useState('');
  const [other, setOther] = useState(''); // the one chosen now, which a yes here takes the place of
  const open = pkg.welcome !== undefined && pkg.priceCents === 0 && isLivePackage(pkg);
  const wanted = open && pkg.welcome === false;
  useEffect(() => {
    if (!wanted) return setOther('');
    let here = true;
    coachPackagesApi.list().then(
      ({ data }) => { if (here) setOther(data.find((p) => p.id !== pkg.id && isWelcomePackage(p))?.title ?? ''); },
      () => undefined, // not known just now: the line says what it always said
    );
    return () => { here = false; };
  }, [wanted, pkg.id]);
  if (!open) return null;
  const line = other ? `${WELCOME_COPY.line} ${WELCOME_COPY.replaces(other)}` : WELCOME_COPY.line;
  const on = asked ?? pkg.welcome;
  const busy = asked !== null;
  const turn = async (next: boolean) => {
    setAsked(next);
    setFailed('');
    try {
      onSaved((await coachPackagesApi.setWelcome(pkg.id, next)).data.welcome === true);
    } catch (err) {
      setFailed(errorMessage(err));
    } finally {
      setAsked(null);
    }
  };
  return (
    // The whole line is the target; the switch stays the one element a screen reader meets.
    <Pressable style={[s.row, { borderColor: sc.border }]} onPress={() => void turn(!on)} disabled={busy} accessible={false} testID="package-welcome">
      <View style={s.words}>
        <Text style={[s.label, { color: sc.textPrimary }]}>{WELCOME_COPY.label}</Text>
        <Text style={s.line}>{line}</Text>
        {failed ? <Text accessibilityRole="alert" style={[s.line, { color: colors.error }]}>{failed}</Text> : null}
      </View>
      <Switch
        value={on}
        onValueChange={(next) => void turn(next)}
        disabled={busy}
        trackColor={{ false: sc.border, true: sc.accent }}
        thumbColor={sc.textOnAccent}
        ios_backgroundColor={sc.border}
        accessibilityRole="switch"
        accessibilityLabel={WELCOME_COPY.label}
        accessibilityHint={line}
        accessibilityState={{ checked: on, disabled: busy }}
      />
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: {
    minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  words: { flex: 1, gap: 2 },
  label: typography.bodyMd,
  line: { ...typography.bodySmall, color: colors.graphite },
});
