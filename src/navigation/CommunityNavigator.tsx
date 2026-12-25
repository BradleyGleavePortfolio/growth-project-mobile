/**
 * CommunityNavigator — the Community sub-stack (v1-5 client surface). Registers
 * the seven Community screens against the typed CommunityStackParamList.
 *
 * IMPORTANT (flag posture): this navigator is only ever MOUNTED by
 * ClientNavigator when `featureFlags.communityTab` is true. When the flag is
 * OFF the Community tab is not rendered and this stack never enters the tree,
 * so none of these routes are reachable. See ClientNavigator.tsx.
 *
 * v2-3 EVENTS containment: the CommunityEventDetail route is registered ONLY
 * when `featureFlags.communityEvents` is true. With that flag OFF the route
 * never registers, so there is zero event UI, no event navigator target, and
 * no reachable event surface — even though the Community tab itself may be on.
 *
 * v3-2 CLASSROOM containment: the CommunityClassroom (feed) and
 * CommunityLessonDetail routes are registered ONLY when
 * `featureFlags.communityClassroom` is true. With that flag OFF (the default)
 * neither route registers, so the read-only student classroom surface is dead
 * code at build time and unreachable.
 *
 * v3-3 VOICE NOTES containment: the CommunityVoiceComposer route is registered
 * ONLY when `featureFlags.communityVoiceNotes` is true. With that flag OFF (the
 * default) the route never registers, so the record/send voice surface is dead
 * code at build time and unreachable.
 */
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import CommunityTermsGate from '../components/community/CommunityTermsGate';
import { colors } from '../theme/tokens';
import { featureFlags } from '../config/featureFlags';
import CommunityTabScreen from '../screens/community/CommunityTabScreen';
import CommunityHomeScreen from '../screens/community/CommunityHomeScreen';
import CommunityTodayScreen from '../screens/community/CommunityTodayScreen';
import CommunitySpaceScreen from '../screens/community/CommunitySpaceScreen';
import CommunitySpaceChatScreen from '../screens/community/CommunitySpaceChatScreen';
import CommunityThreadScreen from '../screens/community/CommunityThreadScreen';
import CommunityEventDetailScreen from '../screens/community/CommunityEventDetailScreen';
import CommunityDmListScreen from '../screens/community/CommunityDmListScreen';
import CommunityDmThreadScreen from '../screens/community/CommunityDmThreadScreen';
import CommunityComposerScreen from '../screens/community/CommunityComposerScreen';
import CommunityChallengeDetailScreen from '../screens/community/CommunityChallengeDetailScreen';
import CommunityChallengesScreen from '../screens/community/CommunityChallengesScreen';
import CommunityClassroomScreen from '../screens/community/CommunityClassroomScreen';
import CommunityLessonDetailScreen from '../screens/community/CommunityLessonDetailScreen';
import CommunityVoiceComposerScreen from '../screens/community/CommunityVoiceComposerScreen';
import CommunityFindScreen from '../screens/community/MemberCommunitySearchScreen';
import CommunityVoiceNoteDetail from '../screens/community/CommunityVoiceNoteDetail';
import CommunitySafetyScreen from '../screens/community/CommunitySafetyScreen';
import HabitsScreen from '../screens/client/HabitsScreen';
import LeaderboardScreen from '../screens/client/LeaderboardScreen';
import LeaderboardSettingsScreen from '../screens/client/LeaderboardSettingsScreen';
import MessagesScreen from '../screens/client/MessagesScreen';
import ContactView from '../screens/messaging/ContactView';
import type { CommunityStackParamList } from '../screens/community/communityNavTypes';
import { withProtectedScreen } from '../entitlements/withProtectedScreen';
import { CoachOnlyGate, COMMUNITY_LOCK_BODY, COMMUNITY_LOCK_TITLE } from '../components/coachless/JoinCoachState';
import PublicSpacePreviewScreen from '../screens/community/PublicSpacePreviewScreen';

const CommunityStack = createNativeStackNavigator<CommunityStackParamList>();

/** CHECKIN-BUTTON-M: the check-in a message of the coach opens, with the lock and the bar it has in the other tabs (ClientNavigator). */
const ProtectedHabitsScreen = withProtectedScreen(HabitsScreen, { openToCoachless: true });
const HABITS_BAR = { headerShown: true, headerBackTitle: 'Back', headerShadowVisible: false, headerStyle: { backgroundColor: colors.bone }, headerTintColor: colors.ink } as const;

/**
 * Apple 1.2 (B-IOSREV-2): the whole stack sits behind the one-time community
 * terms agreement, so a deep link or push into any Community route asks first.
 * Owner 2026-10-09 00:0x: a client with no coach sees "Join a coach" here
 * instead (a community belongs to a coach), before any terms or feed.
 */
export default function CommunityNavigator(): React.ReactElement {
  return (
    <CoachOnlyGate title={COMMUNITY_LOCK_TITLE} body={COMMUNITY_LOCK_BODY} testID="community-coach-lock">
      <CommunityTermsGate>
        <CommunityNavigatorStack />
      </CommunityTermsGate>
    </CoachOnlyGate>
  );
}

function CommunityNavigatorStack(): React.ReactElement {
  return (
    <CommunityStack.Navigator
      screenOptions={{
        headerShown: false,
        title: '', // never a route's own name beside an iPhone's Back arrow (ClientNavigator)
        contentStyle: { backgroundColor: colors.bone },
      }}
    >
      {/* C6-M1S: the Forest Pop Community Home replaces today's shell while communityHomeV2 is on. FX-871 (Sol B1, m#871):
          communitySpaceChat selects it too, so every space opens through SpaceTree's one opener as a chat (today's shell
          shows a space inline and its Today page opens the old space page). */}
      <CommunityStack.Screen name="CommunityTab" component={featureFlags.communityHomeV2 || featureFlags.communitySpaceChat ? CommunityHomeScreen : CommunityTabScreen} options={{ title: 'Community' }} />
      {/* PUBLIC-SPACE-JOIN-M: a public space link's preview (one per link, getId), full screen (ClientNavigator). */}
      <CommunityStack.Screen name="PublicSpacePreview" component={PublicSpacePreviewScreen} getId={({ params }) => params?.token} />
      <CommunityStack.Screen name="CommunityToday" component={CommunityTodayScreen} />
      <CommunityStack.Screen name="CommunitySpace" component={CommunitySpaceScreen} />
      {featureFlags.communitySpaceChat ? <CommunityStack.Screen name="CommunitySpaceChat" component={CommunitySpaceChatScreen} /> : null}
      <CommunityStack.Screen name="CommunityThread" component={CommunityThreadScreen} />
      {featureFlags.communityEvents && (
        <CommunityStack.Screen name="CommunityEventDetail" component={CommunityEventDetailScreen} />
      )}
      <CommunityStack.Screen name="CommunityDmList" component={CommunityDmListScreen} />
      <CommunityStack.Screen name="CommunitySafety" component={CommunitySafetyScreen} />
      {/* Opt-in roster leaderboard: opened from the Community tab header, so
          Back returns to the tab on this same stack. */}
      <CommunityStack.Screen name="Leaderboard" component={LeaderboardScreen} />
      <CommunityStack.Screen name="LeaderboardSettings" component={LeaderboardSettingsScreen} />
      <CommunityStack.Screen name="CommunityDmThread" component={CommunityDmThreadScreen} />
      {/* BACK-TO-ORIGIN-M: the coach under Direct messages opens here, over the page the client is on. */}
      <CommunityStack.Screen name="Messages" component={MessagesScreen} />
      <CommunityStack.Screen name="ContactView" component={ContactView} />
      <CommunityStack.Screen name="Habits" options={HABITS_BAR}>
        {({ navigation, route }) => <ProtectedHabitsScreen initialTab={route.params?.initialTab} ask={route.params?.ask} opening={route.params} onTab={(initialTab) => navigation.setParams({ initialTab })} />}
      </CommunityStack.Screen>
      <CommunityStack.Screen name="CommunityComposer" component={CommunityComposerScreen} />
      {featureFlags.communityChallenges ? (
        <CommunityStack.Screen
          name="CommunityChallenges"
          component={CommunityChallengesScreen}
        />
      ) : null}
      {featureFlags.communityChallenges ? (
        <CommunityStack.Screen
          name="CommunityChallengeDetail"
          component={CommunityChallengeDetailScreen}
        />
      ) : null}
      {featureFlags.communityClassroom ? (
        <CommunityStack.Screen
          name="CommunityClassroom"
          component={CommunityClassroomScreen}
        />
      ) : null}
      {featureFlags.communityClassroom ? (
        <CommunityStack.Screen
          name="CommunityLessonDetail"
          component={CommunityLessonDetailScreen}
        />
      ) : null}
      {featureFlags.communityVoiceNotes ? (
        <CommunityStack.Screen
          name="CommunityVoiceComposer"
          component={CommunityVoiceComposerScreen}
        />
      ) : null}
      {/*
        v3-4 SEARCH containment: the CommunityFind route is registered ONLY
        when `featureFlags.communitySearch` is true. With that flag OFF (the
        default) the route is absent and is unreachable by deep link.
      */}
      {featureFlags.communitySearch ? (
        <CommunityStack.Screen
          name="CommunityFind"
          component={CommunityFindScreen}
        />
      ) : null}
      {/*
        v3-4 SEARCH target: the CommunityVoiceNoteDetail route opens a
        `voice_note_transcript` search hit. It is registered ONLY behind the
        same `featureFlags.communitySearch` gate as the search surface itself,
        so with that flag OFF the route is absent and unreachable by deep link.
      */}
      {featureFlags.communitySearch ? (
        <CommunityStack.Screen
          name="CommunityVoiceNoteDetail"
          component={CommunityVoiceNoteDetail}
        />
      ) : null}
    </CommunityStack.Navigator>
  );
}
