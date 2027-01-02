import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  Modal,
  ScrollView,
} from 'react-native';
import MonogramBadge from '../../components/community/coach/MonogramBadge';
import HapticPressable from '../../components/HapticPressable';
import { Ionicons } from '@expo/vector-icons';
import { useCurrentUser } from '../../hooks/useCurrentUser';
// Security: sign-out now flows through authActions which clears tokens,
// AsyncStorage, and notifies the auth event emitter — replacing the old
// useAuthStore.signOut() which only cleared tokens as a side effect.
import { signOut, prepareSignOutConfirm } from '../../services/authActions';
import { useSettings } from '../../hooks/useSettings';
import { readDayOneAnswers, type DayOneCheckInTime } from '../day-one/answers';
import { profileApi, notificationsApi } from '../../services/api';

import { mediumTap, warningTap, successTap } from '../../utils/haptics';
import { updateSupabasePassword } from '../../utils/supabaseAuth';
import { cancelFastEndAlert } from '../../utils/fastingAlert';
import { useTheme, ThemeColors } from '../../theme/ThemeProvider';
import { errorMessage } from '../../types/common';
import BiometricUnlockSetting from '../../components/BiometricUnlockSetting';
import { SignOutButton } from '../../components/SignOutButton';
import ClientTutorialSetting from './settings/ClientTutorialSetting';
import { featureFlags } from '../../config/featureFlags';
import { coachSharingCopy } from '../../components/coachSharing/coachSharingCopy';
import { readCoachSharing } from '../../api/coachSharingApi';
import { useFocusEffect, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { colors as palette, layout, radius, typography, withAlpha, type SemanticTokens } from '../../theme/tokens';
import { PrimaryButton, Screen, useWindowInsets } from '../../ui';
import {
  StyleCGroup, StyleCInput, StyleCProblem, StyleCRow, StyleCRowIcon, StyleCSwitchRow, StyleCYouBar, StyleCYouBody, StyleCYouMasthead,
  styleCRow, styleCYouContent,
} from '../../ui/layout/StyleCYouPage';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import SettingsSection from './settings/SettingsSection';
import { preferenceSaveFailureOf } from '../settings/notificationPreferenceErrors';
import { clientPrivacyText } from '../../lib/ai/aiCoachless';
import { nameOrNull } from '../../utils/userName';
import { appVersionLine } from '../../utils/appVersion';

// Same rules and wording as ResetPasswordScreen checkPassword and sign-up
// (backend RegisterDto); first failure only. checkPassword is local to that
// screen, so the four rules are repeated here.
function newPasswordProblem(value: string): string | null {
  if (value.length < 8) return 'At least 8 characters.';
  if (!/[A-Z]/.test(value)) return 'At least one uppercase letter.';
  if (!/[0-9]/.test(value)) return 'At least one number.';
  if (!/[^A-Za-z0-9]/.test(value)) return 'At least one special character.';
  return null;
}

// Switches saved on the server: each says what it controls and writes the
// columns the backend really reads (digest.service.ts reads digest_email;
// the missed check-in nudge reads nudge_missed_checkin_*). The old
// daily_checkin_enabled / weekly_summary_enabled columns are mirrored only.
type ServerSwitchKey = 'dailyCheckin' | 'weeklySummary';
const SERVER_SWITCHES: Record<ServerSwitchKey, {
  noun: string;
  read: (row: Record<string, unknown>) => boolean;
  patch: (on: boolean) => Record<string, boolean>;
}> = {
  dailyCheckin: {
    noun: 'check-in reminder',
    read: (row) => row.nudge_missed_checkin_push !== false || row.nudge_missed_checkin_inapp !== false,
    patch: (on) => {
      const fields: Record<string, boolean> = {
        nudge_missed_checkin_push: on, nudge_missed_checkin_inapp: on, daily_checkin_enabled: on,
      };
      // Off also stops the email copy; on leaves that choice as it was.
      if (!on) fields.nudge_missed_checkin_email = false;
      return fields;
    },
  },
  weeklySummary: {
    noun: 'summary email',
    read: (row) => row.digest_email !== false,
    patch: (on) => ({ digest_email: on, weekly_summary_enabled: on }),
  },
};

export default function SettingsScreen({ navigation }: { navigation: NavigationProp<ParamListBase> }) {
  const { colors, semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(colors, sc), [colors, sc]);
  const currentUser = useCurrentUser();
  // signOut imported directly — no store wiring needed.
  const { settings, updateSetting } = useSettings();
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  // The password that was sent and got no answer: "the same as your current one" then means that it was set.
  const unsurePassword = useRef('');
  // Goes on with every Close: a password that was not sent yet is not sent then.
  const passwordTurn = useRef(0);
  const typedPassword = useRef('');
  typedPassword.current = newPassword;
  const [checkInChoice, setCheckInChoice] = useState<{
    userId: string; time: DayOneCheckInTime;
  } | null>(null);
  const [serverSwitches, setServerSwitches] = useState<Partial<Record<ServerSwitchKey, boolean>>>({});
  const [notificationError, setNotificationError] = useState('');

  // The switches show the saved server values, not this phone's defaults.
  useEffect(() => {
    let live = true;
    notificationsApi.getPreferences()
      .then((res: { data?: unknown }) => {
        const row = res?.data;
        if (!live || !row || typeof row !== 'object') return;
        const saved = row as Record<string, unknown>;
        // A switch changed before this read finished keeps the newer choice.
        setServerSwitches((current) => ({
          dailyCheckin: SERVER_SWITCHES.dailyCheckin.read(saved),
          weeklySummary: SERVER_SWITCHES.weeklySummary.read(saved),
          ...current,
        }));
      })
      .catch((err: unknown) => {
        console.warn('SettingsScreen: notification preferences did not load', errorMessage(err));
      });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let mounted = true;
    const userId = currentUser?.id;
    setCheckInChoice(null);
    if (userId) {
      void readDayOneAnswers(userId).then((answers) => {
        if (mounted && answers?.checkInTime) {
          setCheckInChoice({ userId, time: answers.checkInTime });
        }
      });
    }
    return () => { mounted = false; };
  }, [currentUser?.id]);

  // K1-14 (owner "hide until they have a coach"): the Coach sharing row follows the server (GET /consent/me, the read
  // Coach sharing makes; 400 = none), read each time Settings comes into view (back from Add a coach code, another tab
  // or screen). Until the first answer it follows the account's own coach link, as Trust Center does; a failed read
  // keeps the last answer.
  const [serverHasCoach, setServerHasCoach] = useState<boolean | null>(null);
  const hasCoach = serverHasCoach ?? !!currentUser?.coach_id;
  useFocusEffect(useCallback(() => {
    if (!currentUser?.id) return undefined;
    let live = true;
    void readCoachSharing().then((read) => {
      if (live && read.kind !== 'error') setServerHasCoach(read.kind === 'ok');
    });
    return () => { live = false; };
  }, [currentUser?.id]));

  const checkInTime = checkInChoice?.userId === currentUser?.id ? checkInChoice?.time : null;
  const checkInLabel = checkInTime
    ? `${checkInTime.hour % 12 || 12}:${String(checkInTime.minute).padStart(2, '0')} ${checkInTime.hour < 12 ? 'AM' : 'PM'}`
    : null;

  const closePassword = () => {
    passwordTurn.current += 1;
    unsurePassword.current = '';
    setShowPasswordModal(false);
    setPasswordError('');
    setNewPassword('');
    setConfirmPassword('');
  };
  const passwordChanged = (close: boolean) => {
    successTap();
    if (close) closePassword();
    Alert.alert('Password updated', 'Your password has been changed.');
  };
  const handleChangePassword = async () => {
    setPasswordError('');
    const problem = newPasswordProblem(newPassword);
    if (problem) {
      setPasswordError(problem);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }
    setPasswordBusy(true);
    const turn = passwordTurn.current;
    const result = await updateSupabasePassword(newPassword, {
      left: () => passwordTurn.current !== turn,
      onLate: () => passwordChanged(typedPassword.current === newPassword),
    });
    setPasswordBusy(false);
    if (!result.ok && !(result.same && unsurePassword.current === newPassword)) {
      if (result.unsure) unsurePassword.current = newPassword;
      setPasswordError(result.message);
      return;
    }
    passwordChanged(true);
  };

  const handleSignOut = async () => {
    // SESSION-KEEP-130: one try to send what is waiting on this phone first;
    // the confirm names anything still unsent (sign-out removes it).
    const message = await prepareSignOutConfirm(currentUser?.id);
    if (message === null) return; // a confirm is already on its way
    Alert.alert('Sign out', message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () => {
          warningTap();
          signOut();
        },
      },
    ]);
  };

  // Map client setting keys to backend profile fields
  const PROFILE_KEY_MAP: Partial<Record<keyof import('../../hooks/useSettings').ClientSettings, string>> = {
    mealsPerDay: 'meals_per_day',
    waterGoalOz: 'water_goal_oz',
  };

  const handleProfileSettingUpdate = <K extends keyof import('../../hooks/useSettings').ClientSettings>(
    key: K,
    value: import('../../hooks/useSettings').ClientSettings[K],
  ) => {
    updateSetting(key, value);
    const backendKey = PROFILE_KEY_MAP[key];
    if (backendKey) {
      profileApi
        .update({ [backendKey]: value })
        .catch((err: unknown) => {
          console.warn('SettingsScreen: failed to sync profile setting', key, errorMessage(err));
        });
    }
  };

  // Fasting alerts are scheduled on this phone (utils/notifications.ts reads
  // the local setting); fasting_enabled is a server mirror nothing reads.
  const NOTIFICATION_KEY_MAP: Partial<Record<keyof import('../../hooks/useSettings').ClientSettings, string>> = {
    fastingAlerts: 'fasting_enabled',
  };

  const handleNotificationToggle = <K extends keyof import('../../hooks/useSettings').ClientSettings>(
    key: K,
    value: import('../../hooks/useSettings').ClientSettings[K],
  ) => {
    updateSetting(key, value);
    const backendKey = NOTIFICATION_KEY_MAP[key];
    if (backendKey) {
      notificationsApi
        .updatePreferences({ [backendKey]: value })
        .catch((err: unknown) => {
          console.warn('SettingsScreen: failed to sync notification pref', key, errorMessage(err));
        });
    }
  };

  // Off also cancels the alert already set for a fast that is running now
  // (new fasts are gated in utils/notifications.ts scheduleFastingAlert).
  const handleFastingAlertsToggle = (value: boolean) => {
    handleNotificationToggle('fastingAlerts', value);
    if (!value && currentUser?.id) void cancelFastEndAlert(currentUser.id);
  };

  const serverSwitchOn = (key: ServerSwitchKey) => serverSwitches[key] ?? settings[key];

  // A failed save puts the switch back and says so (FW-ACCOUNT U9).
  const handleServerToggle = async (key: ServerSwitchKey, value: boolean) => {
    const previous = serverSwitchOn(key);
    setNotificationError('');
    setServerSwitches((current) => ({ ...current, [key]: value }));
    try {
      await notificationsApi.updatePreferences(SERVER_SWITCHES[key].patch(value));
      updateSetting(key, value);
    } catch (err: unknown) {
      setServerSwitches((current) => ({ ...current, [key]: previous }));
      setNotificationError(preferenceSaveFailureOf(err, SERVER_SWITCHES[key].noun).message);
    }
  };

  const stepper = (value: number, less: string, more: string, step: (sign: 1 | -1) => void) => (
    <View style={styles.stepper}>
      <HapticPressable intent="light" onPress={() => step(-1)} style={styles.stepBtn} accessibilityLabel={less}>
        <Ionicons name="remove" size={18} color={colors.textPrimary} />
      </HapticPressable>
      <Text style={styles.stepValue}>{value}</Text>
      <HapticPressable intent="light" onPress={() => step(1)} style={styles.stepBtn} accessibilityLabel={more}>
        <Ionicons name="add" size={18} color={colors.textPrimary} />
      </HapticPressable>
    </View>
  );

  const stepMeals = (delta: number) => {
    const next = Math.min(6, Math.max(2, settings.mealsPerDay + delta));
    mediumTap();
    handleProfileSettingUpdate('mealsPerDay', next);
  };

  const stepWater = (delta: number) => {
    const next = Math.min(200, Math.max(40, settings.waterGoalOz + delta));
    handleProfileSettingUpdate('waterGoalOz', next);
  };

  // CLIENT-NAME-M (FIX-1095-1 b): the account's address, or its part before the at sign, is no name (userName.ts).
  const name = nameOrNull(currentUser?.name, currentUser?.email);
  const initial = name?.charAt(0).toUpperCase() || '';
  // The password sheet grows with its words, up to the status bar and no further.
  const windowTop = useWindowInsets().top;

  return (
    <Screen edges={['top']} testID="settings-screen" contentStyle={styleCYouContent}
      header={<StyleCYouBar onBack={() => navigation.goBack()} />}>
      <StyleCYouMasthead title="Settings" line="Account, privacy and this phone" />
      <StyleCYouBody>
        <SettingsSection title="Account" id="account">
          <StyleCGroup>
            {initial ? (
              <View style={styles.initial}>
                <MonogramBadge personId={currentUser?.id} name={name ?? ''} tile={styles.avatar}>
                  <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <Text maxFontSizeMultiplier={1.4} style={styles.avatarText}>{initial}</Text>
                  </View>
                </MonogramBadge>
              </View>
            ) : null}
            <StyleCRow icon="person-outline" label="Name" value={name || 'No name set'} />
            <StyleCRow icon="mail-outline" label="Email" detail={currentUser?.email} />
            {currentUser && !currentUser.coach_id ? (
              <StyleCRow icon="person-add-outline" label="Add a coach code" detail="Connect this account to a coach." testID="settings-add-coach-code"
                onPress={() => navigation.navigate('AddCoachCode')} />
            ) : null}
            <StyleCRow icon="lock-closed-outline" label="Change password" onPress={() => setShowPasswordModal(true)} />
          </StyleCGroup>
          <StyleCGroup>
            <StyleCSwitchRow label="Haptics enabled" on={settings.hapticsEnabled} onChange={(v) => updateSetting('hapticsEnabled', v)} />
            <BiometricUnlockSetting card />
          </StyleCGroup>
          <StyleCGroup>
            {/* Settings > Account > Delete account (D2 contract wording). */}
            <HapticPressable
              intent="warning"
              style={styleCRow.row}
              onPress={() => navigation.navigate('DeleteAccount')}
              accessibilityRole="button"
              accessibilityLabel="Delete account"
              testID="settings-delete-account"
              accessibilityHint="Opens the account deletion screen with a 14-day grace period"
            >
              <StyleCRowIcon name="trash-outline" color={colors.error} />
              <Text maxFontSizeMultiplier={2} style={[styleCRow.label, styles.fill, { color: colors.error }]}>Delete account</Text>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </HapticPressable>
          </StyleCGroup>
        </SettingsSection>

        <SettingsSection title="Training and food" id="training-food">
          <StyleCGroup>
            <StyleCRow label="Meals per day" wide
              trailing={stepper(settings.mealsPerDay, 'Decrease meals per day', 'Increase meals per day', stepMeals)} />
            <StyleCRow label="Water goal (fl oz)" wide
              trailing={stepper(settings.waterGoalOz, 'Decrease water goal', 'Increase water goal', (sign) => stepWater(sign * 10))} />
          </StyleCGroup>
        </SettingsSection>

        <SettingsSection title="Notifications" id="notifications">
          <StyleCGroup>
            <StyleCSwitchRow label="Check-in reminders" detail="A reminder after two days without a check-in."
              on={serverSwitchOn('dailyCheckin')} onChange={(v) => { void handleServerToggle('dailyCheckin', v); }} />
            {checkInLabel ? (
              <StyleCRow label="Check-in time" detail="The time you plan to check in each day." value={checkInLabel} />
            ) : null}
            <StyleCSwitchRow label="Fasting alerts" detail="A notification on this phone when your fasting window ends."
              on={settings.fastingAlerts} onChange={handleFastingAlertsToggle} />
            <StyleCSwitchRow label="Summary emails" detail="Progress summaries sent to your email."
              on={serverSwitchOn('weeklySummary')} onChange={(v) => { void handleServerToggle('weeklySummary', v); }} />
          </StyleCGroup>
          {notificationError ? <StyleCProblem live="polite">{notificationError}</StyleCProblem> : null}
          {/* Audit P1: the canonical NotificationPreferences screen (every channel). */}
          <StyleCGroup>
            <StyleCRow icon="notifications-outline" label="Notification preferences" onPress={() => navigation.navigate('NotificationSettings')}
              accessibilityHint="Opens detailed channel and quiet-hour controls" />
          </StyleCGroup>
        </SettingsSection>

        <SettingsSection title="Privacy and data" id="privacy">
          <StyleCGroup>
            <StyleCRow icon="shield-checkmark-outline" label="Trust & Privacy" detail="How your data is protected." onPress={() => navigation.navigate('TrustCenter')}
              accessibilityHint="Opens the Trust Center with security details and privacy controls" />
            {/* B-SHARE-127: which logs the coach can see (four toggles). */}
            {hasCoach ? (
              <StyleCRow icon="share-outline" label={coachSharingCopy.settingsRow} onPress={() => navigation.navigate('CoachSharing')}
                accessibilityHint={coachSharingCopy.settingsRowHint} testID="settings-coach-sharing" />
            ) : null}
            {/* Apple 1.2: blocks can be seen and undone from Settings. */}
            <StyleCRow icon="ban-outline" label="Blocked users" onPress={() => navigation.navigate('BlockedUsers')}
              accessibilityHint="View and manage the users you have blocked" />
            {/* Phase 10: GDPR Article 20 data portability */}
            <StyleCRow icon="download-outline" label="My data" detail="Request a copy of your data." onPress={() => navigation.navigate('DataExport')}
              accessibilityHint="Download a copy of your personal data" />
          </StyleCGroup>
        </SettingsSection>

        {featureFlags.consultationOnboarding || featureFlags.romanChat ? (
          <SettingsSection title="Roman" id="roman">
            <StyleCGroup>
              <StyleCRow icon="chatbubble-ellipses-outline" label="Roman and AI" onPress={() => navigation.navigate('RomanAiConsent')}
                accessibilityHint={clientPrivacyText("Allow or withdraw Roman and your coach's AI tools using your information") || undefined}
                testID="settings-roman-ai" />
            </StyleCGroup>
          </SettingsSection>
        ) : null}

        <SettingsSection title="Support" id="support">
          <StyleCGroup>
            <StyleCRow icon="help-buoy-outline" label="Support" detail="Write to the support team." onPress={() => navigation.navigate('SupportInbox')}
              accessibilityHint="Opens the support page" />
            <ClientTutorialSetting />
          </StyleCGroup>
        </SettingsSection>

        <SignOutButton onPress={() => { void handleSignOut(); }} />

        <SettingsSection title="About" id="about">
          <StyleCGroup>
            <View style={[styleCRow.row, styles.about]}>
              <Text style={styles.aboutText}>{appVersionLine()}</Text>
              <Text style={styles.aboutSub}>A daily practice.</Text>
            </View>
          </StyleCGroup>
        </SettingsSection>
      </StyleCYouBody>

      {/* Password Modal */}
      <Modal visible={showPasswordModal} transparent animationType="slide">
        <KeyboardAvoidingView style={[styles.modalOverlay, { paddingTop: windowTop }]}>
          <View style={styles.modalSheet}>
            <View testID="password-grabber" style={styles.grab} />
            <View style={styles.modalHeader}>
              <Text maxFontSizeMultiplier={1.4} style={styles.modalTitle}>Change password</Text>
              <HapticPressable
                intent="light"
                style={styles.modalClose}
                onPress={closePassword}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={24} color={colors.textPrimary} />
              </HapticPressable>
            </View>
            {/* On a short phone with large text these scroll above the keyboard, under a title and a Close that stay. */}
            <ScrollView style={styles.modalBody} contentContainerStyle={styles.modalBodyEnd} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false}>
              <StyleCInput
                placeholder="New password"
                secureTextEntry
                value={newPassword}
                onChangeText={setNewPassword}
                accessibilityLabel="New password"
                textContentType="newPassword"
              />
              <StyleCInput
                placeholder="Confirm new password"
                secureTextEntry
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                accessibilityLabel="Confirm new password"
                textContentType="newPassword"
              />
              <Text style={styles.hint}>
                At least 8 characters, with an uppercase letter, a number and a special character.
              </Text>
              {passwordError ? (
                <StyleCProblem live="assertive">{passwordError}</StyleCProblem>
              ) : null}
              <PrimaryButton label="Update password" onPress={() => { void handleChangePassword(); }}
                loading={passwordBusy} style={styles.saveBtn} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const makeStyles = (colors: ThemeColors, sc: SemanticTokens) =>
  StyleSheet.create({
  fill: { flex: 1 },
  // C_profile: the 64 pt forest round with a light serif initial, first in the card.
  initial: { padding: 16 },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: radius.chip,
    backgroundColor: sc.surface.forestBand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    ...typography.h2,
    color: sc.textOnAccent,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBtn: {
    width: layout.touchMin,
    height: layout.touchMin,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepValue: {
    ...typography.h3,
    fontVariant: ['lining-nums', 'tabular-nums'],
    color: colors.textPrimary,
    minWidth: 40,
    textAlign: 'center',
  },
  about: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
  },
  aboutText: {
    ...typography.bodyMd,
    lineHeight: 22,
    color: colors.textPrimary,
  },
  aboutSub: {
    ...typography.bodySmall,
    color: palette.graphite,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: withAlpha(colors.textPrimary, 0.42),
    justifyContent: 'flex-end',
  },
  // The sheet of StyleCSheet (StyleCPage.tsx) with room for two fields.
  modalSheet: {
    flexShrink: 1,
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: layout.gutter,
    paddingTop: 10,
  },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: radius.chip, backgroundColor: colors.border },
  modalBody: { flexGrow: 0 },
  modalBodyEnd: { paddingBottom: 40, gap: 12 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 12,
  },
  modalTitle: {
    ...typography.h2,
    flexShrink: 1,
    color: colors.textPrimary,
  },
  modalClose: { width: layout.touchMin, height: layout.touchMin, alignItems: 'flex-end', justifyContent: 'center' },
  hint: {
    ...typography.bodySmall,
    color: palette.graphite,
  },
  saveBtn: { marginTop: 8 },
  });
