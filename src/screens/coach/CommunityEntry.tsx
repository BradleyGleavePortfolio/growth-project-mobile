import React from 'react';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { featureFlags } from '../../config/featureFlags';
import { inboxPill } from './inboxPill';
import { colors } from '../../theme/tokens';
import { HapticService } from '../../ui/haptics/haptics.service';

/**
 * COACHTABS — "Community" button in the coach Messages header. With the six
 * tabs (featureFlags.coachTabsV2) Community is not a tab: while
 * featureFlags.coachCommunity is on it opens from here, and the bar keeps
 * Messages selected until the coach goes back. While chatOpensSpaces()
 * (coachInbox.ts) the Messages tab itself opens it too.
 */
export function CommunityEntry() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  if (!featureFlags.coachTabsV2 || !featureFlags.coachCommunity) return null;
  return (
    <Pressable
      onPress={() => {
        HapticService.softImpact();
        navigation.navigate('CommunityStack');
      }}
      accessibilityRole="button"
      accessibilityLabel="Community"
      style={inboxPill.button}
      testID="messages-community-entry"
    >
      <Ionicons name="people-circle-outline" size={16} color={colors.forest} />
      <Text style={inboxPill.words}>Community</Text>
    </Pressable>
  );
}
