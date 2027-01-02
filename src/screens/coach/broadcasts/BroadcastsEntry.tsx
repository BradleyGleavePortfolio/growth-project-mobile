import React, { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { broadcastsAvailable } from '../../../api/broadcastsApi';
import HapticPressable from '../../../components/HapticPressable';
import { useRefetchOnReconnect } from '../../../hooks/useCoachCommunity';
import { openInboxScreen } from '../../../navigation/coachInbox';
import { colors, gold, layout, radius, spacing, typography } from '../../../theme/tokens';

/**
 * "Broadcasts" button in the coach Messages header and, while the Messages tab
 * opens Community (chatOpensSpaces), on the Clients tab. Shown only when the
 * backend answers GET /coach/broadcasts: hidden while FEATURE_COACH_BROADCASTS
 * is off (503 broadcasts.disabled), on a backend without the module (404), and
 * while the probe is loading or failed. A probe with no answer yet is asked again
 * when the phone is back online and on the client list's pull (`refreshing`): the
 * Clients tab mounts with the app, so one failed start-up read hid it for good.
 *
 * A soft gold pill (owner #ALM-E160), as high and as round as the Clients tab's Invite pill and with the same press.
 * `slim`, without the icon: on Client messages three such buttons share one line inside the page's margins (INBOX-LOOK).
 * Its words and icon are the ink token, not the theme's text colour, so they stay ink on the gold in every theme (9.09:1).
 */
export function BroadcastsEntry({ refreshing = false, slim = false }: { refreshing?: boolean; slim?: boolean }) {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { data, refetch } = useQuery({ queryKey: ['broadcasts', 'available'], queryFn: broadcastsAvailable, staleTime: 5 * 60_000 });
  const unanswered = data === undefined;
  useRefetchOnReconnect(refetch, unanswered);
  useEffect(() => {
    if (refreshing && unanswered) void refetch();
  }, [refreshing, unanswered, refetch]);
  if (data !== true) return null;
  return (
    <HapticPressable
      intent="light"
      // COACH-CHAT-BACK: over the page the button is on with the six tabs; off, in Clients over the client list (B-332-7).
      onPress={() => openInboxScreen(navigation, 'CoachBroadcasts')}
      accessibilityRole="button"
      accessibilityLabel="Open broadcasts"
      style={[styles.button, slim && styles.slim]}
      testID="messages-broadcasts-entry"
    >
      {slim ? null : <Ionicons name="megaphone-outline" size={16} color={colors.ink} />}
      <Text style={styles.words}>Broadcasts</Text>
    </HapticPressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radius.chip, paddingHorizontal: spacing.md, backgroundColor: gold[300] },
  slim: { paddingHorizontal: 10 },
  words: { ...typography.bodySmall, color: colors.ink },
});
