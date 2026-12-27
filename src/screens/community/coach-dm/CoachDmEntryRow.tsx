/**
 * COACH-DM-M: the one Direct messages row on the coach's Community home of before the spaces (CoachCommunityHomeScreen,
 * drawn while communityHomeV2 and communitySpaceChat are both off; the spaces home keeps Direct messages behind the
 * community's name). A plain row: an icon and its name, no card, no count and no read (COACH-COMMUNITY-HOME-M, #ALM-E202).
 * Drawn only with featureFlags.communityDm, as the client's DMs are.
 */
import React from 'react';
import { useNavigation } from '@react-navigation/native';
import { CoachRow } from '../../../components/community/coach/CoachSpaceRow';
import { featureFlags } from '../../../config/featureFlags';
import type { CoachCommunityNav } from '../coachCommunityNavTypes';

export default function CoachDmEntry(): React.ReactElement | null {
  const navigation = useNavigation<CoachCommunityNav>();
  if (!featureFlags.communityDm) return null;
  return (
    <CoachRow icon="chat" name="Direct messages" wrap label="Direct messages" onPress={() => navigation.navigate('CoachCommunityDmList')} testID="coach-dm-entry" />
  );
}
