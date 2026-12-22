/**
 * TutorialHomeSlot — the tutorial Home additions, all behind
 * featureFlags.clientTutorial:
 *   - after a skipped (paused) tour, one quiet line that resumes it
 *     (owner decision T-5: passive re-offer, never a re-triggered prompt);
 *   - the pinned MacroExplanationCard (C08);
 *   - a "Message your coach" row into the real coach thread (HomeStack
 *     `Messages`), which the tutorial spotlights for both messaging steps.
 * `part="reoffer"` is the re-offer line alone, for the rings Home's notice slot.
 * FR-880R4 (owner 10-23 "Dissapear"): the row shows only once the coaching chat is known open (useCoachChatClosed, as
 * Home's header); while it is closed the tour's coach-chat step leaves at once, as Later, so it never points at a row
 * that is not there or opens a closed chat.
 */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { radius, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { featureFlags } from '../../config/featureFlags';
import { dispatchTutorial, useTutorialStore } from '../../tutorial/tutorialStore';
import { TUTORIAL_STEPS } from '../../tutorial/tutorialSteps';
import { useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import MacroExplanationCard from './MacroExplanationCard';
import TutorialTarget from './TutorialTarget';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useNoticeSlot } from '../home/HomeNoticeSlot';
import { nameOrNull } from '../../utils/userName';

export default function TutorialHomeSlot({ part }: { part?: 'reoffer' }): React.ReactElement | null {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const status = useTutorialStore((s) => s.tutorial.status);
  const coachName = useTutorialStore((s) => nameOrNull(s.payload?.coach?.display_name)); // never an address (FIX-1092-1 b)
  const coachId = useCurrentUser()?.coach_id;
  const coachChat = useCoachChatClosed(coachId);
  const chatOpen = !!coachId && coachChat.known && !coachChat.closed;
  const needsChat = useTutorialStore((s) => s.tutorial.status === 'active' && !!TUTORIAL_STEPS[s.tutorial.stepIndex]?.needsOpenCoachChat);
  useEffect(() => {
    if (featureFlags.clientTutorial && needsChat && !!coachId && coachChat.closed) dispatchTutorial({ type: 'DEFER' });
  }, [needsChat, coachId, coachChat.closed]);
  const reoffer = useNoticeSlot('tourReoffer', featureFlags.clientTutorial && status === 'paused'); // one notice at a time on the rings Home
  if (!featureFlags.clientTutorial || (part === 'reoffer' && !reoffer)) return null;
  return (
    <View testID="tutorial-home-slot">
      {reoffer ? (
        <Pressable
          onPress={() => dispatchTutorial({ type: 'RESUME' })}
          accessibilityRole="button"
          accessibilityLabel="Pick up the quick tour"
          accessibilityHint="Resumes the tour where you left off. It is also in Settings, under Tutorial."
          testID="tutorial-reoffer"
          style={styles.reoffer}
        >
          <Text style={[styles.reofferText, { color: sc.textMuted }]}>
            Pick up the quick tour in Settings, under Tutorial.
          </Text>
        </Pressable>
      ) : null}
      {part === 'reoffer' ? null : <MacroExplanationCard />}
      {chatOpen && part !== 'reoffer' ? <TutorialTarget id="home-message-coach">
        <Pressable
          onPress={() => navigation.navigate('Messages')}
          accessibilityRole="button"
          accessibilityLabel={coachName ? `Message your coach, ${coachName}` : 'Message your coach'}
          testID="home-message-coach"
          style={[styles.row, { borderColor: sc.border }]}
        >
          <View style={[styles.mono, { borderColor: sc.border }]}>
            <Text style={[styles.monoText, { color: sc.textPrimary }]}>
              {(coachName ?? 'C').trim().charAt(0).toUpperCase()}
            </Text>
          </View>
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
  reoffer: { minHeight: 44, justifyContent: 'center', marginBottom: 16 },
  reofferText: { ...typography.bodySmall },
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
