/**
 * PUBLIC-SPACE-JOIN-M: Community for a client with no coach who joined a public space or opened one's link
 * (CommunityTabRoot picks it). She reads only the public spaces she joined (b#1271, CONTRACT 7359887564: the Hall and
 * direct messages need a space that is not public), so her stack holds only what those reach: her spaces at its root
 * (CommunityTab, which the space chat returns to when she leaves one), a link's preview, a space's chat and the safety
 * page it links to. The whole stack sits behind the community terms, as CommunityNavigator's does.
 */
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import CommunityTermsGate from '../CommunityTermsGate';
import { colors } from '../../../theme/tokens';
import { featureFlags } from '../../../config/featureFlags';
import type { CommunityStackParamList } from '../../../screens/community/communityNavTypes';
import PublicSpacePreviewScreen from '../../../screens/community/PublicSpacePreviewScreen';
import CommunitySpaceChatScreen from '../../../screens/community/CommunitySpaceChatScreen';
import CommunitySafetyScreen from '../../../screens/community/CommunitySafetyScreen';
import { CoachlessSpacesScreen } from './CoachlessPublicSpaces';

const CoachlessStack = createNativeStackNavigator<CommunityStackParamList>();

export default function CoachlessCommunityNavigator(): React.ReactElement {
  return (
    <CommunityTermsGate>
      <CoachlessStack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bone } }}>
        <CoachlessStack.Screen name="CommunityTab" component={CoachlessSpacesScreen} />
        <CoachlessStack.Screen name="PublicSpacePreview" component={PublicSpacePreviewScreen} getId={({ params }) => params?.token} />
        {featureFlags.communitySpaceChat ? <CoachlessStack.Screen name="CommunitySpaceChat" component={CommunitySpaceChatScreen} /> : null}
        <CoachlessStack.Screen name="CommunitySafety" component={CommunitySafetyScreen} />
      </CoachlessStack.Navigator>
    </CommunityTermsGate>
  );
}
