/**
 * WATCH-GUIDE-M (the one page of the drawing's way TWO, #CABO-E86): two nights or more are missing. Home's Sleep tile opens
 * it for a client the guide has connected. It names the place to look first, and turns into the numbers once last night is in.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, gold, lightTokens, radius, spacing, typography } from '../../../../theme/tokens';
import { Headline, PrimaryButton, Screen } from '../../../../ui';
import { HealthBar, healthContent, HealthMasthead } from '../healthStyleC';
import { LinkWords, useLowPhone, Words } from './guideParts';
import { openMakerApp } from './openMaker';
import { useGuide, useGuideNumbers, useLookAgain } from './useGuide';
import { appName, watchOf, type Watch } from './watches';

const HOUR = 3_600_000;
const weekday = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
const count = (n: number, of: string): string => `${n} ${of}${n === 1 ? '' : 's'} ago`;

/** When this app last brought something in: "it works" is said only of the last day. */
export function lastRead(at: string | null | undefined, now: number): string | null {
  const ms = now - Date.parse(at ?? '');
  if (!Number.isFinite(ms)) return null;
  if (ms >= 24 * HOUR) return `The last numbers came ${count(Math.floor(ms / (24 * HOUR)), 'day')}.`;
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const when = minutes < 1 ? 'just now' : minutes < 60 ? count(minutes, 'minute') : count(Math.floor(minutes / 60), 'hour');
  return `Last read ${when}. It works, but no new night was there.`;
}

export default function WatchQuietScreen() {
  const g = useGuide();
  const n = useGuideNumbers();
  const watch = watchOf(g.guide?.watch) ?? (watchOf('other') as Watch);
  const app = appName(watch);
  const { look, looking, said } = useLookAgain(n.readNights, n.today, { found: () => g.result(watch.id), notConnected: () => g.push({ page: 'steps', watch: watch.id }) });
  const [failed, setFailed] = useState(false);
  const low = useLowPhone();
  const here = n.nights[0] === n.today;
  const { result } = g;
  useEffect(() => {
    if (here) result(watch.id);
  // Once, when last night is in.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here]);
  const note = failed ? `${app} did not open from here. Open it yourself, then come back.` : said;
  const read = lastRead(g.connection?.last_synced_at, Date.now());
  const again = 'I checked. Look again';
  return (
    <Screen
      edges={['top']}
      testID="watch-quiet"
      keyboardAware={false}
      header={<HealthBar onBack={g.back} title={low ? 'Connected devices' : undefined} testID="watch-quiet-back" />}
      contentStyle={healthContent}
      footer={<>
        {note ? <Words>{note}</Words> : null}
        {watch.app ? <PrimaryButton wrap label={`Open ${app}`} onPress={() => { void openMakerApp(watch).then((opened) => setFailed(!opened)); }} /> : null}
        {watch.app ? <LinkWords label={again} onPress={() => { setFailed(false); void look(); }} /> : <PrimaryButton label={again} loading={looking} onPress={() => void look()} />}
      </>}
    >
      {low ? null : <HealthMasthead eyebrow="Health data" title="Connected devices" testID="watch-quiet-masthead" />}
      <View style={[styles.body, low && styles.bodyLow]}>
        <Headline level={low ? 'h3' : 'h2'}>{n.nights[0] ? `No sleep since ${weekday(n.nights[0])}` : 'No sleep for a week'}</Headline>
        <Words>{watch[g.phone]?.whenOpened ? `Open ${app} once. Your ${watch.wears} passes its nights on when that app is open.` : `Open ${app} once and look if your nights are there.`}</Words>
        <View>
          <Stop mark="done" name={watch.id === 'other' ? 'Your watch' : watch.name} button={{ label: 'Change', onPress: () => g.push({ page: 'question' }) }} />
          <Stop mark="look" name={watch.app ? app : 'Its own app'} words="Your nights may be waiting here" />
          <Stop mark="done" last name={`This app reads ${g.store}`} words={read ?? undefined} />
        </View>
      </View>
    </Screen>
  );
}

function Stop({ mark, name, words, button, last = false }: { mark: 'done' | 'look'; name: string; words?: string; button?: { label: string; onPress: () => void }; last?: boolean }) {
  return (
    <View style={styles.stop}>
      <View style={styles.rail} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.dot, mark === 'look' && styles.dotLook]}>
          {mark === 'done' ? <Ionicons name="checkmark" size={14} color={lightTokens.textOnAccent} /> : <View style={styles.hole} />}
        </View>
        {last ? null : <View style={styles.line} />}
      </View>
      <View style={styles.stopWords} accessible={!button} accessibilityLabel={button ? undefined : [name, words].filter(Boolean).join('. ')}>
        <View style={styles.nameRow}>
          <Text style={styles.name}>{name}</Text>
          {button ? <View style={styles.change}><LinkWords {...button} start /></View> : null}
        </View>
        {words ? <Words>{words}</Words> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.xl, gap: spacing.md },
  bodyLow: { paddingTop: spacing.md, gap: spacing.sm },
  stop: { flexDirection: 'row', gap: spacing.md },
  rail: { alignItems: 'center', width: 24 },
  dot: { width: 24, height: 24, borderRadius: radius.pill, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' },
  dotLook: { backgroundColor: gold[500] },
  hole: { width: 8, height: 8, borderRadius: radius.pill, backgroundColor: lightTokens.bgPrimary },
  line: { flex: 1, width: 2, backgroundColor: colors.forest },
  stopWords: { flex: 1, paddingBottom: spacing.lg },
  nameRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md },
  name: { ...typography.bodyMd, lineHeight: 24, color: colors.ink, flex: 1 },
  // 44 points to touch, and its words on the line of the name
  change: { marginTop: -10, marginBottom: -10 },
});
