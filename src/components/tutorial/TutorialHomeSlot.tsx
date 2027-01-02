/**
 * TutorialHomeSlot — the tutorial Home additions, all behind
 * featureFlags.clientTutorial:
 *   - the pinned MacroExplanationCard (C08);
 *   - a "Message your coach" row into the real coach thread (HomeStack
 *     `Messages`), which the tutorial spotlights for both messaging steps.
 * A skipped tour is offered nowhere again (#203-E165, src/tour).
 * FR-880R4 (owner 10-23 "Dissapear"): the row shows only once the coaching chat is known open (useCoachChatClosed, as
 * Home's header); while it is closed the tour's coach-chat step leaves at once (useTourLeavesClosedChat).
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import MonogramBadge from '../community/coach/MonogramBadge';
import { radius, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { featureFlags } from '../../config/featureFlags';
import { useTutorialStore } from '../../tutorial/tutorialStore';
import { useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import MacroExplanationCard from './MacroExplanationCard';
import TutorialTarget from './TutorialTarget';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useTourLeavesClosedChat } from './useTourLeavesClosedChat';
import { nameOrNull } from '../../utils/userName';

export default function TutorialHomeSlot(): React.ReactElement | null {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const coachName = useTutorialStore((s) => nameOrNull(s.payload?.coach?.display_name)); // never an address (FIX-1092-1 b)
  const coachId = useCurrentUser()?.coach_id;
  const coachChat = useCoachChatClosed(coachId);
  const chatOpen = !!coachId && coachChat.known && !coachChat.closed;
  useTourLeavesClosedChat(!!coachId && coachChat.closed);
  if (!featureFlags.clientTutorial) return null;
  return (
    <View testID="tutorial-home-slot">
      <MacroExplanationCard />
      {chatOpen ? <TutorialTarget id="home-message-coach">
        <Pressable
          onPress={() => navigation.navigate('Messages')}
          accessibilityRole="button"
          accessibilityLabel={coachName ? `Message your coach, ${coachName}` : 'Message your coach'}
          testID="home-message-coach"
          style={[styles.row, { borderColor: sc.border }]}
        >
          <MonogramBadge personId={coachId} name={coachName ?? ''} tile={[styles.mono, { borderColor: sc.border }]}>
            <View style={[styles.mono, { borderColor: sc.border }]}>
              <Text style={[styles.monoText, { color: sc.textPrimary }]}>
                {(coachName ?? 'C').trim().charAt(0).toUpperCase()}
              </Text>
            </View>
          </MonogramBadge>
          <View style={styles.grow}>
            <Text style={[styles.rowTitle, { color: sc.textPrimary }]}>Message your coach</Text>
            {coachName ? (
              <Text style={[styles.rowSub, { color: sc.textMuted }]}>{coachName}</Text>
            ) : null}
          </View>
          <Ionicons name="chevron-forward" size={18} color={sc.textMuted} />
        </Pressable>
      </TutorialTarget> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 0.5,
    borderBottomWidth: 0.5,
    paddingVertical: 12,
    marginBottom: 32,
  },
  mono: {
    width: 40,
    height: 40,
    borderRadius: radius.chip,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  monoText: { ...typography.bodyMd },
  grow: { flex: 1 },
  rowTitle: { ...typography.bodyMd },
  rowSub: { ...typography.bodySmall },
});
