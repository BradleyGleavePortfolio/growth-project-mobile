// Phase 9: Bell icon + NotificationCenter added to CoachNavigator.
// All existing routes preserved.
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, TouchableOpacity, View, StyleSheet } from 'react-native';
import { BottomTabBar, createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { CommonActions, StackActions, getFocusedRouteNameFromRoute, type NavigationProp, type NavigatorScreenParams } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { coachApi } from '../services/api';
import { logger } from '../utils/logger';
import { HapticService } from '../ui/haptics/haptics.service';
import { FitText } from '../ui/text/FitText';
import ClientsListScreen from '../screens/coach/ClientsListScreen';
import CoachHomeScreen from '../screens/coach/CoachHomeScreen';
import MessagesScreen from '../screens/coach/MessagesScreen';
import SettingsScreen from '../screens/coach/SettingsScreen';
import RomanChatScreen from '../screens/roman/RomanChatScreen';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import ClientPlanScreen, { type ClientPlanParamList } from '../screens/coach/client-plan/ClientPlanScreen';
import ProgramsStackNavigator from './ProgramsStackNavigator';
// Codes: the b#658 Codes screen when the server has code tools on, else the legacy InviteCodesScreen.
import CoachCodesEntry from '../screens/coach/CoachCodesEntry';
import ClientMessagesScreen from '../screens/coach/ClientMessagesScreen';
import RiskBoardScreen from '../screens/coach/RiskBoardScreen';
import ClientRiskDetailScreen from '../screens/coach/ClientRiskDetailScreen';
import CoachBillingScreen from '../screens/coach/CoachBillingScreen';
// Payments — coach Stripe Connect onboarding/dashboard, packages CRUD,
// per-package subscribers, and net earnings. All wired to real backend
// endpoints; surfaces a config-required state when backend modules aren't
// deployed in the environment.
import CoachConnectScreen from '../screens/coach/payments/CoachConnectScreen';
import CoachPackagesListScreen from '../screens/coach/payments/CoachPackagesListScreen';
import CoachPackageEditScreen from '../screens/coach/payments/CoachPackageEditScreen';
import CoachPackageSubscribersScreen from '../screens/coach/payments/CoachPackageSubscribersScreen';
import CoachPackageContentsScreen from '../screens/coach/payments/CoachPackageContentsScreen';
// The `CoachEarnings` route redirects to TGP Money (screens/coach/money),
// the production money surface (the old earnings screens are deleted).
import BloodworkReviewQueueScreen from '../screens/coach/BloodworkReviewQueueScreen';
import TrustCenterScreen from '../screens/TrustCenterScreen';
// Wave 11 — runtime scaffolding. The screen registrations below only mount
// when the matching feature flag is explicitly true, so stub surfaces never
// reach production binaries.
import CoachBriefScreen from '../screens/coach/CoachBriefScreen';
import CoachBriefListScreen, { type CoachBriefListParams } from '../screens/coach/brief/CoachBriefListScreen';
import CoachBriefLightScreen from '../screens/coach/brief/CoachBriefLightScreen';
import AdminControlRoomScreen from '../screens/coach/AdminControlRoomScreen';
import { featureFlags } from '../config/featureFlags';
// Community v1-6 — coach community sub-stack (six screens). Mounted as a
// bottom-tab ONLY when `featureFlags.coachCommunity` is true; when the flag is
// OFF the tab does not render and none of the six routes register.
import CoachCommunityNavigator from './CoachCommunityNavigator';
import { chatHidesTabBar } from './chatTabBar';
// AUDIT-10-125 B-1: the community report queue is reachable from the coach
// Messages header (CommunityReportsEntry) even while the coach Community tab
// is off, so member reports always have a moderator screen (Apple 1.2).
import CoachCommunityModerationScreen from '../screens/community/CoachCommunityModerationScreen';
import CoachCommunityPostDetailScreen from '../screens/community/CoachCommunityPostDetailScreen';
import CommunityWearablePromptsScreen from '../screens/community/CommunityWearablePromptsScreen';
// Stage 3 — cross-pillar federated coach surface. Mounted as a nested
// navigator so the practice-selection picker, dashboard, roster, detail
// view, messages, and assignments all live under one settings entry.
import CrossPillarNavigator from '../screens/coach/cross-pillar/CrossPillarNavigator';
// Phase 11 Track 9 — Support Inbox (Crisp)
import SupportInboxScreen from '../screens/support/SupportInboxScreen';
// Phase 11 / Track 7 — sub-coach team management (no coach plan gate, owner TM-P1)
import TeamManagementScreen from '../screens/coach/TeamManagementScreen';
import SubCoachDetailScreen from '../screens/coach/SubCoachDetailScreen';
import ClientReassignModal from '../screens/coach/ClientReassignModal';
// Sprint B-2 — macros review, workout builder and bulk invite. agent 132
import CoachMacrosReviewScreen from '../screens/coach/CoachMacrosReviewScreen';
// S-REACH: coach read of a client's consultation answers (backend #607).
import ClientConsultationScreen from '../screens/coach/ClientConsultationScreen';
import CoachSafetyAlertScreen from '../screens/coach/CoachSafetyAlertScreen';
import ClientPaymentsScreen from '../screens/coach/ClientPaymentsScreen';
import CoachWorkoutBuilderScreen from '../screens/coach/CoachWorkoutBuilderScreen';
// Email Pipeline v1: bulk invite (the one invite-by-email flow, INVITE-ONE-M)
// and the invites list (per-recipient delivery view).
import BulkInviteScreen from '../screens/coach/BulkInviteScreen';
import CoachInvitesScreen from '../screens/coach/CoachInvitesScreen';
// Concierge Phase 1 — scheduling coach surfaces.
import CoachAvailabilityEditorScreen from '../screens/coach/CoachAvailabilityEditorScreen';
import CoachBookingInboxScreen from '../screens/coach/CoachBookingInboxScreen';
import CoachSessionScreen from '../screens/coach/session/CoachSessionScreen';
import CallPageScreen, { type CallPageParamList } from '../screens/coach/call-page/CallPageScreen';
// S-SCHED — appointment types manager + time off, next to Availability.
import CoachAppointmentTypesScreen from '../screens/coach/CoachAppointmentTypesScreen';
import CoachTimeOffScreen from '../screens/coach/CoachTimeOffScreen';
// S-AVAIL-122 — booking options (notice, window, buffers, daily maximum).
import CoachBookScreen from '../screens/coach/session/CoachBookScreen';
import CoachBookingOptionsScreen from '../screens/coach/CoachBookingOptionsScreen';
// COACHTABS — Hours and rules, under the Calendar tab's gear.
import CoachHoursScreen from '../screens/coach/CoachHoursScreen';
import CoachBroadcastsScreen from '../screens/coach/broadcasts/CoachBroadcastsScreen';
// M-FEATURED-123 — owner-only featured coach editor (Settings > Owner).
import FeaturedCoachEditorScreen from '../screens/coach/featured/FeaturedCoachEditorScreen';
import BroadcastComposerScreen from '../screens/coach/broadcasts/BroadcastComposerScreen';
import SelectClientsScreen from '../screens/coach/several/SelectClientsScreen';
import AskCheckInScreen from '../screens/coach/several/AskCheckInScreen';
import GiveWorkoutScreen from '../screens/coach/several/GiveWorkoutScreen';
import SeveralChooseScreen from '../screens/coach/several/SeveralChooseScreen';
import SeveralGivenScreen from '../screens/coach/several/SeveralGivenScreen';
import ProgramAssignScreen from '../screens/coach/programs/ProgramAssignScreen';
import MealPlanAssignScreen from '../screens/coach/meals/MealPlanAssignScreen';
import SeveralActionsScreen from '../screens/coach/several/SeveralActionsScreen';
import type { LookupFilter } from '../utils/coach/clientLookup';
// Coach AI v1 — generate/edit/approve workout and insight drafts per client.
import AIWorkoutDraftScreen from '../screens/coach/AIWorkoutDraftScreen';
import ClientInsightScreen from '../screens/coach/ClientInsightScreen';
// Phase 10 — GDPR right to erasure.
import DeleteAccountScreen from '../screens/settings/DeleteAccountScreen';
// Importer v0.3 — coach-facing extension import entry. Registered ONLY behind
// featureFlags.extensionImport (default OFF); the kill switch removes the route.
import ImportDataScreen from '../screens/coach/ImportDataScreen';
// Stream 1 — AI credit-pack checkout (Stripe webview). Not a 1:1 service: hidden on iOS by the non-P2P purchase gate.
import CreditPackCheckoutScreen from '../screens/coach/CreditPackCheckoutScreen';
import { withNonP2PPurchaseGate } from '../components/purchases/withNonP2PPurchaseGate';
import { creditPacksHidden } from '../config/purchaseSurfaces';

// AI credit packs are not a 1:1 person-to-person service; hidden on iOS
// builds with EXPO_PUBLIC_FF_IOS_HIDE_NON_P2P_PURCHASES (purchaseSurfaces.ts)
// unless EXPO_PUBLIC_FF_IOS_US_CREDIT_PACK_LINK is on (system-browser checkout).
const GatedCreditPackCheckoutScreen = withNonP2PPurchaseGate(CreditPackCheckoutScreen, creditPacksHidden);
// Roman P4 / ED.3 — First Payment Wow overlay host. Wraps the whole coach tab
// shell so the §2.6 celebration can overlay any tab when the coach's first
// payment INSERT lands (flag-gated; MMKV once-only).
import FirstPaymentWowHost from '../screens/coach/ed/FirstPaymentWowHost';
import CoachSetupScreen from '../screens/coach/setup/CoachSetupScreen';
// Stream 2 — Coach AI execution drafts inbox (draft.client_message,
// draft.assign_workout, draft.assign_meal_plan, draft.send_notification).
import PendingAiDraftsScreen from '../screens/coach/PendingAiDraftsScreen';
// TestFlight coach SaaS — new business & team surfaces + invite redeemer drilldown.
// Payments — earnings/payouts (backend PR #216). Package CRUD is the
// `CoachPackagesList`/`CoachPackageEdit`/`CoachPackageSubscribers` family
// from `screens/coach/payments/*`, imported above.
import MoneyScreen from '../screens/coach/money/MoneyScreen';
import MoneyChargesScreen from '../screens/coach/money/MoneyChargesScreen';
import MoneyChargeScreen from '../screens/coach/money/MoneyChargeScreen';
import MoneyRedirect from '../screens/coach/money/MoneyRedirect';
import type { ChargeFilter } from '../api/coachMoneyApi';
import type { BookingOptionKey } from '../api/schedulingApi';
import CoachTeamProfileScreen from '../screens/coach/CoachTeamProfileScreen';
import InviteCodeRedeemersScreen from '../screens/coach/InviteCodeRedeemersScreen';
// Phase 9 — Notification center
import NotificationCenterScreen from '../screens/notifications/NotificationCenterScreen';
import NotificationPreferencesScreen from '../screens/notifications/NotificationPreferencesScreen';
import NotificationBadge from '../components/NotificationBadge';
import { fetchUnreadCount } from '../services/notificationsApi';
// Phase 8 — Coach Command Center. This is the new top-level coach landing.
// The legacy CoachHomeScreen is preserved in the Clients stack as a sub-screen
// so existing deep links and navigation.navigate() calls keep working.
import CommandCenterScreen from '../screens/coach/command-center/CommandCenterScreen';
import { chatOpensSpaces, CoachUnread, onMessagesTap, onUnreadWanted } from './coachInbox';
import { coachLandingTab } from './coachLanding';
// Phase 10 — GDPR Article 20 data portability
import DataExportScreen from '../screens/settings/DataExportScreen';
// iMessage-grade DM — Apple App Review 1.2 compliance. ContactView lives in
// the Clients stack (reachable from ClientMessagesScreen header); BlockedUsers
// lives in the Settings stack (reachable from coach Settings).
import ContactView from '../screens/messaging/ContactView';
import BlockedUsersScreen from '../screens/settings/BlockedUsersScreen';
import RomanConversationsScreen, { type RomanConversationParams } from '../screens/settings/RomanConversationsScreen';
import RomanConversationScreen from '../screens/settings/RomanConversationScreen';
import { Colors } from '../constants/colors';
import { useTheme } from '../theme/ThemeProvider';
import { typography } from '../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCoachTeamStatus } from '../hooks/useCoachRoleType';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import { rememberUnreadCounts } from '../store/closedClientsStore';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { CoachTeamEntryContext } from './coachTeamEntry';
import { forestBar, forestBarLayout } from './forestBar';
import { WeekStands } from './weekStands';

// Match ClientNavigator: reclaim the tab button's 5 pt inset for one-line labels.
const TAB_BUTTON_PADDING = 5;

export type CoachTabParamList = {
  // Phase 8: Command Center replaces the old top-level Dashboard tab.
  // The 'Dashboard' name is kept in the param list so any existing
  // navigate('Dashboard') calls in the codebase don't break.
  // B-R1F: a Roman safety alert push or inbox row opens the Actions tab.
  CommandCenter: { tab?: 'action-queue' } | undefined;
  // R27: typed nested nav so navigate('ClientsStack', { screen: 'ClientsList' })
  // type-checks against ClientsStackParamList (mirrors SettingsStack below).
  // `| undefined` preserves existing no-arg navigate('ClientsStack') callers.
  ClientsStack: NavigatorScreenParams<ClientsStackParamList> | undefined;
  Templates: undefined;
  Messages: NavigatorScreenParams<MessagesStackParamList> | undefined;
  // R27: typed nested nav so navigate('SettingsStack', { screen: 'Billing' })
  // type-checks against SettingsStackParamList. Plain `undefined` left
  // navigate('SettingsStack', ... as never) as the only way to deep-link
  // into a settings sub-screen, which silently broke when names changed.
  SettingsStack: NavigatorScreenParams<SettingsStackParamList> | undefined;
  // COACHTABS (featureFlags.coachTabsV2): the Money tab (the Settings routes,
  // opening on Money) and the Calendar tab (today's booking screens).
  MoneyStack: NavigatorScreenParams<SettingsStackParamList> | undefined;
  CalendarStack: NavigatorScreenParams<CalendarStackParamList> | undefined;
  TeamStack: undefined;
  // Community v1-6 — only present in the param list / tab bar when
  // `featureFlags.coachCommunity` is true (registered conditionally below).
  CommunityStack: undefined;
};

/** One Roman safety alert as CoachSafetyAlert shows it (its action queue row). */
export type SafetyAlertParams = {
  alertType: 'roman_urgent_reply' | 'roman_eating_disorder_reply' | 'roman_crisis_reply';
  clientId: string;
  clientName: string;
  quote: string | null;
  sentAt: string;
};

type CoachSetupParams = { section: 'get_paid' | 'invite' } | undefined;

export type ClientsStackParamList = {
  /** view 'needs' (lookup flag on): the Needs you list at any roster size, for the coach Home's Needs you tile. */
  ClientsList: { view?: 'needs'; /** One quiet line after something was done for several clients. */ said?: string } | undefined;
  /** SEVERAL-PICK-M: `from` is the list's filter and words, `ids` who is picked at the start, `change` the picking laid over a message. */
  SelectClients: { from?: { filter: LookupFilter | 'ended' | null; query: string }; ids?: string[]; change?: boolean };
  SeveralActions: { ids: string[] };
  AskCheckIn: { ids: string[] };
  /** SEVERAL-GIVE-M: which program or day plan, then the page that gives it (the Programs tab's own, for these clients), then who got it. */
  SeveralChoose: { kind: 'program' | 'workout' | 'meal'; ids: string[] };
  ProgramAssign: { programId: string; clientIds?: string[] };
  MealPlanAssign: { planId: string; clientIds?: string[] };
  GiveWorkout: { planId: string; name: string; clientIds: string[] };
  SeveralGiven: { run: number };
  /** initialTab: opens on that tab (the daily brief opens Workouts). */
  ClientDetail: { clientId: string; clientName: string; initialTab?: 'workouts' | 'logs' | 'timeline' };
  ClientPlan: ClientPlanParamList['ClientPlan'];
  /** CALL-PAGE: one page before the weekly call, with the coach's private notes. */
  CallPage: CallPageParamList['CallPage'];
  /**
   * S14 round 3: the coach-only wearable coaching prompts for one client,
   * opened from the client's Health tab. Registered only behind
   * `featureFlags.communityWearablePrompts` (the screen also re-checks the
   * server flag `coach_community_wearable_prompts` and the coach role).
   */
  ClientWearablePrompts: { clientId: string; clientName?: string };
  /**
   * `initialDraft` is consumed by ClientMessagesScreen to prefill the
   * composer — used by Coach AI v1's "Send check-in" action on the
   * weekly insight screen. Optional and ignored on screens that don't
   * support it.
   */
  ClientMessages: { clientId: string; clientName: string; initialDraft?: string };
  InviteCodes: undefined;
  RiskBoard: undefined;
  ClientRiskDetail: { userId: string; clientName?: string };
  BloodworkReviewQueue: undefined;
  // Sprint B-2 coach surfaces — closed by this PR.
  CoachMacrosReview:    { clientId: string; clientName: string };
  /** S-REACH: consultation answers, from client detail > Summary. */
  ClientConsultation:   { clientId: string; clientName?: string };
  /**
   * B-R1F: one Roman safety alert, from its card in the action queue. Owner
   * 57d: or by id ({ alertId }) from its push or inbox row.
   */
  CoachSafetyAlert: SafetyAlertParams | { alertId: string };
  /** COACH-PAY-M-130: payments, refund, pause and cancel, from client detail > Summary (server flag coach_payment_actions). */
  ClientPayments:       { clientId: string; clientName?: string };
  /** AIB-FINISH-127 job 6: clientId/clientName open a client's copy with Ask AI using that client's context. */
  CoachWorkoutBuilder:  { planId?: string; openAi?: boolean; clientId?: string; clientName?: string } | undefined;
  /** BUILDER-PICKER-M: asked for from a client's copy of a workout, so that Back is that workout. */
  SupportInbox:         undefined;
  /** The one invite-by-email flow: paste (email, name, note) or CSV, preview, send (INVITE-ONE-M). */
  BulkInvite:           undefined;
  /** Email Pipeline v1 — invites list with delivery + resend / revoke. */
  CoachInvites:         undefined;
  /** Concierge Phase 1 — scheduling coach surfaces. */
  CoachAvailabilityEditor:  { coachId: string };
  CoachBookingInbox:        undefined;
  /** COACH-SESSION-C-M: one booked session. */
  CoachSession:             { sessionId: string };
  /** S-SCHED — appointment types (create / edit / archive) and time off. */
  CoachAppointmentTypes:    { coachId?: string } | undefined;
  /** COACH-BOOK-M: a coach books a session. `startAt`: a day alone, "2027-01-13", or a whole moment as toISOString writes it. */
  CoachBook:                { clientId?: string; startAt?: string } | undefined;
  CoachTimeOff:             undefined;
  /** S-AVAIL-122 — the coach's booking options; with a rule it opens at that one (Your hours). */
  CoachBookingOptions:      { rule?: BookingOptionKey } | undefined;
  /** M-BCAST-123 — coach broadcasts list and composer (server flag FEATURE_COACH_BROADCASTS). */
  CoachBroadcasts:          undefined;
  /** `ids`: to these clients, picked by hand; without, the composer of Broadcasts. */
  CoachBroadcastComposer:   { ids: string[] } | undefined;
  /** AUDIT-10-125 B-1 — community report queue and the reported post. */
  CoachCommunityModeration: undefined;
  CoachCommunityPostDetail: { postId: string; flagged?: boolean };
  /** M-FEATURED-123 — owner-only featured coach editor. */
  FeaturedCoachEditor:      undefined;
  /** Coach AI v1 — review/edit/approve AI-generated workout program draft. */
  AIWorkoutDraft:  { draftId: string; clientId: string; clientName: string };
  /** Coach AI v1 — render an AI-generated weekly insight for a client. */
  ClientInsight:   { draftId: string; clientId: string; clientName: string };
  /** Stream 2 — inbox of pending AI execution drafts (messages,
   *  workouts, meal plans, notifications). */
  PendingAiDrafts: undefined;
  /** Phase 9 — Global notification center. */
  NotificationCenter: undefined;
  /** Phase 9 — Notification preferences. */
  NotificationPreferences: undefined;
  // Phase 8 — Legacy landing — kept so existing navigate('Dashboard') calls resolve.
  Dashboard: undefined;
  /** TestFlight coach SaaS — invite code redeemer drilldown. */
  InviteCodeRedeemers: { inviteCodeId: string; code: string };
  /** INVITE-STRIPE-STOP-M: Get paid, opened over a page that may not share yet, so Back shows that page. */
  CoachSetup: CoachSetupParams;
  /**
   * iMessage-grade DM — Apple 1.2 compliance contact details surface.
   * Reachable from ClientMessagesScreen header tap.
   */
  ContactView: {
    contactId: string;
    displayName: string;
    role?: 'coach' | 'client' | 'student' | 'other';
    avatarUrl?: string | null;
  };
};

export type SettingsStackParamList = {
  SettingsHome: undefined;
  Billing: undefined;
  TrustCenter: undefined;
  // Wave 11 — runtime scaffolding (flag-gated; safe to mount).
  CoachBrief: undefined;
  /** BRIEFA: the clients behind one brief row ("See weight logs"); behind coachBrief and coachBriefGate. */
  CoachBriefList: CoachBriefListParams;
  AdminControlRoom: undefined;
  // Phase 11 Track 9 — Crisp support inbox.
  SupportInbox: undefined;
  /** Roman P1 chat — coach surface. Registered ONLY behind featureFlags.romanChat (default OFF). */
  RomanChat: undefined;
  // Stage 3 — cross-pillar coach view. Now hosts the full nested navigator.
  BothPillars: undefined;
  // Phase 10 — GDPR right to erasure.
  DeleteAccount: undefined;
  /** Phase 10 — GDPR Article 20 data portability */
  DataExport: undefined;
  /** Importer v0.3 — coach-facing extension import entry (flag-gated, default OFF). */
  ImportData: undefined;
  /** TestFlight coach SaaS — business metrics / Stripe Connect surface. */
  /** Retired: redirects to CoachMoney (Business metrics live in Money). */
  CoachBusinessMetrics: undefined;
  /** TestFlight coach SaaS — team/gym profile and team code. */
  CoachTeamProfile: undefined;
  // Payments — Stripe Connect + coach package marketplace.
  CoachConnect: undefined;
  /** S-COACH — wizard "Get paid" / "Invite" steps, reachable after setup. */
  CoachSetup: CoachSetupParams;
  CoachPackagesList: undefined;
  CoachPackageEdit: { packageId: string | null };
  CoachPackageSubscribers: { packageId: string; title: string };
  /** PR-17 M2 — coach package content-authoring screen. */
  CoachPackageContents: { packageId: string; title?: string };
  /** Payments — earnings, payout readiness, reconciliation, refunds (backend PR #216). */
  /** Retired: redirects to CoachMoney (S-COACH-MOB-2). */
  CoachEarnings: undefined;
  /** TGP Money (Home card -> Money page). `from: "home"`: Back returns to Home. */
  CoachMoney: { from?: "home" } | undefined;
  CoachMoneyCharges: { filter?: ChargeFilter } | undefined;
  CoachMoneyCharge: { chargeId: string };
  /** iMessage-grade DM — manage blocked users from coach Settings. */
  BlockedUsers: undefined;
  /** Your conversations with Roman: list, open, delete (backend #635). Not behind the Roman chat flag. */
  RomanConversations: undefined;
  RomanConversation: RomanConversationParams;
  /** Stream 1 — AI credit-pack checkout. `preselect` lets callers route
   *  the coach into a pre-selected tier or the custom-amount flow. */
  CreditPackCheckout: { preselect?: number | 'custom' } | undefined;
};

/** COACH-CHAT-BACK (owner op 1) — with the six tabs: the inbox and what opens from it (chats, Broadcasts, Community reports). */
export type MessagesStackParamList = { MessagesInbox: { clientId?: string } | undefined } & Pick<ClientsStackParamList, 'ClientMessages' | 'ContactView' |
  'CoachBroadcasts' | 'CoachBroadcastComposer' | 'CoachCommunityModeration' | 'CoachCommunityPostDetail' | 'CoachSetup'>;

/** Phase 11 / Track 7 — team management stack param list. */
export type TeamStackParamList = {
  TeamManagement: undefined;
  SubCoachDetail: { subCoachId: string; subCoachName: string };
  ClientReassign: { clientId: string; clientName: string; fromSubCoachId: string };
};

/** COACHTABS — the Calendar tab: the booking inbox, Hours and rules, and today's four booking settings screens. */
export type CalendarStackParamList = Pick<
  ClientsStackParamList,
  'CoachBookingInbox' | 'CoachSession' | 'CallPage' | 'CoachBook' | 'CoachAvailabilityEditor' | 'CoachBookingOptions' | 'CoachAppointmentTypes' | 'CoachTimeOff'
> & { CoachHours: undefined };

const Tab = createBottomTabNavigator<CoachTabParamList>();
const ClientsStack = createNativeStackNavigator<ClientsStackParamList>();
const SettingsStack = createNativeStackNavigator<SettingsStackParamList>();
const TeamStack = createNativeStackNavigator<TeamStackParamList>();
const CalendarStack = createNativeStackNavigator<CalendarStackParamList>();
const MessagesStack = createNativeStackNavigator<MessagesStackParamList>();

// ─── Phase 9: unread count polling for the coach bell icon ───────────────────

function useCoachNotificationUnreadCount(): number {
  const [count, setCount] = useState(0);
  const blocked = useBlockedUsersStore((st) => st.blocked); // FR-880: a block or unblock reads the bell count again
  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      try {
        const n = await fetchUnreadCount();
        if (mounted) setCount(n);
      } catch (err) {
        // Non-fatal: the badge keeps its prior count until the next poll. Never
        // swallow silently (Law #36) — log so the failure is observable.
        logger.warn('coach.notifications.unread_count_refresh', { err });
      }
    };
    refresh();
    const interval = setInterval(refresh, 30000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      mounted = false;
      clearInterval(interval);
      sub.remove();
    };
  }, [blocked]);
  return count;
}

/** One count for every bell: read once above the tabs, so the second bell (Calendar) asks the server nothing more. */
const UnreadNotices = createContext(0);
function UnreadNoticesProvider({ children }: { children: React.ReactNode }) {
  return <UnreadNotices.Provider value={useCoachNotificationUnreadCount()}>{children}</UnreadNotices.Provider>;
}

/** The bell in a forest bar (Clients, Calendar): light, with its count in ink on a cream round. */
function HeaderBell({ onPress, besideGear = false }: { onPress: () => void; besideGear?: boolean }) {
  const unread = useContext(UnreadNotices);
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.bellButton, besideGear && styles.bellBesideGear]}
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Notifications, ${unread > 99 ? '99+' : unread} unread` : 'Notifications'}
    >
      <View style={styles.bellWrap}>
        <Ionicons name="notifications-outline" size={24} color={forestBar.headerTintColor} />
        <NotificationBadge count={unread} onForest />
      </View>
    </TouchableOpacity>
  );
}

function ClientsStackNavigator() {
  return (
    <ClientsStack.Navigator
      screenOptions={({ navigation }) => ({
        headerShown: false,
        contentStyle: { backgroundColor: Colors.background },
        // Phase 9: bell icon in every screen in the Clients stack.
        headerRight: () => <HeaderBell onPress={() => navigation.navigate('NotificationCenter')} />,
      })}
    >
      <ClientsStack.Screen name="ClientsList"       component={ClientsListScreen} />
      <ClientsStack.Screen name="ClientDetail"      component={ClientDetailScreen} />
      <ClientsStack.Screen name="ClientPlan"        component={ClientPlanScreen} />
      <ClientsStack.Screen name="CallPage"          component={CallPageScreen} />
      {featureFlags.communityWearablePrompts ? (
        <ClientsStack.Screen
          name="ClientWearablePrompts"
          component={CommunityWearablePromptsScreen}
          options={{ headerShown: false }}
        />
      ) : null}
      <ClientsStack.Screen name="ClientMessages"    component={ClientMessagesScreen} />
      <ClientsStack.Screen name="InviteCodes"       component={CoachCodesEntry} />
      <ClientsStack.Screen name="RiskBoard"         component={RiskBoardScreen} />
      <ClientsStack.Screen name="ClientRiskDetail"  component={ClientRiskDetailScreen} />
      {/* Lab review: personal training only, no lab surfaces in v1.0. Registered
          only behind featureFlags.bloodwork (OFF), like the client entry. */}
      {featureFlags.bloodwork && (
        <ClientsStack.Screen name="BloodworkReviewQueue" component={BloodworkReviewQueueScreen} />
      )}
      {/* Phase 8: legacy CoachHomeScreen demoted to sub-screen so existing
          navigate('Dashboard') deep links keep resolving. The home tab is
          now CommandCenter. */}
      <ClientsStack.Screen name="Dashboard"         component={CoachHomeScreen} />
      {/* Sprint B-2 final wave — register coach surfaces under
          ClientsStack so navigation.navigate('CoachMacrosReview', {...})
          works from ClientDetailScreen and ClientsListScreen. */}
      <ClientsStack.Screen
        name="CoachMacrosReview"
        component={CoachMacrosReviewScreen}
        options={{ ...forestBar, headerShown: true, title: 'Macros', headerBackTitle: 'Back' }}
        layout={forestBarLayout}
      />
      {/* S-REACH: consultation answers (GET /coach/clients/:clientId/consultation). */}
      <ClientsStack.Screen
        name="ClientConsultation"
        component={ClientConsultationScreen}
        options={{ ...forestBar, headerShown: true, title: 'Consultation', headerBackTitle: 'Back' }}
        layout={forestBarLayout}
      />
      <ClientsStack.Screen name="CoachSafetyAlert" component={CoachSafetyAlertScreen} />
      {/* COACH-PAY-M-130: draws its own Back; entry shown only while the server flag is on. */}
      <ClientsStack.Screen name="ClientPayments" component={ClientPaymentsScreen} />
      <ClientsStack.Screen
        name="CoachWorkoutBuilder"
        component={CoachWorkoutBuilderScreen}
      />
      <ClientsStack.Screen name="SupportInbox" component={SupportInboxScreen} />
      {/* Email Pipeline v1: bulk invite (every invite entry opens it) + invites list. */}
      <ClientsStack.Screen
        name="BulkInvite"
        component={BulkInviteScreen}
      />
      <ClientsStack.Screen
        name="CoachInvites"
        component={CoachInvitesScreen}
      />
      {/* Concierge Phase 1 — scheduling coach surfaces. */}
      <ClientsStack.Screen
        name="CoachAvailabilityEditor"
        component={CoachAvailabilityEditorScreen}
      />
      <ClientsStack.Screen
        name="CoachBookingInbox"
        component={CoachBookingInboxScreen}
      />
      <ClientsStack.Screen name="CoachSession" component={CoachSessionScreen} getId={({ params }) => params?.sessionId} />
      {/* COACH-BOOK-M: draws its own green top with Back. */}
      <ClientsStack.Screen name="CoachBook" component={CoachBookScreen} />
      {/* COACH-BOOK-M: "Add one" on that page leads here; it stands under the phone's bar, as in the tab Calendar. */}
      <ClientsStack.Screen
        name="CoachAppointmentTypes"
        component={CoachAppointmentTypesScreen}
        options={{ ...forestBar, headerShown: true, title: '', headerBackTitle: 'Back' }}
        layout={forestBarLayout}
      />
      <ClientsStack.Screen
        name="CoachTimeOff"
        component={CoachTimeOffScreen}
      />
      <ClientsStack.Screen
        name="CoachBookingOptions"
        component={CoachBookingOptionsScreen}
      />
      <ClientsStack.Screen
        name="FeaturedCoachEditor"
        component={FeaturedCoachEditorScreen}
        options={{ ...forestBar, headerShown: true, title: 'Featured coach', headerBackTitle: 'Back' }}
        layout={forestBarLayout}
      />
      {/* M-BCAST-123 - broadcasts; the button (Messages list, Clients) shows only when the server offers them. */}
      <ClientsStack.Screen
        name="CoachBroadcasts"
        component={CoachBroadcastsScreen}
        options={{ ...forestBar, headerShown: true, title: 'Broadcasts', headerBackTitle: 'Back' }}
        layout={forestBarLayout}
      />
      <ClientsStack.Screen name="CoachBroadcastComposer" component={BroadcastComposerScreen} />
      {/* SEVERAL-PICK-M: pick several clients, then one thing for all of them. Each draws its own green top. */}
      <ClientsStack.Screen name="SelectClients" component={SelectClientsScreen} />
      <ClientsStack.Screen name="SeveralActions" component={SeveralActionsScreen} />
      <ClientsStack.Screen name="AskCheckIn" component={AskCheckInScreen} />
      <ClientsStack.Screen name="SeveralChoose" component={SeveralChooseScreen} />
      <ClientsStack.Screen
        name="ProgramAssign"
        component={ProgramAssignScreen}
        options={{ ...forestBar, headerShown: true, title: 'Assign program', headerBackTitle: 'Back' }}
        layout={forestBarLayout}
      />
      <ClientsStack.Screen name="MealPlanAssign" component={MealPlanAssignScreen} />
      <ClientsStack.Screen name="GiveWorkout" component={GiveWorkoutScreen} />
      <ClientsStack.Screen name="SeveralGiven" component={SeveralGivenScreen} />
      {/* AUDIT-10-125 B-1 — opened from CommunityReportsEntry (coach Messages header). */}
      <ClientsStack.Screen
        name="CoachCommunityModeration"
        component={CoachCommunityModerationScreen}
        options={{ ...forestBar, headerShown: true, title: 'Community reports', headerBackTitle: 'Back' }}
        layout={forestBarLayout}
      />
      <ClientsStack.Screen
        name="CoachCommunityPostDetail"
        component={CoachCommunityPostDetailScreen}
        options={{ ...forestBar, headerShown: true, title: 'Reported post', headerBackTitle: 'Back' }}
        layout={forestBarLayout}
      />
      {/* Coach AI v1 — companion routes for the per-client generate/edit/approve flow. One page per draft (getId): the
          answer to an ask opens over a draft that is open and never takes its place, with what was typed there. */}
      <ClientsStack.Screen
        name="AIWorkoutDraft"
        component={AIWorkoutDraftScreen}
        getId={({ params }) => params?.draftId}
      />
      <ClientsStack.Screen
        name="ClientInsight"
        component={ClientInsightScreen}
        getId={({ params }) => params?.draftId}
      />
      {/* Stream 2 — pending AI execution drafts inbox. */}
      <ClientsStack.Screen
        name="PendingAiDrafts"
        component={PendingAiDraftsScreen}
      />
      {/* Phase 9 — Notification center screens */}
      <ClientsStack.Screen
        name="NotificationCenter"
        component={NotificationCenterScreen}
        options={{ headerShown: false }}
      />
      <ClientsStack.Screen
        name="NotificationPreferences"
        component={NotificationPreferencesScreen}
        options={{ headerShown: false }}
      />
      {/* TestFlight coach SaaS — invite code redeemer drilldown. */}
      <ClientsStack.Screen
        name="InviteCodeRedeemers"
        component={InviteCodeRedeemersScreen}
      />
      <ClientsStack.Screen name="CoachSetup" component={CoachSetupScreen} />
      {/* iMessage-grade DM — Apple 1.2 contact details surface. */}
      <ClientsStack.Screen name="ContactView" component={ContactView} />
    </ClientsStack.Navigator>
  );
}

function SettingsStackNavigator({ initialRouteName }: { initialRouteName?: keyof SettingsStackParamList }) {
  return (
    <SettingsStack.Navigator
      initialRouteName={initialRouteName}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Colors.background },
      }}
    >
      <SettingsStack.Screen name="SettingsHome" component={SettingsScreen} />
      <SettingsStack.Screen name="Billing"      component={CoachBillingScreen} />
      <SettingsStack.Screen name="TrustCenter"  component={TrustCenterScreen} />
      {/* Wave 11 — gated routes. Only registered when the matching feature
          flag is explicitly true, so stub/coming-soon surfaces never reach
          production binaries. */}
      {featureFlags.coachBrief && (
        <SettingsStack.Screen
          name="CoachBrief"
          component={featureFlags.coachBriefGate ? CoachBriefLightScreen : CoachBriefScreen}
        />
      )}
      {featureFlags.coachBrief && featureFlags.coachBriefGate && (
        <SettingsStack.Screen name="CoachBriefList" component={CoachBriefListScreen} />
      )}
      {featureFlags.adminControlRoom && (
        <SettingsStack.Screen name="AdminControlRoom" component={AdminControlRoomScreen} />
      )}
      {/* Roman P1 chat (coach surface). Only registered when featureFlags.romanChat
          is explicitly true (default OFF). surface='coach' is fixed here so the
          backend @IsIn(ROMAN_SURFACES) value is never guessed client-side. */}
      {featureFlags.romanChat && (
        <SettingsStack.Screen name="RomanChat">
          {() => <RomanChatScreen surface="coach" />}
        </SettingsStack.Screen>
      )}
      {/* Phase 11 Track 9 — Support Inbox */}
      <SettingsStack.Screen name="SupportInbox" component={SupportInboxScreen} />
      {/* Stage 3 — cross-pillar federated coach surface. The nested
          navigator handles practice-selection, dashboard, roster, detail,
          messages, and assignments under one settings entry. */}
      <SettingsStack.Screen name="BothPillars" component={CrossPillarNavigator} />
      {/* Phase 10 — GDPR right to erasure. */}
      <SettingsStack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
      {/* Roman chat history (backend #635): always registered, like the backend
          routes, so finding and deleting chats never depends on the chat flag. */}
      <SettingsStack.Screen name="RomanConversations" component={RomanConversationsScreen} />
      <SettingsStack.Screen name="RomanConversation" component={RomanConversationScreen} />
      {/* Phase 10 — GDPR Article 20 data portability */}
      <SettingsStack.Screen name="DataExport" component={DataExportScreen} />
      {/* Importer v0.3 — coach-facing extension import entry. Registered ONLY
          when featureFlags.extensionImport is true (default OFF). */}
      {featureFlags.extensionImport && (
        <SettingsStack.Screen name="ImportData" component={ImportDataScreen} />
      )}
      {/* S-COACH-MOB-2 — Business metrics folded into Money; the old route
          redirects so every existing entry point lands on Money. */}
      <SettingsStack.Screen
        name="CoachBusinessMetrics"
        component={MoneyRedirect}
      />
      {/* TestFlight coach SaaS — team / gym / organization profile. */}
      <SettingsStack.Screen
        name="CoachTeamProfile"
        component={CoachTeamProfileScreen}
      />
      {/* Payments — Connect, packages, subscribers, earnings.
          Package CRUD lives in the CoachPackagesList → CoachPackageEdit →
          CoachPackageSubscribers family below. */}
      <SettingsStack.Screen name="CoachConnect" component={CoachConnectScreen} />
      <SettingsStack.Screen name="CoachSetup" component={CoachSetupScreen} />
      <SettingsStack.Screen name="CoachPackagesList" component={CoachPackagesListScreen} />
      <SettingsStack.Screen name="CoachPackageEdit" component={CoachPackageEditScreen} />
      <SettingsStack.Screen
        name="CoachPackageSubscribers"
        component={CoachPackageSubscribersScreen}
      />
      {/* PR-17 M2 — content-authoring screen, reached from CoachPackageEdit. */}
      <SettingsStack.Screen
        name="CoachPackageContents"
        component={CoachPackageContentsScreen}
      />
      {/* S-COACH-MOB-2 — TGP Money replaces the retired Earnings screen
          (which called six routes that never shipped). The old route
          redirects to Money. */}
      <SettingsStack.Screen name="CoachMoney" component={MoneyScreen} />
      <SettingsStack.Screen
        name="CoachMoneyCharges"
        component={MoneyChargesScreen}
      />
      {/* One page per charge (getId), in the Money tab and the Settings
          stack alike: a "New purchase" link to another charge opens its own
          page, never the open one with its params swapped (m#1088 LS B1). */}
      <SettingsStack.Screen
        name="CoachMoneyCharge"
        component={MoneyChargeScreen}
        getId={({ params }) => params?.chargeId}
      />
      <SettingsStack.Screen
        name="CoachEarnings"
        component={MoneyRedirect}
      />
      {/* iMessage-grade DM — Apple 1.2 compliance blocked-users management. */}
      <SettingsStack.Screen name="BlockedUsers" component={BlockedUsersScreen} />
      {/* Stream 1 — AI credit pack checkout (Stripe webview). Gated on iOS (non-P2P). */}
      <SettingsStack.Screen
        name="CreditPackCheckout"
        component={GatedCreditPackCheckoutScreen}
      />
    </SettingsStack.Navigator>
  );
}

/**
 * COACHTABS — the Money tab: its own copy of the Settings routes, opening on
 * Money, so every screen Money opens (charges, packages, setup, credit packs)
 * stays in this tab and Back stays inside it.
 */
function MoneyStackNavigator() {
  return <SettingsStackNavigator initialRouteName="CoachMoney" />;
}

/**
 * COACHTABS — the Calendar tab: today's booking screens until the K5 calendar
 * lands. They draw their own titles, so the native header carries only Back
 * (and, on the inbox, the bell and the gear to Hours and rules) and keeps the safe area.
 * The header and the strip behind the clock are forest (forestBar.tsx).
 */
function CalendarStackNavigator() {
  const [week, setWeek] = useState(false); // the coach's week stands: only a server that has it books a session
  return (
    <WeekStands.Provider value={setWeek}><CalendarStack.Navigator
      screenOptions={{
        headerShown: true,
        headerTitle: '',
        headerBackTitle: 'Back',
        ...forestBar,
        contentStyle: { backgroundColor: Colors.background },
      }}
      screenLayout={forestBarLayout}
    >
      <CalendarStack.Screen
        name="CoachBookingInbox"
        component={CoachBookingInboxScreen}
        options={({ navigation }) => ({
          // The page's own forest top names the tab root; the bar above it holds the bell and the gear alone.
          headerTitle: '',
          headerRight: () => (
            <View style={styles.headerPair}>
              {week ? (
                <Pressable onPress={() => { HapticService.softImpact(); navigation.navigate('CoachBook'); }} style={styles.headerGear}
                  accessibilityRole="button" accessibilityLabel="Book a session" testID="calendar-book-button">
                  <Ionicons name="add" size={26} color={forestBar.headerTintColor} />
                </Pressable>
              ) : null}
              {/* The list of notices stands in the Clients tab, with the clients under it for Back, as from Home. */}
              <HeaderBell besideGear onPress={() => navigation.getParent<NavigationProp<CoachTabParamList>>()?.navigate('ClientsStack', { screen: 'NotificationCenter', initial: false })} />
              <Pressable
                onPress={() => {
                  HapticService.softImpact();
                  navigation.navigate('CoachHours');
                }}
                style={styles.headerGear}
                accessibilityRole="button"
                accessibilityLabel="Hours and rules"
                testID="calendar-hours-button"
              >
                <Ionicons name="settings-outline" size={22} color={forestBar.headerTintColor} />
              </Pressable>
            </View>
          ),
        })}
      />
      {/* COACH-SESSION-C-M: the page brings its own green top, so no bar and no band; each session has a page of its own. */}
      <CalendarStack.Screen name="CoachSession" component={CoachSessionScreen} getId={({ params }) => params?.sessionId} options={{ headerShown: false }} layout={({ children }) => <>{children}</>} />
      <CalendarStack.Screen name="CallPage" component={CallPageScreen} options={{ headerShown: false }} layout={({ children }) => <>{children}</>} />
      {/* COACH-BOOK-M: draws its own green top, and the strip behind the clock with it. */}
      <CalendarStack.Screen name="CoachBook" component={CoachBookScreen} options={{ headerShown: false }} layout={({ children }) => <>{children}</>} />
      <CalendarStack.Screen name="CoachHours" component={CoachHoursScreen} />
      <CalendarStack.Screen name="CoachAvailabilityEditor" component={CoachAvailabilityEditorScreen} />
      <CalendarStack.Screen name="CoachBookingOptions" component={CoachBookingOptionsScreen} />
      <CalendarStack.Screen name="CoachAppointmentTypes" component={CoachAppointmentTypesScreen} />
      <CalendarStack.Screen name="CoachTimeOff" component={CoachTimeOffScreen} />
    </CalendarStack.Navigator></WeekStands.Provider>
  );
}

/**
 * COACH-CHAT-BACK (owner op 1: "Chats get their own place in the Messages tab,
 * like any inbox") — with the six tabs a chat, Broadcasts or Community reports
 * opened from Messages opens here, so Back returns to Messages. A chat opened
 * from a client's file stays in Clients. Headers match the Clients stack's.
 */
function MessagesStackNavigator() {
  const header = (title: string) => ({ ...forestBar, headerShown: true, title, headerBackTitle: 'Back' });
  return (
    <MessagesStack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.background } }}>
      <MessagesStack.Screen name="MessagesInbox" component={MessagesScreen} />
      <MessagesStack.Screen name="ClientMessages" component={ClientMessagesScreen} />
      <MessagesStack.Screen name="ContactView" component={ContactView} />
      <MessagesStack.Screen name="CoachSetup" component={CoachSetupScreen} />
      <MessagesStack.Screen name="CoachBroadcasts" component={CoachBroadcastsScreen} options={header('Broadcasts')} layout={forestBarLayout} />
      <MessagesStack.Screen name="CoachBroadcastComposer" component={BroadcastComposerScreen} />
      <MessagesStack.Screen name="CoachCommunityModeration" component={CoachCommunityModerationScreen} options={header('Community reports')} layout={forestBarLayout} />
      <MessagesStack.Screen name="CoachCommunityPostDetail" component={CoachCommunityPostDetailScreen} options={header('Reported post')} layout={forestBarLayout} />
    </MessagesStack.Navigator>
  );
}

/**
 * COACHTABS — Settings, Community and Team stay registered tab routes, so
 * every navigate() and push target still lands, but they open from an entry
 * (Overview's gear, Messages, Clients) instead of the bar. While one is open
 * the tab that holds its entry stays selected, and a tap on it goes back there
 * (Messages, while chatOpensSpaces(): to Community's first page instead).
 */
const ENTRY_TAB: Partial<Record<keyof CoachTabParamList, keyof CoachTabParamList>> = {
  SettingsStack: 'CommandCenter',
  CommunityStack: 'Messages',
  TeamStack: 'ClientsStack',
};
const entryTabOf = (name: string): keyof CoachTabParamList | undefined =>
  featureFlags.coachTabsV2 ? ENTRY_TAB[name as keyof CoachTabParamList] : undefined;

function EntryTabBar(props: BottomTabBarProps) {
  const { state, descriptors } = props;
  const open = state.routes[state.index];
  const index = state.routes.findIndex((r) => r.name === entryTabOf(open.name));
  if (index < 0) return <BottomTabBar {...props} />;
  // BRIEFA: the bar's hide rule is the open route's, not the selected entry tab's.
  const { key } = state.routes[index];
  const options = { ...descriptors[key].options, tabBarStyle: descriptors[open.key].options.tabBarStyle };
  return <BottomTabBar {...props} state={{ ...state, index }} descriptors={{ ...descriptors, [key]: { ...descriptors[key], options } }} />;
}

/**
 * TeamStackNavigator
 *
 * Phase 11 / Track 7. No coach plan gate (owner TM-P1),
 * and the parent tab registers only with Team Mode on and a confirmed
 * head coach whose roster includes a sub-coach.
 */
function TeamStackNavigator() {
  return (
    <TeamStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Colors.background },
      }}
    >
      <TeamStack.Screen name="TeamManagement" component={TeamManagementScreen} />
      <TeamStack.Screen name="SubCoachDetail" component={SubCoachDetailScreen} />
      <TeamStack.Screen
        name="ClientReassign"
        component={ClientReassignModal}
        options={{ presentation: 'modal' }}
      />
    </TeamStack.Navigator>
  );
}

/** The unread client messages, for the badge and the row "Client messages"; undefined until a first read has answered. */
export function useCoachUnreadPolling(): number | undefined {
  const [total, setTotal] = useState<number | undefined>(undefined);
  const blocked = useBlockedUsersStore((st) => st.blocked); // FR-880 (Sol B4): a block or unblock reads the count again
  // LS-952R3 B3: each answer is Roman's drafts count's too, kept under the coach it was asked for.
  const coachId = useRef<string | undefined>(undefined);
  coachId.current = useCurrentUser()?.id;
  useEffect(() => {
    let mounted = true;
    let [turn, shown, wanted] = [0, 0, 0]; // reads sent, the newest one answered, the last call from outside (ms)
    const refresh = async () => {
      const mine = ++turn;
      try {
        const asked = coachId.current;
        const res = await coachApi.getUnreadCounts();
        if (!mounted || mine < shown) return; // a slow older answer never takes a newer one's place
        shown = mine;
        rememberUnreadCounts(asked ?? coachId.current, res);
        setTotal(Number(res.data?.total ?? 0));
      } catch (err) {
        // Non-fatal: the unread total holds and the next 30s tick retries.
        // Never swallow silently (Law #36) — log so the failure is observable.
        logger.warn('coach.notifications.unread_polling_refresh', { err });
      }
    };
    refresh();
    // The spaces home came to the front or was pulled (readUnreadAgain); two within a second are one read.
    const again = () => {
      if (Math.abs(Date.now() - wanted) < 1000) return;
      wanted = Date.now();
      refresh();
    };
    onUnreadWanted.add(again);
    const id = setInterval(refresh, 30000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      mounted = false;
      onUnreadWanted.delete(again);
      clearInterval(id);
      sub.remove();
    };
  }, [blocked]);
  return total;
}

export default function CoachNavigator() {
  const { semanticColors: sc } = useTheme();
  const insets = useSafeAreaInsets();
  const unreadCount = useCoachUnreadPolling();
  const unreadBadge = unreadCount ? (unreadCount > 99 ? '99+' : unreadCount) : undefined;
  // P0-1: TeamStack must only mount for head coaches. Sub-coaches who land
  // on team-management surfaces hit `/sub-coaches` 403s the screen treats as
  // a permanent retry-error — a feature they don't own. The hook fails
  // closed (returns 'unknown' until a positive head-coach signal), so the
  // tab disappears for sub-coaches and during the initial resolution
  // window.
  // AUDIT-16-125: the members route lists every coach as the head coach of
  // their own roster, so role alone put a Team tab in front of every coach,
  // where it could only show the plan gate. The tab now mounts only for a
  // head coach (useCoachRoleType contract) whose roster already has a sub-coach.
  const teamStatus = useCoachTeamStatus();
  // Team Mode stays hidden for launch even when an old roster still exists.
  const showTeamTab = featureFlags.teamMode &&
    teamStatus.role === 'head_coach' && teamStatus.hasSubCoaches;
  // COACHLAND (owner 10-15 "coaches land on overview/home page"): with the six
  // tabs every coach opens on Overview; off, real coaches open on Clients. This
  // is the one place the coach's first screen is picked (coachLanding.ts, which
  // also places the push ask): nothing saves navigation state or the last tab,
  // and RootNavigator mounts this navigator afresh on cold start, sign-in and account switch.
  const tabsV2 = featureFlags.coachTabsV2;
  const homeTabLabel = tabsV2 && featureFlags.coachHomeV11 ? 'Home' : 'Overview';
  const initialTab = coachLandingTab();
  const programsLabel = featureFlags.mwbPrograms || tabsV2 ? 'Programs' : 'Templates';
  const clientsTab = (
    <Tab.Screen
      name="ClientsStack"
      component={ClientsStackNavigator}
      options={{
        title: 'Clients',
        tabBarAccessibilityLabel: 'Clients',
        // COACHTABS-CLIENTS-ROOT: Clients opens with the app even when the coach lands on another tab, so a
        // jump into a Clients screen (a chat, Invite codes, a push) opens on top of the client list.
        lazy: false,
        tabBarIcon: ({ color, size }) => (
          <Ionicons name="people-outline" size={size} color={color} />
        ),
      }}
    />
  );
  return (
    <FirstPaymentWowHost>
    <UnreadNoticesProvider>
    <CoachTeamEntryContext.Provider value={tabsV2 && showTeamTab}>
    <CoachUnread.Provider value={unreadCount}>
    <Tab.Navigator
      initialRouteName={initialTab}
      // COACHTABS: Back from Settings, Community or Team returns to the tab the coach came from.
      backBehavior={tabsV2 ? 'history' : undefined}
      tabBar={tabsV2 ? EntryTabBar : undefined}
      screenOptions={({ route, navigation }) => ({
        headerShown: false,
        ...(entryTabOf(route.name) ? { tabBarItemStyle: { display: 'none' as const } } : {}),
        // REDO-COACH-133 (QA-COACH-128): the coach bar wears the client
        // chrome — bone page colour, one hairline, outline glyphs, 11 pt Inter
        // labels (medium when focused) and a selection haptic. Tabs, order and
        // routes are unchanged.
        tabBarActiveTintColor: sc.accentText,
        tabBarInactiveTintColor: sc.textMuted,
        // A fitted label bypasses bottom-tabs' iOS string-label position.
        // Keep the native tab role and the library's original position wording.
        tabBarButton: Platform.OS === 'web' ? undefined : (props) => {
          // COACHTABS: count only the tabs on the bar, not the entry routes.
          const routes = navigation.getState().routes.filter((tab) => !entryTabOf(tab.name));
          return (
            <Pressable
              {...props}
              ref={props.ref as React.Ref<View>}
              role="tab"
              accessibilityRole="tab"
              aria-label={Platform.OS === 'ios'
                ? `${props['aria-label']}, tab, ${routes.findIndex(tab => tab.key === route.key) + 1} of ${routes.length}`
                : props['aria-label']}
            />
          );
        },
        tabBarLabel: ({ focused, color, children }) => (
          <FitText
            room={(w) => w / navigation.getState().routes.filter((tab) => !entryTabOf(tab.name)).length}
            // COACHTABS (K4): six labels fit at 360 pt when they grow to at most 110%.
            maxFontSizeMultiplier={tabsV2 ? 1.1 : 1.3}
            style={[
              focused ? typography.tabLabelActive : typography.tabLabel,
              { color, marginHorizontal: -TAB_BUTTON_PADDING, alignSelf: 'stretch', textAlign: 'center' },
            ]}
          >
            {children}
          </FitText>
        ),
        tabBarStyle: [{
          backgroundColor: sc.bgPrimary,
          borderTopColor: sc.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          paddingBottom: 4 + insets.bottom,
          paddingTop: 4,
          height: 60 + insets.bottom,
        }, chatHidesTabBar(route, navigation) && { display: 'none' }], // COACH-CHAT-BOX-M: a client's chat is the whole screen
      })}
      screenListeners={({ navigation, route }) => ({
        tabPress: () => {
          HapticService.selection();
          // CHAT-COMMUNITY-M: the Messages tab's own listener opens Community; no jump back to the Messages list here.
          if (route.name === 'Messages' && chatOpensSpaces()) return;
          // COACHTABS: the selected tab under an open entry route goes back to itself.
          const { routes, index } = navigation.getState();
          if (entryTabOf(routes[index].name) === route.name) {
            navigation.dispatch(CommonActions.navigate(route.name, route.params));
          }
        },
      })}
    >
      {/* Phase 8: Command Center is the new home tab. */}
      <Tab.Screen
        name="CommandCenter"
        component={CommandCenterScreen}
        options={{
          // #161-11 (spec #688 6295886580): with the new coach Home the first tab is "Home".
          title: homeTabLabel,
          tabBarAccessibilityLabel: homeTabLabel,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="grid-outline" size={size} color={color} />
          ),
        }}
      />
      {!tabsV2 && clientsTab}
      {/* S-MWB — EXPO_PUBLIC_FF_MWB_PROGRAMS: the Programs library (build once,
          assign to many, add to packages) replaces the hard-coded Templates
          tab. The route name stays "Templates" so existing links keep working.
          WORKOUT-OLD-DELETE-M: the tab always mounts the Programs library. With
          this switch and coach tabs v2 both off its label still reads "Templates"
          (programsLabel above) until TRAIN-ONLY-M removes the switch. */}
      <Tab.Screen
        name="Templates"
        component={ProgramsStackNavigator}
        options={{
          title: programsLabel,
          tabBarAccessibilityLabel: programsLabel,
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name={programsLabel === 'Programs' ? 'barbell-outline' : 'document-text-outline'}
              size={size}
              color={color}
            />
          ),
        }}
      />
      {/* COACHTABS (owner 10-15): Money is today's Money page as a tab root; Calendar is today's booking screens. */}
      {tabsV2 && (
        <Tab.Screen
          name="MoneyStack"
          component={MoneyStackNavigator}
          options={{
            title: 'Money',
            tabBarAccessibilityLabel: 'Money',
            tabBarIcon: ({ color, size }) => <Ionicons name="logo-usd" size={size} color={color} />,
          }}
        />
      )}
      {tabsV2 && (
        <Tab.Screen
          name="CalendarStack"
          component={CalendarStackNavigator}
          options={{
            title: 'Calendar',
            tabBarAccessibilityLabel: 'Calendar',
            tabBarIcon: ({ color, size }) => <Ionicons name="calendar-outline" size={size} color={color} />,
          }}
        />
      )}
      <Tab.Screen
        name="Messages"
        component={tabsV2 ? MessagesStackNavigator : MessagesScreen}
        // CHAT-COMMUNITY-M (#ALM-E146: "the main page of the slack system - NOT any other chat pages"): a tap, a second one
        // too, lands on the spaces home, whatever page was left open in Community, and on its spaces, whichever half was
        // (onMessagesTap). The pop is dispatched to that stack, so a page that holds its Back (New space's
        // usePreventRemove) is still asked; a nested navigate would skip it.
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            if (!chatOpensSpaces()) return;
            e.preventDefault();
            navigation.navigate('CommunityStack');
            const community = navigation.getState().routes.find((r) => r.name === 'CommunityStack')?.state;
            if (community?.key && community.routes.length > 1) {
              navigation.dispatch({ ...StackActions.popToTop(), target: community.key });
            }
            onMessagesTap.forEach((showSpaces) => showSpaces());
          },
        })}
        options={{
          tabBarAccessibilityLabel: unreadBadge !== undefined
            ? `Messages, ${unreadBadge}`
            : 'Messages',
          tabBarBadge: unreadBadge,
          // Quiet forest count instead of the default red dot (no status hue).
          tabBarBadgeStyle: {
            backgroundColor: sc.accent,
            color: sc.textOnAccent,
            fontFamily: 'Inter_500Medium',
            fontSize: 11,
          },
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="chatbubble-outline" size={size} color={color} />
          ),
        }}
      />
      {tabsV2 && clientsTab}
      {/* P0-1 + Phase 11 / Track 7 — Team tab. No coach plan gate
          (owner TM-P1); role gate enforced here: sub-coaches and unresolved
          sessions never see the tab. */}
      {showTeamTab && (
        <Tab.Screen
          name="TeamStack"
          component={TeamStackNavigator}
          options={{
            title: 'Team',
            tabBarAccessibilityLabel: 'Team',
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="briefcase-outline" size={size} color={color} />
            ),
          }}
        />
      )}
      {/* Community v1-6 — coach community tab. Registered ONLY when the
          feature flag is true; when OFF the tab is absent and none of the
          CoachCommunity routes register (the flag-OFF deep-link test asserts
          this). The coach lands on the existing home as today. */}
      {featureFlags.coachCommunity && (
        <Tab.Screen
          name="CommunityStack"
          component={CoachCommunityNavigator}
          options={({ route }) => ({
            title: 'Community',
            tabBarAccessibilityLabel: 'Community',
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="people-circle-outline" size={size} color={color} />
            ),
            // FIN-871R6 (m#879 Opus B2 / Sol B879-2): the space chat is full screen (GOAL 05b), as on the member side;
            // the bar steps aside so the composer sits at the bottom edge (EntryTabBar reads the open route's style).
            // COACH-EDIT-LAYOUT-M (#ALM-E202): and in a thread and on the forms; Home, Direct messages, Inbox and Events keep it.
            ...([
              'CommunitySpaceChat', 'CommunitySpaceThread', 'CoachAnnounce', 'CoachCommunityNewSpace', 'CoachCommunityEditLayout',
              'CoachCommunityCohortDetail', 'CoachSpacePosting', 'CoachSpaceAccess', 'CoachCommunityModeration', 'CoachCommunitySearch',
              'CoachChallengeEdit',
            ].includes(getFocusedRouteNameFromRoute(route) ?? '') ? { tabBarStyle: { display: 'none' as const } } : {}),
          })}
        />
      )}
      <Tab.Screen
        name="SettingsStack"
        component={SettingsStackNavigator}
        options={({ route }) => ({
          title: 'Settings',
          tabBarAccessibilityLabel: 'Settings',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="settings-outline" size={size} color={color} />
          ),
          // BRIEFA: Concept A's brief is full screen; the tab bar steps aside while it is open.
          ...(featureFlags.coachBrief && featureFlags.coachBriefGate && getFocusedRouteNameFromRoute(route) === 'CoachBrief'
            ? { tabBarStyle: { display: 'none' as const } }
            : {}),
        })}
      />
    </Tab.Navigator>
    </CoachUnread.Provider>
    </CoachTeamEntryContext.Provider>
    </UnreadNoticesProvider>
    </FirstPaymentWowHost>
  );
}

const styles = StyleSheet.create({
  headerPair: { flexDirection: 'row' },
  headerGear: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellButton: {
    // 44 pt target; the glyph stays where it was (12 + 8 = 16 + 4).
    marginRight: 12,
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBesideGear: { marginRight: 0 },
  bellWrap: {
    position: 'relative',
    // A row: in a column the phone gives the count no more room than these 28 pt, and "99+" loses its end.
    flexDirection: 'row',
    width: 28,
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
