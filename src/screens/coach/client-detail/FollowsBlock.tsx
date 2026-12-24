/**
 * CLIENT-FOLLOWS-C-M (K1 Style C, C_follows; #HIST-4b option 1): "What {first} follows", first on the Summary tab of the
 * Style C file: the programs and the meals of today, the last and the next session. A card has a chevron only where a page
 * of the coach's opens; a program is never the coach's master, which is not what the client follows.
 */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { FileCard } from './StyleCFile';
import { lastLine, mealsLine, nextLine, NO_SESSIONS, programLine, weekFits, type FollowsRead } from './follows';

const CAP = 1.3;

/** A white card that says what did not load, read as an alert, and Try again under the words; one error haptic (as FileNotice). */
export function LoadCard({ text, onRetry, testID }: { text: string; onRetry: () => void; testID: string }) {
  const sc = useTheme().semanticColors;
  useEffect(() => { void HapticService.error(); }, []);
  return (
    <View style={[s.card, { backgroundColor: sc.bgSurface }]} testID={testID}>
      <View accessibilityRole="alert" style={s.notice}>
        <Ionicons name="alert-circle-outline" size={22} color={sc.textPrimary} />
        <Text maxFontSizeMultiplier={CAP} style={[typography.body, s.flex, { color: sc.textPrimary }]}>{text}</Text>
      </View>
      <Pressable onPress={onRetry} accessibilityRole="button" style={({ pressed }) => [s.retry, { borderColor: sc.accentText }, pressed && s.pressed]} testID={`${testID}-retry`}>
        <Text maxFontSizeMultiplier={CAP} style={[typography.bodyMd, { color: sc.accentText }]}>Try again</Text>
      </Pressable>
    </View>
  );
}

export function FollowsBlock({ first, read, onRetry, onMealPlan, onPastSessions }: {
  /** The client's first name; "this client" stands for an empty one. */
  first: string; read: FollowsRead; onRetry: () => void; onPastSessions: () => void;
  /** Opens the coach's own day plan; left out while the day plan's page is not in the app. */
  onMealPlan?: (planId: string) => void;
}) {
  const sc = useTheme().semanticColors;
  const who = first || 'this client';
  if (read.kind === 'gone') return null;
  return (
    <View ph-no-capture style={s.block} testID="follows">
      <Text accessibilityRole="header" accessibilityLabel={`What ${who} follows`} maxFontSizeMultiplier={CAP} style={[typography.eyebrow, { color: sc.data.moss }]}>
        {`What ${who} follows`}
      </Text>
      {read.kind === 'loading' ? (
        <View accessible accessibilityLabel={`Loading what ${who} follows`}>
          {[0, 1, 2].map((i) => <View key={i} style={[s.card, s.still, { backgroundColor: sc.bgSurface }]} />)}
        </View>
      ) : null}
      {read.kind === 'error' ? <LoadCard text={`What ${who} follows did not load. Check the connection and try again.`} onRetry={onRetry} testID="follows-failed" /> : null}
      {read.kind === 'ok' ? <Cards read={read} onMealPlan={onMealPlan} onPastSessions={onPastSessions} /> : null}
    </View>
  );
}

function Cards({ read, onMealPlan, onPastSessions }: {
  read: Extract<FollowsRead, { kind: 'ok' }>; onMealPlan?: (planId: string) => void; onPastSessions: () => void;
}) {
  const sc = useTheme().semanticColors;
  const { programs, meal_plans: meals, last_session: last, next_session: next } = read.follows;
  // The file stays mounted, so "none yet" is said of this moment only: while it reads again the line waits, and when that
  // did not work the page is there, which reads for itself.
  const past = last ? { line: lastLine(last), onPress: onPastSessions }
    : read.again === 'failed' ? { line: null, onPress: onPastSessions }
    : { line: read.again ? '\u00A0' : NO_SESSIONS };
  return (
    <>
      {programs.map((p) => (
        <FileCard key={p.id} card={{ key: `program-${p.id}`, title: p.name, line: programLine(p) }}>
          {weekFits(p) ? (
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={[s.track, { backgroundColor: sc.border }]} testID="follows-bar">
              <View style={[s.weeks, { width: `${(p.week / p.weeks) * 100}%`, backgroundColor: sc.accent }]} />
            </View>
          ) : null}
        </FileCard>
      ))}
      {meals.map((m) => (
        <FileCard key={m.id} card={{ key: `meals-${m.id}`, title: m.name, line: mealsLine(m), onPress: m.mine && onMealPlan ? () => onMealPlan(m.id) : undefined }} />
      ))}
      <FileCard card={{ key: 'past', title: 'Past sessions', ...past }} />
      {next ? <FileCard card={{ key: 'next', title: 'Next session', line: nextLine(next) }} /> : null}
    </>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  block: { marginTop: layout.gutter, marginBottom: layout.gutter },
  track: { height: 4, borderRadius: radius.chip, marginTop: 14, overflow: 'hidden' },
  weeks: { height: 4, borderRadius: radius.chip },
  card: { borderRadius: radius.card, padding: 20, marginTop: 12 },
  still: { height: 88 }, // as FilePlaceholders
  notice: { flexDirection: 'row', gap: 12 },
  retry: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', paddingHorizontal: 20, borderRadius: radius.button, borderWidth: 1.5, marginTop: 12 },
  pressed: { opacity: 0.6 },
});
