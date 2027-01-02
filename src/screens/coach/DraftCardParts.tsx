/**
 * REFINE-3-2: the one card of Roman's drafts, as on Before the call: white, a hairline edge, the kind in small capitals over
 * the client's name. Every kind of draft (PendingAiDraftsScreen, CheckInDraftCard, copilot/PathChangeDraftCard) is drawn in it.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing, typography, voiceFaces } from '../../theme/tokens';
import { COPILOT_COPY } from '../client/copilot/pathChangeWords';
import { WhiteCard, cardStyles } from './calendar/RequestCard';
import { RomanMark } from './home-v11/RomanMark';

/** `spoken`: the head is one spoken element with these words. */
export function DraftShell({ kind, name, spoken, testID, children }: { kind: string; name: string; spoken?: string; testID: string; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  return (
    <WhiteCard style={s.card} testID={testID}>
      <View style={s.head} accessible={!!spoken} accessibilityLabel={spoken}>
        <Text style={[s.kind, cardStyles.grey]}>{kind}</Text>
        <Text style={[s.name, { color: sc.textPrimary }]} accessibilityRole="header">{name}</Text>
      </View>
      {children}
    </WhiteCard>
  );
}

/** Who wrote it, under the draft; `beside` at the right: "Not sent", "AI draft". */
export function DraftedByRoman({ beside }: { beside?: string }) {
  return (
    <View style={s.by}>
      <RomanMark size={20} />
      <Text style={[typography.bodySmall, s.byWord, cardStyles.grey]}>{COPILOT_COPY.drafted}</Text>
      {beside ? <Text style={[typography.bodySmall, cardStyles.grey]}>{beside}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: spacing.md },
  head: { gap: 4 },
  kind: { ...typography.eyebrow, letterSpacing: 1, lineHeight: 16, fontFamily: voiceFaces.semibold, fontWeight: '600' }, // Before the call's
  name: { fontFamily: 'CormorantGaramond_500Medium', fontSize: 26, lineHeight: 32 },
  by: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  byWord: { flexGrow: 1 },
});
