/**
 * ClientNavigator — Wave 3: 4-tab bar, icons-only, hairline divider.
 *
 * Tabs: Home / Train (Workout) / Coach (Log+Plan) / Profile (More)
 * - `tabBarShowLabel: false` — no labels
 * - Hairline 0.5px top divider (stone color)
 * - Height 64, bone background
 * - Ionicons outline, size 24, no badges
 *
 * Nav structure preserved: all existing screen names remain valid.
 *
 * Phase 7B: TimelineScreen added to MoreStackNavigator as 'Timeline'.
 * Accessible from MoreScreen; no new tab added (avoids 5-tab crowding).
 * Phase 7C: LeaderboardScreen + LeaderboardSettingsScreen added to MoreStack.
 * Bloodwork: BloodworkEntryScreen added to MoreStack (flag OFF by default).
 * Wave 11: ClientPathCopilotScreen added to MoreStack.
 * Phase 11 Track 9: SupportInboxScreen added to MoreStack (Crisp support inbox).
 * Sessions: SessionsUpcoming, SessionRequest, SessionPrepare added to MoreStack.
 * Phase 9: Bell icon in HomeStack header routes to NotificationCenter.
 *   NotificationCenter and NotificationPreferences added to HomeStackParamList.
 */
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { StyleSheet } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import HomeScreen from '../screens/client/HomeScreen';
import FirstDaysScreen from '../screens/client/first-days/FirstDaysScreen';
import FirstDaysScanScreen, { type FirstDaysScanParams } from '../screens/client/first-days/FirstDaysScanScreen';
import PackageWordsScreen, { type PackageWordsParams } from '../screens/client/first-days/PackageWordsScreen';
import HouseCoachScreen from '../screens/client/HouseCoachScreen';
import HouseCoachConfirmScreen from '../screens/client/HouseCoachConfirmScreen';
import HousePackageScreen from '../screens/client/HousePackageScreen';
import type { HousePackage, RenewalCoach } from '../lib/planRenewal';
import HabitsScreen from '../screens/client/HabitsScreen';
import LogScreen from '../screens/client/LogScreen';
import RecipeDetailScreen from '../screens/client/RecipeDetailScreen';
import PlanMealScreen from '../screens/client/mealplan/PlanMealScreen';
import ShopTabs from '../screens/client/ShopTabs';
import PrepGuideScreen from '../screens/client/PrepGuideScreen';
import ProgressScreen from '../screens/client/ProgressScreen';
import FastingScreen from '../screens/client/FastingScreen';
import ProfileScreen from '../screens/client/ProfileScreen';
import EditProfileScreen from '../screens/client/EditProfileScreen';
import SettingsScreen from '../screens/client/SettingsScreen';
import DeleteAccountScreen from '../screens/settings/DeleteAccountScreen';
import RomanAiConsentScreen from '../screens/settings/RomanAiConsentScreen';
import CoachSharingScreen from '../screens/settings/CoachSharingScreen';
import RomanConversationsScreen, { type RomanConversationParams } from '../screens/settings/RomanConversationsScreen';
import RomanConversationScreen from '../screens/settings/RomanConversationScreen';
import ReportScreen from '../screens/client/ReportScreen';
import WidgetsScreen from '../screens/client/WidgetsScreen';
import WorkoutScreen from '../screens/client/WorkoutScreen';
import ActiveWorkoutScreen from '../screens/client/ActiveWorkoutScreen';
import type { RouteParams as ActiveWorkoutRoutes } from '../screens/client/active-workout/types';
import { workoutLeaveGuard } from './workoutLeaveGuard';
import { chatHidesTabBar } from './chatTabBar';
import { summaryHidesTabBar } from './workoutSummaryTabBar';
import WorkoutHistoryEditScreen from '../screens/client/WorkoutHistoryEditScreen';
import OwnWorkoutScreen from '../screens/client/own/OwnWorkoutScreen';
import type { Past, SavedOwn } from '../utils/own/ownWorkout';
import RoutineBuilderScreen from '../screens/client/RoutineBuilderScreen';
// Mux video + exercise library v1 (feat/video-library-v1-mobile).
// Library lists from /exercise-catalog; Detail mints a signed Mux HLS URL.
import ExerciseLibraryScreen from '../screens/client/ExerciseLibraryScreen';
import ExerciseDetailScreen from '../screens/client/ExerciseDetailScreen';
import NotificationsScreen from '../screens/client/NotificationsScreen';
import MessagesScreen from '../screens/client/MessagesScreen';
import LearnScreen from '../screens/client/learn/LearnScreen';
import LearnLessonScreen from '../screens/client/learn/LearnLessonScreen';
import LearnGuidelinesScreen from '../screens/client/learn/LearnGuidelinesScreen';
import CourseHomeScreen from '../screens/client/learn/CourseHomeScreen';
import CourseWeekScreen from '../screens/client/learn/CourseWeekScreen';
import CourseCompleteScreen from '../screens/client/learn/CourseCompleteScreen';
import CourseLessonScreen from '../screens/client/learn/CourseLessonScreen';
import CommunityScreen from '../screens/client/CommunityScreen';
import CommunitySafetyScreen from '../screens/community/CommunitySafetyScreen';
import MoreScreen from '../screens/client/MoreScreen';
import YouScreen from '../screens/client/YouScreen';
import TrustCenterScreen from '../screens/TrustCenterScreen';
import MembershipScreen from '../screens/client/MembershipScreen';
// Phase 7B — Transformation Timeline
import TimelineScreen from '../screens/client/TimelineScreen';
import TimelinePage from '../screens/client/timeline/TimelinePage';
// Phase 7C — Peer Leaderboard
import LeaderboardScreen from '../screens/client/LeaderboardScreen';
import LeaderboardSettingsScreen from '../screens/client/LeaderboardSettingsScreen';
// Bloodwork — client-entered labs (flag OFF by default)
import BloodworkEntryScreen from '../screens/client/BloodworkEntryScreen';
// Wave 11 — runtime scaffolding (flag-gated; the screen registrations below
// only mount when the matching feature flag is explicitly true so the stub
// "Coming soon" surfaces never reach production).
import ClientPathCopilotScreen from '../screens/client/ClientPathCopilotScreen';
import RomanChatScreen from '../screens/roman/RomanChatScreen';
import { featureFlags } from '../config/featureFlags';
import { HapticService } from '../ui/haptics/haptics.service';
import { FitText } from '../ui/text/FitText';
// Phase 11 — Share Card
import ShareCardScreen from '../screens/share/ShareCardScreen';
import type { ShareCardMilestone } from '../screens/share/ShareCardScreen';
// Phase 11 — Notification Preferences (category-level: settings/)
import NotificationCategoryPreferencesScreen from '../screens/settings/NotificationPreferencesScreen';
// Phase 11 Track 9 — Support Inbox (Crisp)
import SupportInboxScreen from '../screens/support/SupportInboxScreen';
// Sprint B-2 — client surfaces from PR #130 wired here.
import ClientMacrosScreen from '../screens/client/ClientMacrosScreen';
// Payments — checkout surface for a coach's package share link.
import PackageCheckoutScreen from '../screens/client/PackageCheckoutScreen';
import ClientDailyMealPlanScreen from '../screens/client/ClientDailyMealPlanScreen';
import FoodWeekScreen from '../screens/client/foodweek/FoodWeekScreen';
import KitchenScreen from '../screens/client/kitchen/KitchenScreen';
import BuiltMealScreen from '../screens/client/builtmeal/BuiltMealScreen';
import type { BuiltMeal } from '../lib/builtMeal/types';
import type { MealType } from '../types';
import type { PlanLink } from '../utils/log/planLink';
import ClientWorkoutViewerScreen from '../screens/client/ClientWorkoutViewerScreen';
import YourWeeksScreen from '../screens/client/workouts/YourWeeksScreen';
import WorkoutAssignmentDetailScreen from '../screens/client/WorkoutAssignmentDetailScreen';
// Phase 9 — Notification center
import NotificationCenterScreen from '../screens/notifications/NotificationCenterScreen';
import NotificationPreferencesScreen from '../screens/notifications/NotificationPreferencesScreen';
// Phase 10 — GDPR Article 20 data portability
import DataExportScreen from '../screens/settings/DataExportScreen';
// Payments — client-facing packages + checkout return (backend PR #215).
import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import UpdateCardScreen from '../entitlements/dunning/UpdateCardScreen';
import CheckoutReturnScreen from '../screens/client/CheckoutReturnScreen';
// PR-13 — buyer-facing Deliverables timeline (drip engine consumer surface,
// master plan §3 ScheduledDrop rows).
import DeliverablesScreen from '../screens/client/DeliverablesScreen';
// PR-15B — post-purchase "here's what you just got" unpack moment.
// Reachable only from CheckoutReturnScreen on a successful confirm; the
// Deliverables screen above remains the persistent surface.
import PurchaseUnpackScreen from '../screens/client/PurchaseUnpackScreen';
// iMessage-grade DM rebuild — Apple App Review 1.2 compliance: ContactView for
// the "tap the contact" surface, BlockedUsersScreen for Settings undo. Both
// are reachable from the Messages thread and from the Settings hub.
import ContactView from '../screens/messaging/ContactView';
import BlockedUsersScreen from '../screens/settings/BlockedUsersScreen';
import AddCoachCodeScreen from '../screens/client/settings/AddCoachCodeScreen';
// PR-HK-1-mobile — Wearable Connections Hub (manage health data sources).
// Additive registration only; mounts under MoreStack at AppTabs/Settings/Connections.
import ConnectionsScreen from '../screens/client/wearables/ConnectionsScreen';
import WearablesShell from '../screens/client/wearables/WearablesShell';
import MetricDetailScreen from '../screens/client/wearables/MetricDetailScreen';
import type { WearableMetricBucket, WearableMetricType } from '../api/wearablesSamplesApi';
import { colors, lightTokens, typography } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
// v1-5 Community client tab. The whole stack + tab are gated behind
// featureFlags.communityTab (default OFF). When the flag is OFF the tab is not
// rendered and the deep-link route is not registered (see CommunityTabBarIcon
// and the flag-gated <Tab.Screen> below).
// PUBLIC-SPACE-JOIN-M: the tab mounts CommunityTabRoot under this name (its line below stays as it was):
// ./CommunityNavigator as before, or a client with no coach's public spaces.
import CommunityNavigator from '../components/community/public/CommunityTabRoot';
import { useCommunityBadge } from '../hooks/useCommunity';
import { useCurrentUser } from '../hooks/useCurrentUser';
import UnreadBadge from '../components/community/UnreadBadge';
// Defense-in-depth client paywall (Option B): paid screens are wrapped so
// the entitlement gate runs before the screen body. Server-side
// ClientEntitlementGuard remains canonical (Rule 20).
import { withProtectedScreen } from '../entitlements/withProtectedScreen';
import { backBarLayout } from '../components/EdgeMasthead';
import { withCommunityTerms } from '../components/community/CommunityTermsGate';
// Roman's tips on the six pages; a pass-through unless featureFlags.clientTutorial is on.
import TourHost from '../components/tour/TourHost';
import { useAiWithdrawalDrain } from '../hooks/useAiWithdrawalDrain';
import { useMessageOutboxDrain } from '../hooks/useMessageOutbox';
import { useServerCoachRefresh } from '../hooks/useServerCoachRefresh';
// S-SCHED — client Calendar tab (featureFlags.clientCalendar, default OFF).
import CalendarHomeScreen from '../screens/client/calendar/CalendarHomeScreen';
import CalendarWeekScreen from '../screens/client/calendar/CalendarWeekScreen';
import CalendarBookScreen from '../screens/client/calendar/CalendarBookScreen';
import CalendarSessionScreen from '../screens/client/calendar/CalendarSessionScreen';
import type { CalendarStackParamList } from './calendarRoutes';
import PageInTwoTabs from './PageInTwoTabs';
import JoinPackageHost from '../components/join/JoinPackageHost';
import type { WinType } from '../services/firstWinApi';

interface Day1SaveProps {
  onDay1Saved?: (winType: WinType) => void;
  day1NoteVisible?: boolean;
}

// B22/B24 (b#888) and B1 (owner ruling 10-08 23:5x, m#650): logging,
// workouts, routines, habits, plans, fasting, macros and Roman guidance call
// routes marked @OpenToCoachlessClient() server-side. They are the client's own basic
// functions, so these screens are open to every client, coachless or coached,
// with a free package, no package or a lapsed plan (OWN). Roman itself is
// locked for a client with no coach inside the screen (owner 2026-10-09).
const OWN = { openToCoachless: true } as const;
const ProtectedWorkoutScreen = withProtectedScreen(WorkoutScreen, OWN);
const ProtectedActiveWorkoutScreen = withProtectedScreen(ActiveWorkoutScreen, OWN);
const ProtectedWorkoutHistoryEditScreen = withProtectedScreen(WorkoutHistoryEditScreen, OWN);
const ProtectedOwnWorkoutScreen = withProtectedScreen(OwnWorkoutScreen, OWN);
const ProtectedClientWorkoutViewerScreen = withProtectedScreen(ClientWorkoutViewerScreen, OWN);
const ProtectedYourWeeksScreen = withProtectedScreen(YourWeeksScreen, OWN);
const ProtectedWorkoutAssignmentDetailScreen = withProtectedScreen(WorkoutAssignmentDetailScreen, OWN);
const ProtectedClientDailyMealPlanScreen = withProtectedScreen(ClientDailyMealPlanScreen, OWN);
const ProtectedFoodWeekScreen = withProtectedScreen(FoodWeekScreen, OWN);
const ProtectedKitchenScreen = withProtectedScreen(KitchenScreen, OWN);
const ProtectedBuiltMealScreen = withProtectedScreen(BuiltMealScreen, OWN);
const ProtectedFastingScreen = withProtectedScreen(FastingScreen, OWN);
const ProtectedLogScreen = withProtectedScreen(LogScreen, OWN);
const ProtectedClientMacrosScreen = withProtectedScreen(ClientMacrosScreen, OWN);
const ProtectedHabitsScreen = withProtectedScreen(HabitsScreen, OWN);
const ProtectedRoutineBuilderScreen = withProtectedScreen(RoutineBuilderScreen, OWN);
// Apple 1.2 (B-IOSREV-2): the wins feed is community content, so it sits
// behind the one-time community terms agreement too. Not OWN: community
// feed, wins and leaderboard still need a package server-side.
const ProtectedCommunityScreen = withProtectedScreen(withCommunityTerms(CommunityScreen));
// Messages is deliberately NOT wrapped (audit #304 B1). Basic text DM with
// the assigned coach is free server-side (client-messaging.controller.ts:
// GET/POST /messages, /messages/read, /messages/unread-count carry no
// ClientEntitlementGuard; only voice-upload is paid and still 402s into the
// paywall). It is also the one action the iOS coach-managed gate offers, so
// gating it here would trap an unentitled client in a loop.
// Scheduling endpoints sit behind ClientEntitlementGuard server-side, so the
// Calendar screens take the same client-side gate as the booking screens.
const ProtectedCalendarHomeScreen = withProtectedScreen(CalendarHomeScreen);
const ProtectedCalendarBookScreen = withProtectedScreen(CalendarBookScreen);
const ProtectedCalendarSessionScreen = withProtectedScreen(CalendarSessionScreen);
// PLAN-SWAPS-M: the plan meal page, OWN as the meal plan page
const ProtectedPlanMealScreen = withProtectedScreen(PlanMealScreen, OWN);
/** Side padding @react-navigation/bottom-tabs puts on each tab button (BottomTabItem tabVerticalUiKit). */
const TAB_BUTTON_PADDING = 5;
/**
 * ROMAN-CHAT (the owner's Samsung, 01-01): in six equal tabs "Community" had 5 points to the edge of a phone 412 wide, and
 * none with the letters a little larger. A long word has a wider tab; the letters keep their size.
 */
const TAB_SHARE: Record<string, number> = { CalendarTab: 1.15, MoreTab: 0.85, CommunityTab: 1.6 };
const TAB_SHARES = 6.6; // of all six; with one switched off the others only have more
const tabShare = (route: string) => TAB_SHARE[route] ?? 1;
// ─── Param lists ──────────────────────────────────────────────────────────────

export type HomeStackParamList = {
  HomeMain: undefined;
  /** THIRTY-DAYS: the first 30 days of a package, counted; the numbers of a scan; what the package says. */
  FirstDays: undefined;
  FirstDaysScan: FirstDaysScanParams['FirstDaysScan'];
  PackageWords: PackageWordsParams['PackageWords'];
  /** RENEWAL-M H1: the house coach's page, from the renewal pop-up or the Home banner. */
  HouseCoach: { coach: RenewalCoach };
  HouseCoachConfirm: { coach: RenewalCoach; from: RenewalCoach | null };
  HousePackage: { coach: RenewalCoach; pkg: HousePackage };
  /** ask: the message of a package that asked for this check-in (CHECKIN-BUTTON-M). */
  Habits: { initialTab?: 'habits' | 'checkin'; ask?: string } | undefined;
  /** Legacy stub — kept for backward-compat; routes resolve to NotificationCenter. */
  Notifications: undefined;
  Messages: { openCoachCode?: boolean } | undefined;
  /** Phase 9 — Global notification center. */
  NotificationCenter: undefined;
  /** Phase 9 — Notification preferences. */
  NotificationPreferences: undefined;
  /** Coach contact card opened from the client Messages thread header. */
  ContactView: MoreStackParamList['ContactView'];
  /** #HEALTH-PAGES: the same Health page (and its two inner routes), opened from the rings Home. */
  Health: MoreStackParamList['Health'];
  WearableMetricDetail: MoreStackParamList['WearableMetricDetail'];
  Connections: MoreStackParamList['Connections'];
  /** BACK-TO-ORIGIN-M: pages of You that Home opens in its own stack, so Back leads to Home. */
} & Pick<MoreStackParamList, 'WorkoutAssignmentDetail' | 'Progress' | 'Timeline' | 'Report' | 'ShareCard' | 'Fast' | 'RomanChat' | 'RomanConversations' | 'RomanConversation'>;

// Wave 3: 4 tabs — Home / Train / Coach / Profile
export type ClientTabParamList = {
  Home:       undefined;
  WorkoutTab: undefined;  // Train
  Log:        { screen?: keyof FoodStackParamList; params?: object; initial?: boolean; pop?: boolean } | undefined;  // Food
  MoreTab:    undefined;  // Profile / More
  // S-SCHED — only mounted when featureFlags.clientCalendar is true.
  CalendarTab: { screen?: keyof CalendarStackParamList; params?: object } | undefined;
  // v1-5 Community tab — only mounted when featureFlags.communityTab is true.
  CommunityTab: undefined;
};

export type WorkoutStackParamList = {
  /**
   * `justCompletedId` is a one-shot signal set ONLY when ActiveWorkoutScreen
   * returns here after a real finish-workout save succeeds. It is the DURABLE
   * server id of the workout that was just saved (the same id used to sync the
   * session), NOT a transient boolean. WorkoutScreen reads it once to render
   * Roman's §2.8 "Workout complete" line, records that this specific id has been
   * consumed in AsyncStorage, then clears the param. Keying the one-shot on the
   * concrete workout id (rather than a boolean) means a re-delivered or
   * duplicated navigation — e.g. a remount, a back-then-forward, or a param that
   * survives a fast refresh — cannot re-trigger the celebration for a workout
   * that was already acknowledged, and a genuinely new workout (a new id) is
   * always honoured (P1-C-01).
   */
  WorkoutMain: { justCompletedId?: string } | undefined;
  /** The logger's own params (routine, assignmentId, MISSED-DAY-LOG-M logDay), so a misspelt key fails tsc. */
  ActiveWorkout: ActiveWorkoutRoutes['ActiveWorkout'];
  WorkoutHistoryEdit: { workout: string };
  /** OWN-WORKOUT-M. `live`: it goes on now, else it is written down later; `open`: a saved one, on its page. */
  OwnWorkout: { live: boolean; past?: Past[]; open?: SavedOwn };
  RoutineBuilder: { routineId?: string } | undefined;
  CoachGuidelines: undefined;
  /**
   * Mux video + exercise library v1.
   * Library is a regular push; Detail is registered with a modal
   * presentation so it can be presented either from the library
   * (push-feel via the stack's default) or from in-workout (modal).
   */
  ExerciseLibrary: undefined;
  ExerciseDetail: { idOrSlug: string };
  /** LEARN-M5 (flag learnCourses): the course home from Train's banner, one open week, one lesson. */
  Course: { id: string };
  CourseWeek: { id: string; week: string };
  CourseLesson: { id: string; lesson: string };
  CourseComplete: { id: string };
  /** BACK-TO-ORIGIN-M: the workout's page, the plans and the coach's chat with the check-in it opens, over Train, so Back leads to Train. */
} & Pick<MoreStackParamList, 'WorkoutAssignmentDetail' | 'ClientWorkoutViewer' | 'YourWeeks' | 'Messages' | 'ContactView' | 'Habits'>;

// MoreStack: all non-tab screens live here. Screen names preserved.
// Phase 7B: Timeline added.
// Phase 7C: Leaderboard + LeaderboardSettings added.
// Bloodwork: BloodworkEntry added (flag OFF by default).
// Wave 11: Copilot added (flag-gated).
export type MoreStackParamList = {
  MoreIndex:   undefined;
  Recipes:     undefined;
  RecipeDetail: { recipeId: string };
  PlanMeal: { date: string; slotId: string };
  Fast:        undefined;
  Community:   undefined;
  // B-314-4: Community safety opens from member wins even when the
  // flag-gated Community tab (which has its own CommunitySafety route) is off.
  CommunitySafety: undefined;
  /** logWeightAt: the Timeline's empty state opens the Log weight sheet (tap time, so each tap opens it). */
  Progress:    { logWeightAt?: number } | undefined;
  ProfileMain: undefined;
  EditProfile: undefined;
  Settings:    undefined;
  // Decision 133-14: a client without a coach adds a code from Settings.
  AddCoachCode: undefined;
  Widgets:     undefined;
  Report:      undefined;
  Learn:       undefined;
  /** LEARN-A (flag learnHub): one lesson, and the guidelines page opened from Learn's Read all. */
  LearnLesson: { id: string };
  CoachGuidelines: undefined;
  GroceryList: undefined;
  PrepGuide:   undefined;
  TrustCenter: undefined;
  DeleteAccount: undefined;
  /** D2: Settings > Privacy > Roman and AI (box 2 allow / withdraw). */
  RomanAiConsent: undefined;
  /** B-SHARE-127: Settings > Privacy > Coach sharing (read-only: what the coach sees). */
  CoachSharing: undefined;
  /** Your conversations with Roman: list, open, delete (backend #635). Not behind the Roman chat flag. */
  RomanConversations: undefined;
  RomanConversation: RomanConversationParams;
  Membership:  undefined;
  /** Phase 7B — Transformation Timeline */
  Timeline:    undefined;
  /** Phase 7C — Peer Leaderboard (opt-in) */
  Leaderboard:         undefined;
  LeaderboardSettings: { at?: 'what-counts' } | undefined;
  /** Bloodwork — client-entered labs (flag OFF by default) */
  Bloodwork:   undefined;
  /** Wave 11 — gated routes; screens render a preview-only empty state when flag is OFF. */
  Copilot:           undefined;
  /** Roman P1 chat — client surface. Registered ONLY behind featureFlags.romanChat (default OFF). */
  RomanChat:         undefined;
  /** Phase 11 — Share Card. Entry point: milestone/streak detection adds a Share button. */
  ShareCard: { milestone: ShareCardMilestone };
  /** Phase 11 — Notification category preferences. Entry: Settings > Notifications > Categories. */
  NotificationPreferences: undefined;
  /** Full notification settings (Mute all) opened from client Settings. */
  NotificationSettings: undefined;
  /** Phase 11 Track 9 — Crisp support inbox. */
  SupportInbox:      undefined;
  /** Sprint B-2 — client-facing read surfaces over Sprint B v2 backend. */
  ClientMacros:        undefined;
  /** KITCHEN-WEEK-M: the food week page (C2 Style C C_week), from You > Food this week. */
  FoodWeek: undefined;
  /** KITCHEN-M: the Kitchen page, in Food's stack (RECIPES-FOOD-M). */
  Kitchen: undefined;
  /** `assignmentId`: a delivered meal plan (Deliverables); `date`: a day. */
  ClientDailyMealPlan: { date?: string; assignmentId?: string } | undefined;
  /** REFINE-987R3: `week`, a Monday, from a Your weeks row (that week's workouts); none, the default window. */
  ClientWorkoutViewer: { week?: string } | undefined;
  /** REFINE-987R3: the program a week at a time, from Your workouts' Full program. */
  YourWeeks: undefined;
  WorkoutAssignmentDetail: { assignmentId: string };
  /** Phase 10 — GDPR Article 20 data portability */
  DataExport: undefined;
  /** Payments — client-facing packages list (backend PR #215). */
  ClientPackages: undefined;
  /** OR-110-2 native card update; `autostart` opens the card form on arrival. */
  UpdateCard: { autostart?: boolean } | undefined;
  /**
   * PR-13 — buyer-facing Deliverables timeline for one ClientPurchase.
   * Renders the buyer's ScheduledDrops (delivered + upcoming) and routes
   * delivered taps to the existing per-asset_type viewer.
   *
   * `purchaseId` is required; `packageName` is optional and used purely
   * for the screen header so the caller does not have to refetch a label
   * it already has.
   */
  Deliverables: { purchaseId: string; packageName?: string };
  /**
   * PR-15B — post-checkout "what you just got + what's coming" unpack
   * screen. Navigated from `CheckoutReturnScreen` on a successful
   * confirm when the deliverables flag is enabled and a purchase id is
   * available.
   */
  PurchaseUnpack: { purchaseId: string; packageName?: string };
  /**
   * Payments — Stripe Checkout return.
   *   outcome: 'success' | 'cancel'
   *   session_id: present when outcome === 'success' (Stripe template token).
   */
  CheckoutReturn: { outcome?: 'success' | 'cancel'; session_id?: string };
  /** BACK-TO-ORIGIN-M: the chat with the coach, over You. */
  Messages: HomeStackParamList['Messages'];
  /** BACK-TO-ORIGIN-M-2: Habits and check-in and the exercise library, opened by their rows in You. */
  Habits: HomeStackParamList['Habits'];
  ExerciseLibrary: WorkoutStackParamList['ExerciseLibrary'];
  ExerciseDetail: WorkoutStackParamList['ExerciseDetail'];
  /** iMessage-grade DM — Apple 1.2 compliance contact details surface. */
  ContactView: {
    contactId: string;
    displayName: string;
    role?: 'coach' | 'client' | 'student' | 'other';
    avatarUrl?: string | null;
  };
  /** iMessage-grade DM — manage blocked users from Settings. */
  BlockedUsers: undefined;
  /** Client-facing checkout for a coach's package share link. */
  PackageCheckout: { shareToken: string };
  /**
   * PR-HK-1-mobile — Wearable Connections Hub (manage health data sources).
   * A6: a cloud tracker's return link may carry a single-use ticket.
   */
  Connections: { ticket?: string; provider?: string; status?: string } | undefined;
  /** PR-HK-3a — Wearables bucket shell (Fitness | Recovery segmented switcher). */
  Health: { bucket?: 'fitness' | 'recovery' } | undefined;
  /** PR-HK-3a — shared metric drill-down (compare sources + glow-drag chart). */
  WearableMetricDetail: {
    metric: WearableMetricType;
    bucket: WearableMetricBucket;
    clientId?: string;
  };
};

// ─── Stack navigators ─────────────────────────────────────────────────────────

/**
 * S-REACH: screens that used to be tabs (Progress) or had no menu entry
 * (ClientMacros, ClientDailyMealPlan, Habits, Timeline) draw their own title but no back control.
 * Opened from More they get a native header with only the back chevron, so
 * the way back is always visible and the safe area is respected.
 */
/**
 * `onMasthead`: the C8 v2 Progress page starts on the deep forest masthead, so its bar does too (ForestStatusBar paints the inset).
 * A colour instead of `true` paints the bar in that masthead's own ground: the C2 Style C plan screens (meal plan, macros,
 * fasting) start on the C2 frame's forest band, so the back chevron sits on forest and no bone strip shows (FIX-927, LO-927 B1).
 */
function backOnlyHeader(title = '', onMasthead: boolean | string = false) {
  const ground = typeof onMasthead === 'string' ? onMasthead : onMasthead ? lightTokens.surface.masthead : colors.bone;
  return {
    headerShown: true,
    title,
    headerBackTitle: 'Back',
    headerShadowVisible: false,
    headerStyle: { backgroundColor: ground },
    headerTintColor: onMasthead ? lightTokens.textOnAccent : colors.ink,
  } as const;
}
/** The C2 frame's forest band (#2C4A36), the ground of the plan screens' masthead (planStyleC `mast.ground`). */
const PLAN_BAND = lightTokens.surface.forestBand;

/** RECIPES-FOOD-M (owner #CABO-E34): Food's own stack over the Food day. What is opened from Food stays there: the tab stays lit, Back leads to the day. */
export type FoodStackParamList = {
  /** `editEntry`: a line of the day whose sheet opens once (BOWL-PHONE: "Move or delete" in the restaurant builder). */
  FoodDay: { editEntry?: string } | undefined;
  /** BOWL-PHONE: the restaurant builder: a new meal for a day, `meal` to start from, or `entry`, a line of the day, to change. */
  BuiltMeal: { chain: string; date: string; mealType: MealType; link?: PlanLink; meal?: BuiltMeal; entry?: { id: string; foodItemId: string } };
}
  & Pick<MoreStackParamList, 'Kitchen' | 'Recipes' | 'RecipeDetail' | 'PrepGuide' | 'GroceryList' | 'PlanMeal' | 'FoodWeek' | 'ClientDailyMealPlan'>;

const Tab           = createBottomTabNavigator<ClientTabParamList>();
const HomeStackNav  = createNativeStackNavigator<HomeStackParamList>();
const WorkoutStackNav = createNativeStackNavigator<WorkoutStackParamList>();
const FoodStackNav  = createNativeStackNavigator<FoodStackParamList>();
const MoreStackNav  = createNativeStackNavigator<MoreStackParamList>();
const CalendarStackNav = createNativeStackNavigator<CalendarStackParamList>();
// TIMELINE: the Style C page behind clientTimelineV2 (off); off, today's screen.
const TimelineRoute = featureFlags.clientTimelineV2 ? TimelinePage : TimelineScreen;

// BACK-TO-ORIGIN-M: a page opens in the tab the client is in: the bar does not move, and Back (the button and the swipe)
// leads to the page the client left. So some pages stand in more than one stack, with the same component, bar and props;
// backToOrigin.test.tsx compares them. Those that need more than a component are written once, here.
const progressPage = (onDay1Saved: Day1SaveProps['onDay1Saved']) =>
  ({ navigation, route }: { navigation: { isFocused: () => boolean }; route: { params?: MoreStackParamList['Progress'] } }) => (
    <ProgressScreen logWeightAt={route.params?.logWeightAt} onSaved={() => {
      if (navigation.isFocused()) onDay1Saved?.('logged_first_weight');
    }} />
  );
/** Log weight on an empty Timeline asks Progress once: the request goes when Progress is left. Not when the sheet opens:
    PageInTwoTabs may begin the page anew in that same moment, and the new one must still find it. */
const logWeightOnce = ({ navigation, route }: { navigation: { setParams: (params: { logWeightAt: undefined }) => void }; route: { params?: MoreStackParamList['Progress'] } }) =>
  ({ blur: () => { if (route.params?.logWeightAt) navigation.setParams({ logWeightAt: undefined }); } });
/** ONE-WEIGHT-M: Body weight on Health has Log weight too, and a first weigh-in counts wherever it is logged. */
const metricPage = (onDay1Saved: Day1SaveProps['onDay1Saved']) => ({ navigation }: { navigation: { isFocused: () => boolean } }) => (
  <MetricDetailScreen onSaved={() => { if (navigation.isFocused()) onDay1Saved?.('logged_first_weight'); }} />
);
const habitsPage = (onDay1Saved?: Day1SaveProps['onDay1Saved']) =>
  ({ navigation, route }: { navigation: { isFocused: () => boolean; setParams: (params: HomeStackParamList['Habits']) => void }; route: { params?: HomeStackParamList['Habits'] } }) => (
    <ProtectedHabitsScreen initialTab={route.params?.initialTab} ask={route.params?.ask} opening={route.params} onTab={(initialTab) => navigation.setParams({ initialTab })} onSaved={() => {
      if (navigation.isFocused()) onDay1Saved?.('first_checkin');
    }} />
  );
/** STYLE-WORKOUTS-M: the library starts on the C1 v2 deep forest masthead (nearest drawing K3 C_picker), so its bar takes
    the masthead's ground and light tint with no rule (LO-927 B1). */
const LIBRARY_BAR = {
  headerShown: true,
  title: 'Exercise Library',
  headerShadowVisible: false,
  headerStyle: { backgroundColor: lightTokens.surface.masthead },
  headerTintColor: lightTokens.textOnAccent,
} as const;
/** The page of one exercise takes the library's green bar (WORKOUT-C-2-M). A modal works both as a push from the library
    and over the live workout. */
const EXERCISE_BAR = { ...LIBRARY_BAR, title: 'Exercise', presentation: 'modal' } as const;
/** surface='client' is fixed at the navigator (the backend @IsIn(ROMAN_SURFACES) value), never guessed client-side. */
const romanChatPage = () => <RomanChatScreen surface="client" />;
const inTwoTabs = (page: React.ComponentProps<typeof PageInTwoTabs>) => <PageInTwoTabs {...page} />;

function CalendarStackNavigator() {
  return (
    <CalendarStackNav.Navigator
      screenLayout={backBarLayout}
      screenOptions={{
        headerShown: true,
        title: '',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.bone },
        headerTintColor: colors.ink,
        contentStyle: { backgroundColor: colors.bone },
      }}
    >
      <CalendarStackNav.Screen name="CalendarHome" component={featureFlags.clientCalendarV2 ? CalendarWeekScreen : ProtectedCalendarHomeScreen} options={{ headerShown: false, title: 'Calendar' }} />
      <CalendarStackNav.Screen name="CalendarBook" component={ProtectedCalendarBookScreen} />
      <CalendarStackNav.Screen name="CalendarSession" component={ProtectedCalendarSessionScreen} />
      {/* These three draw their own bar. */}
      <CalendarStackNav.Screen name="WorkoutAssignmentDetail" component={ProtectedWorkoutAssignmentDetailScreen} options={{ headerShown: false }} />
      <CalendarStackNav.Screen name="Messages" component={MessagesScreen} options={{ headerShown: false }} />
      <CalendarStackNav.Screen name="ContactView" component={ContactView} options={{ headerShown: false }} />
      <CalendarStackNav.Screen name="Habits" options={backOnlyHeader()}>{habitsPage()}</CalendarStackNav.Screen>
    </CalendarStackNav.Navigator>
  );
}

function HomeStackNavigator({ onDay1Saved }: Day1SaveProps = {}) {
  // The Home stack runs headerShown:false, so a headerRight bell here never
  // rendered (dead UI). The bell + "Message your coach" entry now live in the
  // Home screen body (components/home/HomeHeaderActions).
  return (
    <HomeStackNav.Navigator
      screenOptions={{
        headerShown: false,
        // The word an iPhone writes beside the Back arrow is the title of the page below, and without one that route's own
        // name. In every stack the first page has its tab's name and any other page none: the phone then writes "Back".
        title: '',
        contentStyle: { backgroundColor: colors.bone },
      }}
    >
      <HomeStackNav.Screen name="HomeMain"              component={HomeScreen} options={{ title: 'Home' }} />
      <HomeStackNav.Screen name="FirstDays"             component={FirstDaysScreen} />
      <HomeStackNav.Screen name="FirstDaysScan"         component={FirstDaysScanScreen} />
      <HomeStackNav.Screen name="PackageWords"          component={PackageWordsScreen} />
      <HomeStackNav.Screen name="HouseCoach"            component={HouseCoachScreen} />
      <HomeStackNav.Screen name="HouseCoachConfirm"     component={HouseCoachConfirmScreen} />
      <HomeStackNav.Screen name="HousePackage"          component={HousePackageScreen} />
      <HomeStackNav.Screen name="Habits" options={backOnlyHeader()}>{habitsPage(onDay1Saved)}</HomeStackNav.Screen>
      <HomeStackNav.Screen name="Notifications"         component={NotificationsScreen} />
      <HomeStackNav.Screen name="Messages"              component={MessagesScreen} />
      {/* The Messages header opens the coach contact card (Mute, Block User). */}
      <HomeStackNav.Screen name="ContactView"           component={ContactView} />
      {/* Phase 9 — Notification center screens */}
      <HomeStackNav.Screen
        name="NotificationCenter"
        component={NotificationCenterScreen}
        options={{ headerShown: false }}
      />
      <HomeStackNav.Screen
        name="NotificationPreferences"
        component={NotificationPreferencesScreen}
        options={{ headerShown: false }}
      />
      {/* #HEALTH-PAGES: the rings Home opens the one Health page here, so its Back lands on Home (the You
          row keeps its own, Back to You); its metric detail and Connections come along so no tap inside dead-ends. */}
      <HomeStackNav.Screen name="Health" component={WearablesShell} />
      <HomeStackNav.Screen name="WearableMetricDetail">{metricPage(onDay1Saved)}</HomeStackNav.Screen>
      <HomeStackNav.Screen name="Connections" component={ConnectionsScreen} />
      {/* BACK-TO-ORIGIN-M: so are today's workout, Weight, Fasting and Roman, with the pages they open. */}
      <HomeStackNav.Screen name="WorkoutAssignmentDetail" component={ProtectedWorkoutAssignmentDetailScreen} />
      <HomeStackNav.Group screenLayout={inTwoTabs}>
        <HomeStackNav.Screen name="Progress" options={backOnlyHeader('', featureFlags.clientProgressV2)} listeners={logWeightOnce}>{progressPage(onDay1Saved)}</HomeStackNav.Screen>
        <HomeStackNav.Screen name="Timeline" component={TimelineRoute} options={backOnlyHeader()} />
        <HomeStackNav.Screen name="Report" component={ReportScreen} />
        {featureFlags.shareSheetV2 ? null : <HomeStackNav.Screen name="ShareCard" component={ShareCardScreen} />}
        <HomeStackNav.Screen name="Fast" component={ProtectedFastingScreen} options={backOnlyHeader('', PLAN_BAND)} />
        {featureFlags.romanChat && (<HomeStackNav.Screen name="RomanChat">{romanChatPage}</HomeStackNav.Screen>)}
        <HomeStackNav.Screen name="RomanConversations" component={RomanConversationsScreen} />
        <HomeStackNav.Screen name="RomanConversation" component={RomanConversationScreen} />
      </HomeStackNav.Group>
    </HomeStackNav.Navigator>
  );
}

function WorkoutStackNavigator() {
  return (
    <WorkoutStackNav.Navigator
      screenOptions={{
        headerShown: false,
        title: '',
        contentStyle: { backgroundColor: colors.bone },
      }}
    >
      <WorkoutStackNav.Screen name="WorkoutMain"     component={ProtectedWorkoutScreen} options={{ title: 'Train' }} />
      {/* m#521 Opus B1: native-stack cannot hold the iOS swipe-back for the leave question
          (beforeRemove runs after UIKit has popped), so the live workout leaves by its Leave
          chevron, Android back or a tab press, which all ask first. */}
      <WorkoutStackNav.Screen name="ActiveWorkout"   component={ProtectedActiveWorkoutScreen} options={{ gestureEnabled: false }} />
      <WorkoutStackNav.Screen name="WorkoutHistoryEdit" component={ProtectedWorkoutHistoryEditScreen} />
      {/* The phone's own back asks first while one is open, as in the workout. */}
      <WorkoutStackNav.Screen name="OwnWorkout" component={ProtectedOwnWorkoutScreen} options={{ gestureEnabled: false }} />
      <WorkoutStackNav.Screen name="RoutineBuilder"  component={ProtectedRoutineBuilderScreen} />
      {featureFlags.learnHub && <WorkoutStackNav.Screen name="CoachGuidelines" component={LearnGuidelinesScreen} />}
      {/* Mux video + exercise library v1. */}
      <WorkoutStackNav.Screen name="ExerciseLibrary" component={ExerciseLibraryScreen} options={LIBRARY_BAR} />
      <WorkoutStackNav.Screen name="ExerciseDetail" component={ExerciseDetailScreen} options={EXERCISE_BAR} />
      {featureFlags.learnCourses && <WorkoutStackNav.Screen name="Course" component={CourseHomeScreen} />}
      {featureFlags.learnCourses && <WorkoutStackNav.Screen name="CourseWeek" component={CourseWeekScreen} />}
      {featureFlags.learnCourses && <WorkoutStackNav.Screen name="CourseLesson" component={CourseLessonScreen} />}
      {featureFlags.learnCourses && <WorkoutStackNav.Screen name="CourseComplete" component={CourseCompleteScreen} />}
      <WorkoutStackNav.Screen name="WorkoutAssignmentDetail" component={ProtectedWorkoutAssignmentDetailScreen} />
      <WorkoutStackNav.Screen name="ClientWorkoutViewer" component={ProtectedClientWorkoutViewerScreen} />
      <WorkoutStackNav.Screen name="YourWeeks" component={ProtectedYourWeeksScreen} />
      <WorkoutStackNav.Screen name="Messages" component={MessagesScreen} />
      <WorkoutStackNav.Screen name="ContactView" component={ContactView} />
      <WorkoutStackNav.Screen name="Habits" options={backOnlyHeader()}>{habitsPage()}</WorkoutStackNav.Screen>
    </WorkoutStackNav.Navigator>
  );
}

function FoodStackNavigator({ onDay1Saved, day1NoteVisible }: Day1SaveProps) {
  return (
    <FoodStackNav.Navigator
      screenOptions={{
        headerShown: false,
        title: '',
        contentStyle: { backgroundColor: colors.bone },
      }}
    >
      <FoodStackNav.Screen name="FoodDay" options={{ title: 'Food' }}>
        {({ navigation, route }) => <ProtectedLogScreen suspended={day1NoteVisible} onSaved={() => {
          if (navigation.isFocused()) onDay1Saved?.('first_meal');
        }} editEntry={route.params?.editEntry} onEditEntry={() => navigation.setParams({ editEntry: undefined })} />}
      </FoodStackNav.Screen>
      {/* A swipe from the edge would drop a meal half built; the page's own Back goes one step back. */}
      <FoodStackNav.Screen name="BuiltMeal" options={{ gestureEnabled: false }}>{() => <ProtectedBuiltMealScreen onSaved={() => onDay1Saved?.('first_meal')} />}</FoodStackNav.Screen>
      <FoodStackNav.Screen name="Recipes" component={ShopTabs} />
      <FoodStackNav.Screen name="RecipeDetail" component={RecipeDetailScreen} />
      <FoodStackNav.Screen name="PrepGuide" component={PrepGuideScreen} />
      <FoodStackNav.Screen name="Kitchen" component={ProtectedKitchenScreen} />
      <FoodStackNav.Screen name="GroceryList" component={ShopTabs} />
      {/* You holds these three too, behind its own rows. */}
      <FoodStackNav.Screen name="PlanMeal" component={ProtectedPlanMealScreen} options={backOnlyHeader('', PLAN_BAND)} />
      <FoodStackNav.Screen name="ClientDailyMealPlan" component={ProtectedClientDailyMealPlanScreen} options={backOnlyHeader('', PLAN_BAND)} />
      <FoodStackNav.Screen name="FoodWeek" component={ProtectedFoodWeekScreen} options={backOnlyHeader('', PLAN_BAND)} />
    </FoodStackNav.Navigator>
  );
}

/** RECIPES-FOOD-M, GROCERY-FOOD-M: these stood in You. What still names You with one of them is led to the page in Food, and You stays as it was. */
const MOVED_TO_FOOD = ['Kitchen', 'Recipes', 'RecipeDetail', 'PrepGuide', 'GroceryList'] as const;
function MovedToFood({ navigation, route }: NativeStackScreenProps<MoreStackParamList, (typeof MOVED_TO_FOOD)[number]>) {
  React.useEffect(() => {
    // Once Food is in front, not before: a page a link named is only then in You's own list and can be taken out of it.
    const leave = navigation.addListener('blur', () => {
      if (navigation.getState().index > 0) navigation.goBack();
      else navigation.replace('MoreIndex');
    });
    navigation.getParent()?.navigate('Log', { screen: route.name, params: route.params, initial: false, pop: true });
    return leave;
  }, [navigation, route]);
  return null;
}

// MoreStack: Profile + every ex-tab screen. Keeps existing navigate() calls valid.
// Phase 7B: Timeline screen registered here.
// Phase 7C: Leaderboard screens registered here.
// Bloodwork: BloodworkEntry screen registered here.
// Wave 11: Copilot registered here.
function MoreStackNavigator({ onDay1Saved }: Day1SaveProps = {}) {
  return (
    <MoreStackNav.Navigator
      screenOptions={{
        headerShown: false,
        title: '',
        contentStyle: { backgroundColor: colors.bone },
      }}
    >
      {/* C9-S1: the You home (MOCK-C9 Style C) behind featureFlags.youTabV2. */}
      <MoreStackNav.Screen name="MoreIndex"    component={featureFlags.youTabV2 ? YouScreen : MoreScreen} options={{ title: 'You' }} />
      <MoreStackNav.Screen name="ProfileMain"  component={ProfileScreen} />
      <MoreStackNav.Screen name="EditProfile"  component={EditProfileScreen} />
      {MOVED_TO_FOOD.map((name) => <MoreStackNav.Screen key={name} name={name} component={MovedToFood} />)}
      <MoreStackNav.Screen name="PlanMeal" component={ProtectedPlanMealScreen} options={backOnlyHeader('', PLAN_BAND)} />
      <MoreStackNav.Screen name="Community"    component={ProtectedCommunityScreen} />
      <MoreStackNav.Screen name="CommunitySafety" component={CommunitySafetyScreen} />
      {/* The pages Home holds too. */}
      <MoreStackNav.Group screenLayout={inTwoTabs}>
        <MoreStackNav.Screen name="Progress" options={backOnlyHeader('', featureFlags.clientProgressV2)} listeners={logWeightOnce}>{progressPage(onDay1Saved)}</MoreStackNav.Screen>
        {/* Phase 7B — Transformation Timeline */}
        <MoreStackNav.Screen name="Timeline"     component={TimelineRoute} options={backOnlyHeader()} />
        <MoreStackNav.Screen name="Report"       component={ReportScreen} />
        {/* Phase 11 — Share Card. With featureFlags.shareSheetV2 (SHARE-A) the route goes: Share opens ShareSheet in place. */}
        {featureFlags.shareSheetV2 ? null : <MoreStackNav.Screen name="ShareCard" component={ShareCardScreen} />}
        <MoreStackNav.Screen name="Fast"         component={ProtectedFastingScreen} options={backOnlyHeader('', PLAN_BAND)} />
        {/* Roman P1 chat (client surface). Only registered when featureFlags.romanChat
            is explicitly true (default OFF), mirroring the Wave 11 gated-route pattern. */}
        {featureFlags.romanChat && (<MoreStackNav.Screen name="RomanChat">{romanChatPage}</MoreStackNav.Screen>)}
        {/* Roman chat history (backend #635): always registered, like the backend
            routes, so finding and deleting chats never depends on the chat flag. */}
        <MoreStackNav.Screen name="RomanConversations" component={RomanConversationsScreen} />
        <MoreStackNav.Screen name="RomanConversation" component={RomanConversationScreen} />
      </MoreStackNav.Group>
      {/* BACK-TO-ORIGIN-M-2: two rows of You open these; every tab with the chat (Habits, CHECKIN-BUTTON-M) and Train hold them too. */}
      <MoreStackNav.Screen name="Habits" options={backOnlyHeader()}>{habitsPage(onDay1Saved)}</MoreStackNav.Screen>
      <MoreStackNav.Screen name="ExerciseLibrary" component={ExerciseLibraryScreen} options={LIBRARY_BAR} />
      <MoreStackNav.Screen name="ExerciseDetail" component={ExerciseDetailScreen} options={EXERCISE_BAR} />
      <MoreStackNav.Screen name="Settings"     component={SettingsScreen} />
      <MoreStackNav.Screen name="AddCoachCode" component={AddCoachCodeScreen} />
      <MoreStackNav.Screen name="Widgets"      component={WidgetsScreen} />
      {featureFlags.learnHub && (
        <>
          <MoreStackNav.Screen name="Learn" component={LearnScreen} />
          <MoreStackNav.Screen name="LearnLesson" component={LearnLessonScreen} />
          <MoreStackNav.Screen name="CoachGuidelines" component={LearnGuidelinesScreen} />
        </>
      )}
      <MoreStackNav.Screen name="TrustCenter"  component={TrustCenterScreen} />
      <MoreStackNav.Screen name="DeleteAccount" component={DeleteAccountScreen} />
      <MoreStackNav.Screen name="RomanAiConsent" component={RomanAiConsentScreen} />
      <MoreStackNav.Screen name="CoachSharing" component={CoachSharingScreen} />
      <MoreStackNav.Screen name="Membership"   component={MembershipScreen} />
      {/* Phase 7C — Peer Leaderboard (opt-in) */}
      <MoreStackNav.Screen name="Leaderboard"          component={LeaderboardScreen} />
      <MoreStackNav.Screen name="LeaderboardSettings"  component={LeaderboardSettingsScreen} />
      {/* Bloodwork: personal training only, no lab surfaces in v1.0. Registered
          only behind featureFlags.bloodwork (OFF), so no deep link reaches it. */}
      {featureFlags.bloodwork && (
        <MoreStackNav.Screen name="Bloodwork"    component={BloodworkEntryScreen} />
      )}
      {/* Wave 11 — gated routes. Only registered when the matching feature
          flag is explicitly true, so stub/coming-soon copy never ships to
          production binaries (the screens still render an empty state if
          they ever do mount). */}
      {featureFlags.clientPathCopilot && (
        <MoreStackNav.Screen name="Copilot"           component={ClientPathCopilotScreen} />
      )}
      {/* Phase 11 — Notification category preferences (push taxonomy). */}
      <MoreStackNav.Screen name="NotificationPreferences" component={NotificationCategoryPreferencesScreen} />
      {/* Full notification settings (Mute all, per-category switches) for client Settings. */}
      <MoreStackNav.Screen
        name="NotificationSettings"
        component={NotificationPreferencesScreen}
        options={{ headerShown: false }}
      />
      {/* Phase 11 Track 9 — Support Inbox */}
      <MoreStackNav.Screen name="SupportInbox"      component={SupportInboxScreen} />
      {/* Sprint B-2 final wave — client read surfaces. The screens
          themselves shipped in PR #130 (this PR adds the wiring).
          Reachable via deep-link and from MoreScreen entries (added
          in a follow-up; route registration first so deep-links
          work today). */}
      <MoreStackNav.Screen name="ClientMacros"        component={ProtectedClientMacrosScreen} options={backOnlyHeader('Macro targets', lightTokens.surface.masthead)} />
      <MoreStackNav.Screen name="ClientDailyMealPlan" component={ProtectedClientDailyMealPlanScreen} options={backOnlyHeader('', PLAN_BAND)} />
      <MoreStackNav.Screen name="FoodWeek" component={ProtectedFoodWeekScreen} options={backOnlyHeader('', PLAN_BAND)} />
      <MoreStackNav.Screen name="ClientWorkoutViewer" component={ProtectedClientWorkoutViewerScreen} />
      <MoreStackNav.Screen name="YourWeeks" component={ProtectedYourWeeksScreen} />
      <MoreStackNav.Screen name="WorkoutAssignmentDetail" component={ProtectedWorkoutAssignmentDetailScreen} />
      {/* Phase 10 — GDPR Article 20 data portability */}
      <MoreStackNav.Screen name="DataExport" component={DataExportScreen} />
      {/* Payments — client-facing packages list + Stripe Checkout return
          (backend PR #215). The return screen is the deep-link target for
          tgp://checkout/{success,cancel}; see RootNavigator.linking. */}
      <MoreStackNav.Screen name="ClientPackages"  component={ClientPackagesScreen} />
      {/* OR-110-2 — native card update (dunning banner, lockout, emails). */}
      <MoreStackNav.Screen name="UpdateCard"      component={UpdateCardScreen} />
      <MoreStackNav.Screen name="CheckoutReturn"  component={CheckoutReturnScreen} />
      {/* PR-13 — buyer-facing Deliverables timeline (drip engine surface). */}
      <MoreStackNav.Screen name="Deliverables"    component={DeliverablesScreen} />
      {/* PR-15B — post-checkout unpack moment. Reachable from
          CheckoutReturnScreen on a successful confirm. */}
      <MoreStackNav.Screen name="PurchaseUnpack"  component={PurchaseUnpackScreen} />
      {/* iMessage-grade DM — Apple App Review 1.2 compliance surfaces. */}
      <MoreStackNav.Screen name="Messages" component={MessagesScreen} />
      <MoreStackNav.Screen name="ContactView" component={ContactView} />
      <MoreStackNav.Screen name="BlockedUsers" component={BlockedUsersScreen} />
      {/* PR-HK-1-mobile — Wearable Connections Hub. Reachable from Settings;
          the bucket UI + segmented switcher land in PR-HK-3a/3b. */}
      <MoreStackNav.Screen name="Connections" component={ConnectionsScreen} />
      {/* PR-HK-3a — wearables bucket shell + shared metric detail. The shell
          mounts the Health & Fitness overview (and, post-HK-3b, Sleep &
          Recovery). This is the single nav edit point per UNIFIED_BUILD_PLAN §6. */}
      <MoreStackNav.Screen name="Health" component={WearablesShell} />
      <MoreStackNav.Screen name="WearableMetricDetail">{metricPage(onDay1Saved)}</MoreStackNav.Screen>
      {/* Client-facing checkout for a coach's package share link. Reachable
          via deep-link (tgp://p/:token, https://app.trygrowthproject.com/p/:token)
          and from the MembershipScreen. */}
      <MoreStackNav.Screen
        name="PackageCheckout"
        component={PackageCheckoutScreen}
        options={{ presentation: 'modal' }}
      />
    </MoreStackNav.Navigator>
  );
}

// ─── Main tab navigator ───────────────────────────────────────────────────────

/**
 * CommunityTabBarIcon — the Community tab icon with a LIVE unread badge. The
 * badge count comes from useCommunityBadge, which is driven by the Supabase
 * Realtime subscription (a broadcast ping invalidates community/me and the
 * authoritative unread counts refetch over REST) — NOT polling. Rendered only
 * when featureFlags.communityTab is true, since the tab itself is flag-gated.
 */
function CommunityTabBarIcon({ color, onCount }: { color: string; onCount: (unread: number) => void }) {
  const client = useCurrentUser();
  const badge = useCommunityBadge(client?.id);
  // A screen reader hears the tab, never what is drawn in it: the count goes into the tab's name.
  useEffect(() => onCount(badge.total), [badge.total, onCount]);
  return (
    <View style={styles.communityIconWrap}>
      <Ionicons name="chatbubbles-outline" size={24} color={color} />
      <UnreadBadge count={badge.total} corner testID="community-tab-badge" />
    </View>
  );
}

export default function ClientNavigator({ onDay1Saved, day1NoteVisible }: Day1SaveProps = {}) {
  const { semanticColors: sc } = useTheme();
  const insets = useSafeAreaInsets();
  const [communityUnread, setCommunityUnread] = useState(0);
  // Sol B-310-5: a Roman and AI withdrawal from onboarding that the ledger
  // has not confirmed yet is sent when the app opens.
  useAiWithdrawalDrain();
  // C3B-THREAD-R1: Style B messages written offline send from here, thread open or not.
  useMessageOutboxDrain();
  // FIX-913M (LS-913M B1): a coach joined on the web reaches this account on app open and foreground.
  useServerCoachRefresh();
  return (
    <TourHost>
    <Tab.Navigator
      screenOptions={({ route, navigation }) => ({
        headerShown: false,
        tabBarShowLabel: true,
        // B26: six labelled tabs on a 360 pt Android phone leave about 60 pt each;
        // the label keeps one line (tokens typography.tabLabel*, no side
        // padding on the item, shrinks rather than wraps at large text).
        // SHOTS-134B 3: the tab button inside the item keeps bottom-tabs' own
        // 5 pt padding, which left the label 50 pt and clipped "Community"
        // (58.5 pt) where text cannot shrink (web). The label reaches back over
        // that padding so it gets the whole tab; it still shrinks on phones.
        tabBarLabel: ({ focused, color, children }) => (
          // The box reaches over the padding, not the text: one line is never wider than the box it stands in (LAST-MENDS-4).
          <View style={{ marginHorizontal: -TAB_BUTTON_PADDING }}>
            <FitText
              room={(w) => (w * tabShare(route.name)) / TAB_SHARES}
              maxFontSizeMultiplier={1.3}
              style={[focused ? typography.tabLabelActive : typography.tabLabel, { color, textAlign: 'center' }]}
            >{children}</FitText>
          </View>
        ),
        tabBarItemStyle: { paddingHorizontal: 0, flex: tabShare(route.name) },
        // LS-1106 B1: on an iPhone the bar stays, behind the keyboard. A bar that steps aside makes the page grow after React
        // Native has set its room for the keyboard, and the last part of the page can no longer be scrolled into view.
        tabBarHideOnKeyboard: Platform.OS === 'android',
        tabBarActiveTintColor:   colors.forest,
        tabBarInactiveTintColor: sc.textMuted,
        tabBarStyle: [
          {
            backgroundColor: sc.bgPrimary,
            borderTopWidth: 0.5,
            borderTopColor: sc.border,
            height: 64 + insets.bottom,
          },
          // FIX-974R1 (LS-974R1 B1): the workout summary is the whole screen (C2_summary_*), no bar under Send.
          // COACH-CHAT-BOX-M: so is the chat with the coach.
          (summaryHidesTabBar(route, navigation) || chatHidesTabBar(route, navigation)) && { display: 'none' },
        ],
      })}
      screenListeners={({ navigation, route }) => ({
        tabPress: (e) => {
          // Phase 11 / Track 3: haptic selection feedback on tab switch
          HapticService.selection();
          // TRAIN-GATE-128: a live workout asks whether to log it before
          // another tab opens; the workout itself is never closed here.
          const guard = route.name === 'WorkoutTab' ? null : workoutLeaveGuard();
          if (!guard) return;
          e.preventDefault();
          guard(() => navigation.navigate(route.name));
        },
      })}
    >
      <Tab.Screen
        name="Home"
        options={{
          tabBarAccessibilityLabel: 'Home',
          title: 'Home',
          tabBarIcon: ({ color }) => (
            <Ionicons name="home-outline" size={24} color={color} />
          ),
        }}
      >
        {() => <HomeStackNavigator onDay1Saved={onDay1Saved} />}
      </Tab.Screen>
      <Tab.Screen
        name="WorkoutTab"
        component={WorkoutStackNavigator}
        options={{
          tabBarAccessibilityLabel: 'Train',
          title: 'Train',
          tabBarIcon: ({ color }) => (
            <Ionicons name="fitness-outline" size={24} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Log"
        options={({ route }) => ({
          tabBarAccessibilityLabel: 'Log food',
          title: 'Food',
          tabBarIcon: ({ color }) => (
            <Ionicons name="restaurant-outline" size={24} color={color} />
          ),
          // BOWL-PHONE: the builder is the whole screen, its button at the foot, as drawn.
          ...(getFocusedRouteNameFromRoute(route) === 'BuiltMeal' ? { tabBarStyle: { display: 'none' as const } } : {}),
        })}
      >
        {() => <FoodStackNavigator onDay1Saved={onDay1Saved} day1NoteVisible={day1NoteVisible} />}
      </Tab.Screen>
      {/* S-SCHED Calendar tab — gated by featureFlags.clientCalendar (default
          OFF). Off: the tab, its routes and deep links do not register. */}
      {featureFlags.clientCalendar && (
        <Tab.Screen
          name="CalendarTab"
          component={CalendarStackNavigator}
          options={{
            tabBarAccessibilityLabel: 'Calendar',
            title: 'Calendar',
            tabBarIcon: ({ color }) => (
              <Ionicons name="calendar-outline" size={24} color={color} />
            ),
          }}
        />
      )}
      <Tab.Screen
        name="MoreTab"
        options={{
          // C9-S1: the tab, the title and the screen reader all say You.
          tabBarAccessibilityLabel: featureFlags.youTabV2 ? 'You' : 'Profile and more',
          title: 'You',
          tabBarIcon: ({ color }) => (
            <Ionicons name="person-outline" size={24} color={color} />
          ),
        }}
      >
        {() => <MoreStackNavigator onDay1Saved={onDay1Saved} />}
      </Tab.Screen>
      {/* v1-5 Community tab — gated by featureFlags.communityTab (default OFF).
          When the flag is OFF this <Tab.Screen> is not rendered, so the tab does
          not appear and the CommunityTab route (and its deep link) never
          registers. */}
      {featureFlags.communityTab && (
        <Tab.Screen
          name="CommunityTab"
          component={CommunityNavigator}
          options={({ route }) => ({
            tabBarAccessibilityLabel: communityUnread > 0 ? `Community, ${communityUnread > 99 ? '99+' : communityUnread}` : 'Community',
            title: 'Community',
            tabBarIcon: ({ color }) => <CommunityTabBarIcon color={color} onCount={setCommunityUnread} />,
            // FR-871R5 (m#879 Opus B2): the space chat is full screen (GOAL 05b); its composer sits at the bottom edge.
            ...(getFocusedRouteNameFromRoute(route) === 'CommunitySpaceChat' ? { tabBarStyle: { display: 'none' as const } } : {}),
            // PUBLIC-SPACE-JOIN-M: so is a public space's preview, its Join bar pinned at the bottom edge (S1_F05).
            ...(getFocusedRouteNameFromRoute(route) === 'PublicSpacePreview' ? { tabBarStyle: { display: 'none' as const } } : {}),
          })}
        />
      )}
    </Tab.Navigator>
    <JoinPackageHost />
    </TourHost>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  communityIconWrap: {
    position: 'relative',
    // A row: in a column the phone gives the count no more room than these 28 pt, and "99+" loses its end (as CoachNavigator's bellWrap).
    flexDirection: 'row',
    width: 28,
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
