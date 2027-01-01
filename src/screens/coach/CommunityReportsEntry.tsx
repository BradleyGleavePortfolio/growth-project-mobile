import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useCoachFlagged } from '../../hooks/useCoachCommunity';
import { openInboxScreen } from '../../navigation/coachInbox';
import { inboxPill } from './inboxPill';
import { colors, coachInboxB, typography } from '../../theme/tokens';

/**
 * "Reports" button in the coach Messages header (AUDIT-10-125 B-1, Apple 1.2).
 *
 * Members report posts, comments and wins from every community surface, and
 * Community safety promises a review within 24 hours. The coach Community tab
 * is off in the store build, so without this entry no coach screen opened the
 * report queue. It opens the existing moderation queue (Hide / Warn / Ban /
 * Dismiss) in the Messages stack (six tabs) or the Clients stack, and shows the open count.
 *
 * Shown only when GET /community/moderation/flagged answers: hidden while the
 * community API is off (503), on a backend without the route (404), and while
 * the probe is loading or failed, the same pattern as BroadcastsEntry.
 */
export function CommunityReportsEntry() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const flagged = useCoachFlagged();
  if (!Array.isArray(flagged.data)) return null;
  const open = flagged.data.length;
  const label =
    open === 0
      ? 'Open community reports, none waiting'
      : `Open community reports, ${open} waiting for review`;
  return (
    <Pressable
      // COACH-CHAT-BACK: in the Messages stack with the six tabs; off, in Clients over the client list.
      onPress={() => openInboxScreen(navigation, 'CoachCommunityModeration')}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={inboxPill.button}
      testID="messages-community-reports-entry"
    >
      <Ionicons name="flag-outline" size={16} color={colors.forest} />
      <Text style={inboxPill.words}>Reports</Text>
      {open > 0 ? (
        <View style={styles.count}>
          <Text
            style={[typography.bodySmall, styles.countText]}
            maxFontSizeMultiplier={1.1}
            testID="messages-community-reports-count"
          >
            {open > 99 ? '99+' : String(open)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  count: {
    minWidth: 20,
    height: 20,
    backgroundColor: coachInboxB.deep, // as the number in the bar
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  countText: { fontWeight: '600', lineHeight: 18, color: coachInboxB.onDeep },
});
