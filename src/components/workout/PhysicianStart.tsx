/**
 * LAST-MENDS-1: what stands at every button that starts a workout while the client waits for the physician's OK (hooks/usePhysicianOk.ts).
 * One look on Home, on Train and on the page before a workout: the plan page's line over the button, the button in outline and
 * "I have the OK" under it. Nothing is locked. Until the health answers are known the button is in outline without the words.
 * FAST-OK (#CABO-E86): the Fasting page has the same line, and there the button waits too: no fast starts before the OK.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import type { PhysicianOk } from '../../hooks/usePhysicianOk';
import { REVEAL_COPY } from '../../lib/consultation/copy';
import { fillCopy } from '../../lib/consultation/engine';
import { useTheme } from '../../theme/ThemeProvider';
import { typography } from '../../theme/tokens';
import { TextLink } from '../../ui';

/** The plan page's own line, without its second sentence on the coach. */
export const PHYSICIAN_LINE = fillCopy(REVEAL_COPY.physicianStart, { coachless: true });
/** The finger's reach past "I have the OK": nothing on the upper side, where the button ends 3 pt above it. */
const REACH = { top: 0, bottom: 8, left: 8, right: 8 };

export function PhysicianStart({ physician, starts = true, dark = false, left = false, on, children }: {
  /** None: the page shows the line at another button. */
  physician?: PhysicianOk;
  /** The button starts a workout: not one under way. */
  starts?: boolean;
  /** On a page in the dark green. */
  dark?: boolean;
  /** In a card whose words begin at the left. */
  left?: boolean;
  /** The page, for the test ids. */
  on: string;
  /** The button; `quiet`: in outline. */
  children: (quiet: boolean) => React.ReactNode;
}): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const asked = starts ? physician : undefined;
  const waits = !!asked?.waits;
  return (
    <>
      {/* It grows as far as the words of the button under it, so that the button stays over the tab bar at the largest letters. */}
      {waits ? <Text testID={`${on}-physician-line`} maxFontSizeMultiplier={1.6} style={[styles.line, left && styles.left, { color: dark ? sc.textOnAccent : sc.textPrimary }]}>{PHYSICIAN_LINE}</Text> : null}
      {children(waits || (!!asked && !asked.known))}
      {waits ? (
        <TextLink label="I have the OK" tone={dark ? 'onForest' : 'accent'} labelStyle={[styles.ok, left && styles.left]} align={left ? 'start' : 'center'} onPress={asked!.haveIt} hitSlop={REACH} style={[styles.link, left && styles.edge]} testID={`${on}-physician-ok`} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  line: { ...typography.body, lineHeight: 24, textAlign: 'center', marginBottom: 14 },
  // 14 pt from the button to the words and what follows where it stands without them: the 44 pt the finger has reach past the words.
  link: { marginTop: 3, marginBottom: -11 },
  left: { textAlign: 'left' },
  edge: { paddingHorizontal: 0 },
  ok: { ...typography.bodyMd, lineHeight: 22, textAlign: 'center' },
});
