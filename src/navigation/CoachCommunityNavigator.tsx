/**
 * CoachCommunityNavigator — the v1-6 Coach Community sub-stack. Registers the
 * six CoachCommunity screens (Home, Inbox, Cohorts, CohortDetail, PostDetail,
 * Moderation) against the typed CoachCommunityStackParamList.
 *
 * IMPORTANT (flag posture): this navigator is only ever MOUNTED by
 * CoachNavigator when `featureFlags.coachCommunity` is true. When the flag is
 * OFF the Community tab is not rendered and this stack never enters the tree,
 * so none of these routes are reachable (the flag-OFF deep-link test asserts
 * exactly this). See CoachNavigator.tsx.
 *
 * v2-3 EVENTS containment: the CoachCommunityEvents route is registered ONLY
 * when `featureFlags.communityEvents` is true. With that flag OFF the route
 * never registers, so there is zero event UI and no reachable event surface —
 * even though the coach Community tab itself may be on.
 *
 * v3-4 WEARABLE PROMPTS containment: the CoachCommunityWearablePrompts route
 * (the COACH-ONLY wearable coaching prompts surface) is registered ONLY when
 * `featureFlags.communityWearablePrompts` is true. With that flag OFF the route
 * never registers, so the coach-only surface is unreachable by deep link. The
 * screen self-renders its header, so it is mounted with `headerShown: false`.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import CommunityTermsGate from '../components/community/CommunityTermsGate';
import { Colors } from '../theme';
import { colors as tokenColors, forestPop as fp } from '../theme/tokens';
import { useScreenInsets } from '../ui/layout/Screen';
import { featureFlags } from '../config/featureFlags';
import { LightTheme } from '../theme/ThemeProvider';
import { forestBar, forestBarLayout } from './forestBar';
import CoachCommunityHomeScreen from '../screens/community/CoachCommunityHomeScreen';
import CoachSpacesHomeScreen from '../screens/community/CoachSpacesHomeScreen';
import CoachNewSpaceScreen from '../screens/community/CoachNewSpaceScreen';
import CoachEditLayoutScreen from '../screens/community/CoachEditLayoutScreen';
import CoachChallengeEditScreen from '../screens/community/CoachChallengeEditScreen';
import CoachSpaceAccessScreen from '../screens/community/CoachSpaceAccessScreen';
import CoachCommunityInboxScreen from '../screens/community/CoachCommunityInboxScreen';
import CoachCommunityCohortsScreen from '../screens/community/CoachCommunityCohortsScreen';
import CoachCommunityCohortDetailScreen from '../screens/community/CoachCommunityCohortDetailScreen';
import CoachSpaceSettingsScreen from '../screens/community/CoachSpaceSettingsScreen';
import CoachSpacePostingScreen from '../screens/community/CoachSpacePostingScreen';
import CommunitySpaceChatScreen from '../screens/community/CommunitySpaceChatScreen';
import CoachCommunityPostDetailScreen from '../screens/community/CoachCommunityPostDetailScreen';
import CoachCommunityModerationScreen from '../screens/community/CoachCommunityModerationScreen';
import CoachCommunityEventsScreen from '../screens/community/CoachCommunityEventsScreen';
import CommunityWearablePromptsScreen from '../screens/community/CommunityWearablePromptsScreen';
import CommunityVoiceNoteDetail from '../screens/community/CommunityVoiceNoteDetail';
import CoachDmListScreen from '../screens/community/coach-dm/CoachDmListScreen';
import CoachDmThreadScreen from '../screens/community/coach-dm/CoachDmThreadScreen';
import CoachDmNewScreen from '../screens/community/coach-dm/CoachDmNewScreen';
import CoachCommunitySearchScreen from '../screens/community/CoachCommunitySearchScreen';
import type { CoachCommunityStackParamList } from '../screens/community/coachCommunityNavTypes';

const CoachCommunityStack =
  createNativeStackNavigator<CoachCommunityStackParamList>();

/** The K2 pages are drawn light (bone, cream): their themed parts stay light on a dark phone. */
const K2_ROUTES: ReadonlySet<string> = new Set([
  'CoachCommunityHome',
  'CoachCommunityInbox',
  'CoachCommunityCohorts',
  'CoachCommunityCohortDetail',
  'CoachSpaceMembers',
  'CoachSpacePosting',
]);

/** The pages under this stack's own bar in forest (forestBar): the strip behind the clock is the same green. */
const FOREST_BAR_ROUTES: ReadonlySet<string> = new Set([
  'CoachCommunityInbox',
  'CoachSpaceMembers',
  'CoachCommunityPostDetail',
  'CoachCommunityModeration',
  'CoachCommunityEvents',
]);

/**
 * Two pages whose list ran down to the coach's tab bar, which cleared the phone's own bar for them. The tab bar steps aside on
 * them now (CoachNavigator, COACH-EDIT-LAYOUT-M), so here they end above the phone's three buttons or its line.
 */
const LIST_TO_THE_EDGE: ReadonlySet<string> = new Set(['CoachCommunityModeration', 'CoachCommunitySearch']);
function AboveTheEdge({ children }: { children: React.ReactElement }): React.ReactElement {
  const { bottom } = useScreenInsets();
  return <View style={{ flex: 1, paddingBottom: bottom, backgroundColor: fp.surface }}>{children}</View>;
}

export function coachCommunityScreenLayout({
  route,
  children,
}: {
  route: { name: string };
  children: React.ReactElement;
}): React.ReactElement {
  const page = K2_ROUTES.has(route.name) ? <LightTheme>{children}</LightTheme>
    : LIST_TO_THE_EDGE.has(route.name) ? <AboveTheEdge>{children}</AboveTheEdge> : children;
  return FOREST_BAR_ROUTES.has(route.name) ? forestBarLayout({ children: page }) : page;
}

/**
 * Apple 1.2 (B-IOSREV-2): the whole stack sits behind the one-time community
 * terms agreement, so a deep link or push into any Community route asks first.
 */
export default function CoachCommunityNavigator(): React.ReactElement {
  const navigation = useNavigation();
  return (
    <CommunityTermsGate onBack={featureFlags.coachTabsV2 ? () => navigation.goBack() : undefined}>
      <CoachCommunityNavigatorStack />
    </CommunityTermsGate>
  );
}

function CoachCommunityNavigatorStack(): React.ReactElement {
  // D10-BUILD-COMMUNITY (R1): the S v2 Home and New space under the client tab's own rule (CommunityNavigator.tsx);
  // with both switches off, today's K2 page and its options.
  const spacesHome = featureFlags.communityHomeV2 || featureFlags.communitySpaceChat;
  return (
    <CoachCommunityStack.Navigator
      screenLayout={coachCommunityScreenLayout}
      screenOptions={{
        headerShown: true,
        // An iPhone writes the title of the page below beside Back. A page that draws its own top and has no title here
        // hands over none, so Back reads "Back", never the route's name.
        title: '',
        headerTintColor: Colors.textPrimary,
        headerStyle: { backgroundColor: Colors.background },
        contentStyle: { backgroundColor: Colors.background },
      }}
    >
      <CoachCommunityStack.Screen
        name="CoachCommunityHome"
        component={spacesHome ? CoachSpacesHomeScreen : CoachCommunityHomeScreen}
        options={spacesHome ? { headerShown: false, title: 'Community' } : ({ navigation }) => ({
          title: 'Community',
          // K2: the page draws its serif title; the bar keeps only the back control.
          headerTitle: '',
          headerShadowVisible: false,
          headerStyle: { backgroundColor: tokenColors.bone },
          // COACHTABS: with the six tabs Community opens from Messages, so its
          // first page has a Back (44 pt) to the tab the coach came from.
          ...(featureFlags.coachTabsV2 ? {
            headerLeft: () => (
              <Pressable
                onPress={() => navigation.goBack()}
                style={{ width: 44, height: 44, justifyContent: 'center' }}
                accessibilityRole="button"
                accessibilityLabel="Back"
                testID="community-back"
              >
                <Ionicons name="arrow-back" size={24} color={Colors.textPrimary} />
              </Pressable>
            ),
          } : {}),
        })}
      />
      {spacesHome ? <CoachCommunityStack.Screen name="CoachCommunityNewSpace" component={CoachNewSpaceScreen} options={{ headerShown: false }} /> : null}
      {spacesHome ? <CoachCommunityStack.Screen name="CoachSpaceAccess" component={CoachSpaceAccessScreen} options={{ headerShown: false }} /> : null}
      <CoachCommunityStack.Screen
        name="CoachCommunityInbox"
        component={CoachCommunityInboxScreen}
        // K2: the page draws its serif title; the bar keeps only the back control.
        options={{ ...forestBar, title: 'Inbox', headerTitle: '' }}
      />
      <CoachCommunityStack.Screen
        name="CoachCommunityCohorts"
        component={CoachCommunityCohortsScreen}
        // K2 (#172-10, as the inbox): the page draws its serif title.
        options={{
          title: 'Cohorts',
          headerTitle: '',
          headerShadowVisible: false,
          headerStyle: { backgroundColor: tokenColors.bone },
        }}
      />
      <CoachCommunityStack.Screen
        name="CoachCommunityCohortDetail"
        // COACH-SPACE-SETTINGS-M (S1): with the S v2 Home, a space's page is Space settings (k03); the coach chat's info
        // button and the Home's space row open it. Both switches off: the K2 roster page, as before.
        component={spacesHome ? CoachSpaceSettingsScreen : CoachCommunityCohortDetailScreen}
        // K2: the page draws the cohort's name as its serif title. Space settings draws its own bar; its title stays for the
        // Back item of a page opened from it under the stack's bar (Members), never the route name (FIX-CSSM-2, LS B1).
        options={spacesHome ? { headerShown: false, title: 'Space settings' } : {
          title: 'Cohort',
          headerTitle: '',
          headerShadowVisible: false,
          headerStyle: { backgroundColor: tokenColors.bone },
        }}
      />
      {spacesHome ? <CoachCommunityStack.Screen name="CoachSpacePosting" component={CoachSpacePostingScreen} options={{ headerShown: false }} /> : null}
      {/* COACH-SPACE-SETTINGS-M (S1): Space settings' Members row opens the K2 roster page (invite and remove), as before. */}
      {spacesHome ? (
        <CoachCommunityStack.Screen
          name="CoachSpaceMembers"
          component={CoachCommunityCohortDetailScreen}
          options={{ ...forestBar, title: 'Members', headerTitle: '' }}
        />
      ) : null}
      {featureFlags.communitySpaceChat ? <CoachCommunityStack.Screen name="CommunitySpaceChat" component={CommunitySpaceChatScreen} options={{ headerShown: false }} /> : null}
      <CoachCommunityStack.Screen
        name="CoachCommunityPostDetail"
        component={CoachCommunityPostDetailScreen}
        options={{ ...forestBar, title: 'Post' }}
      />
      <CoachCommunityStack.Screen
        name="CoachCommunityModeration"
        component={CoachCommunityModerationScreen}
        options={{ ...forestBar, title: 'Moderation' }}
      />
      {featureFlags.communityEvents && (
        <CoachCommunityStack.Screen
          name="CoachCommunityEvents"
          component={CoachCommunityEventsScreen}
          options={{ ...forestBar, title: 'Events' }}
        />
      )}
      {featureFlags.communityWearablePrompts ? (
        <CoachCommunityStack.Screen
          name="CoachCommunityWearablePrompts"
          component={CommunityWearablePromptsScreen}
          options={{ headerShown: false }}
        />
      ) : null}
      {/* COACH-EDIT-LAYOUT-M: Edit layout (l1); the menu behind the community's name opens it. */}
      {spacesHome ? <CoachCommunityStack.Screen name="CoachCommunityEditLayout" component={CoachEditLayoutScreen} options={{ headerShown: false }} /> : null}
      {/* COACH-CHALLENGE-START-M, part 1: start and change a challenge. No door yet: its row in the menu comes with part 2. */}
      {spacesHome && featureFlags.communityChallenges ? (
        <CoachCommunityStack.Screen name="CoachChallengeEdit" component={CoachChallengeEditScreen} options={{ headerShown: false }} />
      ) : null}
      {/* VOICE-INBOX: a voice row in the inbox opens its note here. FR-865R4 (Sol R3 B7): the page draws its own deep
          Studio bar with Back (frame 05b), so the stack draws none over it. */}
      {featureFlags.communityVoiceNotes ? (
        <CoachCommunityStack.Screen
          name="CommunityVoiceNoteDetail"
          component={CommunityVoiceNoteDetail}
          options={{ headerShown: false }}
        />
      ) : null}
      {/* COACH-DM-M (owner 203-D3, Studio #203-E25): the coach's community DMs, behind communityDm as the client's are.
          Each page draws its own deep Studio bar. CommunityDmThread {recipientId} is m#956 N2c's route. */}
      {featureFlags.communityDm ? (
        <CoachCommunityStack.Screen
          name="CoachCommunityDmList"
          component={CoachDmListScreen}
          options={{ headerShown: false }}
        />
      ) : null}
      {featureFlags.communityDm ? (
        <CoachCommunityStack.Screen
          name="CommunityDmThread"
          component={CoachDmThreadScreen}
          options={{ headerShown: false }}
        />
      ) : null}
      {featureFlags.communityDm ? (
        <CoachCommunityStack.Screen
          name="CoachCommunityDmNew"
          component={CoachDmNewScreen}
          options={{ headerShown: false }}
        />
      ) : null}
      {/* COACH-COMMUNITY-SEARCH-M: Search (c10), opened from the S v2 Home's masthead; behind the app's search switch. */}
      {spacesHome && featureFlags.communitySearch ? (
        <CoachCommunityStack.Screen name="CoachCommunitySearch" component={CoachCommunitySearchScreen} options={{ headerShown: false }} />
      ) : null}
    </CoachCommunityStack.Navigator>
  );
}
