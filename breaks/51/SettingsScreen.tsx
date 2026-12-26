/**
 * Coach Settings in the green Style C of the client's Settings (COACH-SETTINGS-C-M): the green top with who is signed in
 * (settings/CoachMasthead), then white cards of rows (StyleCRow; settings/SettingsRow draws what that one cannot) and the
 * two sheets of settings/SettingsSheet. A row plays its own tick, so no handler of a row does. The bio is read and saved
 * where clients read it, GET and PATCH /coach/card (settings/useCoachBio).
 */
import React, { useEffect, useState, useCallback } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCurrentUser } from '../../src/hooks/useCurrentUser';
import { fullNameFor } from '../../src/utils/userName';
import { useHeadCoachHandlesMoney } from '../../src/lib/money/headCoachRole';
// Security: sign-out now flows through authActions which clears tokens
// (in SecureStore), AsyncStorage, and notifies the auth event emitter —
// replacing the old useAuthStore.signOut() which only cleared tokens as a
// side effect and left previous-user data in memory for the next login.
import { signOut } from '../../src/services/authActions';
import {
  coachApi,
  notificationsApi,
  deletionApi,
  AccountStatus,
  practiceTypeApi,
} from '../../src/services/api';
import { helpUrl } from '../../src/config/env';
import { featureFlags } from '../../src/config/featureFlags';
import { IMPORT_FROM_OTHER_APPS_READY } from '../../src/config/importAvailability';

import { mediumTap, warningTap, successTap } from '../../src/utils/haptics';
import { setCoachHapticsEnabled } from '../../src/ui/haptics/haptics.service';
import { useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import { errorMessage, errorStatus } from '../../src/types/common';
import BiometricUnlockSetting from '../../src/components/BiometricUnlockSetting';
// FACE+VOICE contract: the Roman concierge entry row is a Roman-voiced coach
// surface, so it must carry Roman's actual face — never a disembodied sparkles
// glyph. Canonical avatar lives in the roman/ lane (D-013).
import RomanAvatar from '../../src/components/roman/RomanAvatar';

import { COACH_SETTINGS_KEY, DEFAULT_SETTINGS, type CoachSettings } from '../../src/screens/coach/settings/types';
import { ProfileSection } from '../../src/screens/coach/settings/ProfileSection';
import { SettingsToggles } from '../../src/screens/coach/settings/SettingsToggles';
import { BillingSection } from '../../src/screens/coach/settings/BillingSection';
import { DangerZone } from '../../src/screens/coach/settings/DangerZone';
import { BookingOptionsEntry } from '../../src/screens/coach/settings/BookingOptionsEntry';
import { AICreditsRow } from '../../src/screens/coach/settings/AICreditsRow';
import { CoachRomanSwitch } from '../../src/screens/coach/settings/CoachRomanSwitch';
import { SettingsRow } from '../../src/screens/coach/settings/SettingsRow';
import { CoachMasthead } from '../../src/screens/coach/settings/CoachMasthead';
import { useCoachBio } from '../../src/screens/coach/settings/useCoachBio';
import { BioSheet } from '../../src/screens/coach/settings/BioSheet';
import { ChangePasswordSheet } from '../../src/screens/coach/settings/ChangePasswordSheet';
import { HELP_UNAVAILABLE_COPY, deletionErrorCopy } from '../../src/screens/settings/deletionErrors';
import { Screen } from '../../src/ui';
import { StyleCGroup, StyleCRow, StyleCSection, StyleCYouBar, StyleCYouBody, styleCRow, styleCYouContent } from '../../src/ui/layout/StyleCYouPage';
import { colors, typography } from '../../src/theme/tokens';

/**
 * COACH-SETTINGS-131: GET /coach/clients is paged (20 rows unless `take` is
 * sent, 50 at most), so the count reads one 50-row page and a full page shows
 * "50+" instead of a capped number. null = not loaded or failed: "—", never 0.
 */
export const CLIENT_COUNT_PAGE = 50;
export function formatClientCount(count: number | null): string {
  if (count === null) return '—';
  return count >= CLIENT_COUNT_PAGE ? `${CLIENT_COUNT_PAGE}+` : String(count);
}

export default function SettingsScreen() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const currentUser = useCurrentUser();
  const headCoachHandlesMoney = useHeadCoachHandlesMoney();
  // signOut imported directly — no store wiring needed.
  const [settings, setSettings] = useState<CoachSettings>(DEFAULT_SETTINGS);
  const [clientCount, setClientCount] = useState<number | null>(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [accountStatus, setAccountStatus] = useState<AccountStatus | null>(null);
  const [accountStatusLoading, setAccountStatusLoading] = useState(true); // the first read alone
  const [deletionBusy, setDeletionBusy] = useState(false);

  const userId = currentUser?.id || '';
  // The server keeps no bio for a sub-coach.
  const hasBio = currentUser?.role !== 'sub_coach';
  const bio = useCoachBio(userId, hasBio, navigation);
  const [bothPillars, setBothPillars] = useState(false);

  // Read again on every return. The last answer stands until the next one: a row that left and came back took the page's
  // place in the scroll with it (COACH-SETTINGS-C-M).
  useEffect(() => {
    let alive = true;
    const loadPractice = async () => {
      if (!userId) return;
      try {
        const { data } = await practiceTypeApi.get();
        if (alive) setBothPillars(data.practice_type === 'both');
      } catch {
        // Unknown practice: do not offer a route that may be unavailable.
      }
    };
    void loadPractice();
    const unsubscribe = navigation.addListener?.('focus', loadPractice);
    return () => {
      alive = false;
      setBothPillars(false);
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [userId, navigation]);

  const loadSettings = useCallback(async () => {
    try {
      // Load notification prefs from backend (source of truth); fall back to AsyncStorage
      try {
        const prefsRes = await notificationsApi.getPreferences();
        const prefs = prefsRes.data;
        if (prefs) {
          const serverSettings = {
            hapticsEnabled: true, // haptics is local-only, not persisted to backend
            dailyCheckin: prefs.daily_checkin_enabled ?? true,
            newClientAlerts: prefs.new_client_alerts ?? true,
            weeklySummary: prefs.weekly_summary_enabled ?? true,
          };
          // Preserve local haptics preference
          const raw = await AsyncStorage.getItem(COACH_SETTINGS_KEY + '_' + userId);
          if (raw) {
            const localSettings = JSON.parse(raw);
            serverSettings.hapticsEnabled = localSettings.hapticsEnabled ?? true;
          }
          setSettings(serverSettings);
          await AsyncStorage.setItem(COACH_SETTINGS_KEY + '_' + userId, JSON.stringify(serverSettings));
        }
      } catch {
        // Backend unavailable — fall back to AsyncStorage
        const raw = await AsyncStorage.getItem(COACH_SETTINGS_KEY + '_' + userId);
        if (raw) setSettings(JSON.parse(raw));
      }
    } catch (err) {
      // Best-effort read: coach settings fall back to defaults. No user
      // action is useful here.
      console.error('coach SettingsScreen: loadSettings failed', err);
    }
  }, [userId]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  // Its own request, so a failed settings or bio read never hides the count.
  const loadClientCount = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await coachApi.getClients('active', undefined, CLIENT_COUNT_PAGE);
      const clients = res.data;
      setClientCount(Array.isArray(clients) ? clients.length : null);
    } catch (err) {
      setClientCount(null);
      console.warn('coach SettingsScreen: client count failed', errorMessage(err));
    }
  }, [userId]);

  useEffect(() => {
    loadClientCount();
  }, [loadClientCount]);

  const loadAccountStatus = useCallback(async () => {
    try {
      // Canonical in-app deletion status (POST /me/delete-account flow). The
      // legacy /users/me/account status reflects a different, unused path.
      const res = await deletionApi.getDeletionStatus();
      const st = res.data;
      // C-313-2: only `confirmed` is scheduled. A legacy `requested` row is
      // finished from the Delete account screen, so it routes there.
      const scheduled = st?.state === 'confirmed';
      setAccountStatus({
        deletionScheduled: scheduled,
        permanentDeletionAt: scheduled ? (st?.purge_after ?? null) : null,
      });
    } catch (err) {
      // 404 means the backend has not yet shipped the status endpoint — treat
      // as "no scheduled deletion" so the UI shows the request-deletion path.
      // Any other error says nothing new: the last answer stands.
      if (errorStatus(err) === 404) setAccountStatus({ deletionScheduled: false });
    } finally {
      setAccountStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccountStatus();
    // Refresh after returning from the Delete account screen.
    const unsubscribe = navigation.addListener?.('focus', loadAccountStatus);
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [loadAccountStatus, navigation]);

  const updateSetting = async <K extends keyof CoachSettings>(key: K, value: CoachSettings[K]) => {
    const previous = settings;
    const updated = { ...settings, [key]: value };

    // Optimistic update — instant UI response.
    setSettings(updated);
    if (updated.hapticsEnabled) mediumTap();
    if (key === 'hapticsEnabled') setCoachHapticsEnabled(updated.hapticsEnabled);

    // Sync notification toggles to backend. On failure, roll back both
    // the in-memory state and the AsyncStorage cache so UI matches server.
    const notifFieldMap: Partial<Record<keyof CoachSettings, string>> = {
      dailyCheckin: 'daily_checkin_enabled',
      newClientAlerts: 'new_client_alerts',
      weeklySummary: 'weekly_summary_enabled',
    };
    const notifField = notifFieldMap[key];
    if (notifField) {
      try {
        await notificationsApi.updatePreferences({ [notifField]: value });
        // Only persist locally after backend confirms. This ensures
        // AsyncStorage never drifts ahead of the source of truth.
        await AsyncStorage.setItem(COACH_SETTINGS_KEY + '_' + userId, JSON.stringify(updated));
      } catch (err) {
        // Roll back to previous state — server rejected the change.
        setSettings(previous);
        // AsyncStorage still holds previous value (we didn’t write yet),
        // so no rollback write needed here.
        console.warn('coach SettingsScreen: notification sync failed — rolled back', err);
      }
    } else {
      // Non-backend settings (haptics, display prefs) — persist locally only.
      await AsyncStorage.setItem(COACH_SETTINGS_KEY + '_' + userId, JSON.stringify(updated));
    }
  };

  const handleOpenInviteCodes = () => {
    navigation.navigate('ClientsStack', { screen: 'InviteCodes' });
  };

  // Email Pipeline v1 — new bulk-invite + delivery surface.
  const handleOpenInvitesAndEmail = () => {
    navigation.navigate('ClientsStack', { screen: 'CoachInvites' });
  };

  const handleOpenBulkInvite = () => {
    navigation.navigate('ClientsStack', { screen: 'BulkInvite' });
  };

  // NotificationPreferences is registered in ClientsStack only
  // (CoachNavigator.tsx). React Navigation 7 does not hand a bare name from
  // this stack to a sibling tab's stack, so navigate('NotificationPreferences')
  // did nothing. Same target as the coach push router (pushTapRouter.ts).
  const handleOpenNotificationPreferences = () => {
    navigation.navigate('ClientsStack', { screen: 'NotificationPreferences', initial: false });
  };

  // Payments surface — packages marketplace, Connect onboarding, earnings.
  const handleOpenPackages = () => {
    navigation.navigate('CoachPackagesList');
  };
  const handleOpenConnect = () => {
    navigation.navigate('CoachConnect');
  };
  // S-COACH-MOB-2 — TGP Money replaces Earnings and Business metrics.
  // COACHTABS: with the six tabs the row switches to the Money tab's root.
  const handleOpenMoney = () => {
    if (featureFlags.coachTabsV2) navigation.navigate('MoneyStack', { screen: 'CoachMoney', pop: true });
    else navigation.navigate('CoachMoney');
  };
  // COACHTABS: with the six tabs the booking rows open in the Calendar tab, above its inbox.
  const bookingTab = featureFlags.coachTabsV2 ? 'CalendarStack' : 'ClientsStack';
  const bookingInitial = featureFlags.coachTabsV2 ? { initial: false, pop: true } : {};

  const handleOpenTrustCenter = () => {
    navigation.navigate('TrustCenter');
  };

  // Phase 10 — GDPR Article 20 data portability
  const handleOpenDataExport = () => {
    navigation.navigate('DataExport');
  };

  const handleOpenHelp = async () => {
    // The help centre home lists the coach guides (setup, first client, tour,
    // FAQ, support). There is no /help/coach page (HUNT-09-124).
    const url = helpUrl();
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        Alert.alert('Help unavailable', HELP_UNAVAILABLE_COPY);
        return;
      }
      await Linking.openURL(url);
    } catch (err) {
      console.warn('coach SettingsScreen: failed to open help URL', err);
      Alert.alert('Help unavailable', HELP_UNAVAILABLE_COPY);
    }
  };

  const handleCancelDeletion = () => {
    Alert.alert(
      'Keep account',
      'Cancel the scheduled deletion and keep your account active?',
      [
        { text: 'Back', style: 'cancel' },
        {
          text: 'Keep account',
          onPress: async () => {
            setDeletionBusy(true);
            try {
              await deletionApi.cancelDeletion();
              setAccountStatus({ deletionScheduled: false });
              await loadAccountStatus();
              successTap();
              Alert.alert('Deletion canceled', 'Your account is no longer scheduled for deletion.');
            } catch (err) {
              const msg =
                deletionErrorCopy(err, 'cancel', 'coach_settings.cancel_deletion');
              Alert.alert('Could not cancel', msg);
            } finally {
              setDeletionBusy(false);
            }
          },
        },
      ],
    );
  };

  const handleSignOut = () => {
    warningTap();
    Alert.alert('Sign out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut },
    ]);
  };

  const formatPermanentDate = (iso?: string | null): string | null => {
    if (!iso) return null;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };
  const permanentDate = formatPermanentDate(accountStatus?.permanentDeletionAt);

  // COACHTABS: Settings opens from Overview's gear, so it draws Back and returns to the tab it came from.
  const back = featureFlags.coachTabsV2 && navigation.canGoBack() ? () => navigation.goBack() : undefined;

  return (
    <Screen edges={['top']} contentStyle={styleCYouContent} header={<StyleCYouBar onBack={back} backTestID="settings-back" />}>
      <CoachMasthead user={currentUser} />
      <StyleCYouBody>
        <ProfileSection
          name={fullNameFor(currentUser)}
          email={currentUser?.email}
          bio={hasBio ? bio.saved : undefined}
          onOpenBio={bio.edit}
          onOpenPassword={() => setShowPasswordModal(true)}
        />

        {/* M-FEATURED-123 — owner-only: the coachless banner, offer, code and Roman pitch. */}
        {currentUser?.role === 'owner' ? (
          <StyleCSection title="Owner">
            <StyleCGroup>
              <StyleCRow icon="star-outline" label="Featured coach" testID="settings-featured-coach"
                onPress={() => navigation.navigate('ClientsStack', { screen: 'FeaturedCoachEditor' })} />
            </StyleCGroup>
          </StyleCSection>
        ) : null}

        <StyleCSection title="Client management">
          <StyleCGroup>
            <SettingsRow icon="people-outline" label="Active clients" value={formatClientCount(clientCount)} testID="settings-active-clients"
              spoken={clientCount === null ? 'Active clients, not loaded' : `Active clients, ${formatClientCount(clientCount)}`} />
            {/* Importer v0.3 — coach-facing Import Data entry. Rendered ONLY when
                featureFlags.extensionImport is true (default OFF) and the flow behind
                it is real (IMPORT_FROM_OTHER_APPS_READY, the page's own constant).
                Distinct from the Day-1 client-invite pairing flow. */}
            {featureFlags.extensionImport && IMPORT_FROM_OTHER_APPS_READY ? (
              <StyleCRow icon="cloud-download-outline" label="Import my records" testID="settings-import-data"
                accessibilityHint="Import data from another platform" onPress={() => navigation.navigate('ImportData')} />
            ) : null}
            <StyleCRow icon="link-outline" label="Invite codes" onPress={handleOpenInviteCodes} />
            {/* Email Pipeline v1 — new bulk-invite + per-recipient delivery view. */}
            <StyleCRow icon="mail-outline" label="Bulk invite clients" testID="settings-bulk-invite" onPress={handleOpenBulkInvite} />
            <StyleCRow icon="paper-plane-outline" label="Invites & email" testID="settings-invites-and-email" onPress={handleOpenInvitesAndEmail} />
          </StyleCGroup>
        </StyleCSection>

        {/* Payments — Coach marketplace + payouts. Each leaf screen renders an
            actionable config-required state if the backend module isn't
            deployed in this env, so it's safe to keep these rows visible
            unconditionally. */}
        <StyleCSection title="Payments">
          <StyleCGroup>
            <StyleCRow icon="pricetags-outline" label="Packages" onPress={handleOpenPackages} />
            <StyleCRow icon="wallet-outline" label="Payouts (Stripe Connect)" onPress={handleOpenConnect} />
            {/* B-332-9 (Opus): an active sub-coach's money is the head coach's,
                so the Money row is hidden once the server has said so. C-332-12:
                this is the only Settings row that opens Money. */}
            {headCoachHandlesMoney ? null : (
              <StyleCRow icon="cash-outline" label="Money" testID="settings-money"
                accessibilityHint="Opens earnings, payouts and business numbers" onPress={handleOpenMoney} />
            )}
            {/* COACH-SETTINGS-131: GET /coach/ai/budget answers 403 for a sub_coach. */}
            {currentUser?.role !== 'sub_coach' ? <AICreditsRow /> : null}
          </StyleCGroup>
        </StyleCSection>

        {/* Coach tools — surfaces the per-coach building tools that previously
            had no inbound nav (audit P0: 6 dead routes). */}
        <StyleCSection title="Coach tools">
          <StyleCGroup>
            {/* Where new workouts live: in the Clients tab, Home's rows to that tab's list took it away unasked. */}
            <StyleCRow icon="barbell-outline" label="Workout builder"
              onPress={() => navigation.navigate('Templates', { screen: 'CoachWorkoutBuilder', initial: false })} />
            <StyleCRow icon="calendar-outline" label="Booking inbox"
              onPress={() => navigation.navigate(bookingTab, { screen: 'CoachBookingInbox', ...bookingInitial })} />
            <StyleCRow icon="time-outline" label="Availability" onPress={() => {
              const coachId = currentUser?.id;
              if (!coachId) {
                Alert.alert('Not signed in', 'Could not resolve your coach profile.');
                return;
              }
              navigation.navigate(bookingTab, { screen: 'CoachAvailabilityEditor', params: { coachId }, ...bookingInitial });
            }} />
            {/* S-AVAIL-122 — booking options; hidden when the backend does not offer them. */}
            <BookingOptionsEntry onOpen={() => navigation.navigate(bookingTab, { screen: 'CoachBookingOptions', ...bookingInitial })} />
            {/* S-SCHED — appointment types clients book from, and time off. */}
            <StyleCRow icon="list-outline" label="Appointment types" testID="settings-appointment-types" onPress={() => navigation.navigate(bookingTab, {
              screen: 'CoachAppointmentTypes',
              params: currentUser?.id ? { coachId: currentUser.id } : undefined,
              ...bookingInitial,
            })} />
            <StyleCRow icon="airplane-outline" label="Time off" testID="settings-time-off"
              onPress={() => navigation.navigate(bookingTab, { screen: 'CoachTimeOff', ...bookingInitial })} />
          </StyleCGroup>
        </StyleCSection>

        <BillingSection onOpenTeamProfile={() => navigation.navigate('CoachTeamProfile')} />

        <SettingsToggles settings={settings} onUpdateSetting={updateSetting} onOpenNotificationPreferences={handleOpenNotificationPreferences} />

        {/* The title comes and goes with its one row: a phone without Face ID or a fingerprint reader has neither. */}
        <BiometricUnlockSetting card around={(row) => <StyleCSection title="Security"><StyleCGroup>{row}</StyleCGroup></StyleCSection>} />

        {/* Roman P1 chat (coach surface). Entry row present ONLY when
            featureFlags.romanChat is true (default OFF) — when OFF there is no row
            and no dead-end, since the 'RomanChat' route is itself registered only
            behind the same flag (CoachNavigator). Routes into the coach surface. */}
        {featureFlags.romanChat ? (
          <StyleCSection title="Concierge">
            {/* listitem wrapper exposes list structure to assistive tech while
                the inner pressable keeps its button role + action (R3 P1-3).
                ARIA `role` is used because RN's AccessibilityRole union omits
                "listitem". */}
            <View role="list">
              <StyleCGroup>
                <View role="listitem">
                  {/* Coach register: operational, not the generic "ask anything"
                      client copy (R1 UX finding P2). */}
                  <SettingsRow face={<RomanAvatar crop="neutral" size={28} testID="coach-roman-entry-avatar" />} label="Roman"
                    detail="Ask about programming, nutrition or running your practice."
                    hint="Ask about programming, nutrition or running your practice." onPress={() => navigation.navigate('RomanChat')} />
                </View>
              </StyleCGroup>
            </View>
          </StyleCSection>
        ) : null}

        {/* iMessage-grade DM — Apple App Review 1.2 compliance. The coach must
            be able to view and undo their blocks from Settings. */}
        <StyleCSection title="Privacy">
          <StyleCGroup>
            {/* COACH-AI-CONSENT: the coach's own Roman switch (not for a sub-coach: no coach Roman routes). */}
            {currentUser?.role !== 'sub_coach' ? <CoachRomanSwitch /> : null}
            <StyleCRow icon="ban-outline" label="Blocked users" detail="Review and unblock people you've blocked from DMs"
              accessibilityHint="View and manage the users you've blocked" onPress={() => navigation.navigate('BlockedUsers')} />
            {/* Roman chat history (backend #635): a coach's own Roman chats are
                kept until they delete them or their account. Shown in builds
                where Roman exists, like the client Roman and AI row. Hidden for
                a sub-coach (C-331-3): the backend Roman routes allow student,
                coach and owner only, so a sub-coach would reach a 403. */}
            {(featureFlags.consultationOnboarding || featureFlags.romanChat) && currentUser?.role !== 'sub_coach' ? (
              <StyleCRow icon="time-outline" label="Your conversations with Roman" detail="Kept until you delete them or your account"
                accessibilityHint="See, open and delete your past conversations with Roman" testID="coach-settings-roman-conversations"
                onPress={() => navigation.navigate('RomanConversations')} />
            ) : null}
          </StyleCGroup>
        </StyleCSection>

        {bothPillars ? (
          <StyleCSection title="Cross-pillar practice">
            <StyleCGroup>
              <StyleCRow icon="git-merge-outline" label="Both pillars view" detail="Unified roster · universal search · holistic insights"
                accessibilityHint="Unified Body and Wealth roster, universal search, and cross-pillar insights"
                onPress={() => navigation.navigate('BothPillars')} />
            </StyleCGroup>
          </StyleCSection>
        ) : null}

        <DangerZone
          accountStatus={accountStatus}
          accountStatusLoading={accountStatusLoading}
          deletionBusy={deletionBusy}
          permanentDate={permanentDate}
          onOpenTrustCenter={handleOpenTrustCenter}
          onOpenDataExport={handleOpenDataExport}
          onOpenDeleteAccount={() => navigation.navigate('DeleteAccount')}
          onCancelDeletion={handleCancelDeletion}
          onSignOut={handleSignOut}
        />

        <StyleCSection title="Support">
          <StyleCGroup>
            <StyleCRow icon="chatbubble-ellipses-outline" label="Support" detail="Write to the support team."
              accessibilityHint="Opens the support page" onPress={() => navigation.navigate('SupportInbox')} />
            <SettingsRow icon="help-circle-outline" label="Help center" detail="Guides for inviting clients, billing, and troubleshooting"
              hint="Opens the help center in your browser" role="link" end="open-outline" onPress={() => void handleOpenHelp()} />
          </StyleCGroup>
        </StyleCSection>

        <StyleCGroup>
          <View style={[styleCRow.row, s.about]}>
            <Text style={s.version}>TGP Fitness v1.0.0</Text>
            <Text style={s.edition}>Coach edition</Text>
          </View>
        </StyleCGroup>
      </StyleCYouBody>

      <BioSheet bio={bio} />
      <ChangePasswordSheet open={showPasswordModal} onClose={() => setShowPasswordModal(false)} />
    </Screen>
  );
}

const s = StyleSheet.create({
  about: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  version: { ...typography.body, color: colors.ink },
  edition: { ...typography.bodySmall, color: colors.graphite },
});
