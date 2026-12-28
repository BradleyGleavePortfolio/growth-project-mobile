/**
 * NotificationPreferencesScreen — per-category notification controls.
 *
 * Phase 11 / Push Notification Taxonomy.
 *
 * Exposes four per-category toggles matching the push-channels taxonomy:
 *   - Coach Messages  (coach_direct)  — direct messages from the assigned coach
 *   - Milestones      (milestones)    — streak and PR celebrations
 *   - System          (system)        — billing and app updates
 *   - Workout reminders (workout_reminders) — C05 item 7: a note from Roman at
 *     the client's preferred training time on session days. Default on. The
 *     backend is the source of truth (workout_reminder_push/_inapp); the
 *     server value is read on mount so the switch never shows a stale state.
 *     Hidden for coach and owner accounts (reminders go to clients only).
 *   - Plan renewal offers (STORE-B2, App Store 4.5.4): the person's yes to the Day 1 and Day 7 app notifications
 *     after a plan ends. Off until the person turns it on (PATCH plan_renewal_offers; the server keeps the time of
 *     the yes in plan_renewal_offers_opt_in_at, null = no). Clients, once the server has it and the plan read
 *     carries `renewal` (the server flag is on). The Day 0 notice keeps plan_renewal_push and has no switch here.
 *     Every client route opens screens/notifications/NotificationPreferencesScreen, which carries the same switch
 *     (FR-B2 B1); words and the server field live in planRenewalOffers.ts.
 *
 * FR-B2 B2: a failed first read is told, with Try again that reads the server again; it never shows a renewal yes
 * (the row stays hidden until the server answers). An older server (no field) still hides the row.
 *
 * A failed save rolls the switch back and shows an inline notice chosen by
 * status (notificationPreferenceErrors.ts), never a generic alert.
 *
 * Preferences are persisted to AsyncStorage and synced to the backend
 * notifications preferences API where a backend field exists.
 * Additive on top of the existing Phase 9 coarse toggles in SettingsScreen.
 *
 * Accessibility: every toggle row has accessibilityLabel + accessibilityRole.
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Switch,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import HapticPressable from '../../components/HapticPressable';
import { Ionicons } from '@expo/vector-icons';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeProvider';
import type { IoniconName } from '../../types/common';
import { notificationsApi } from '../../services/api';
import { track } from '../../lib/analytics';
import { AnalyticsEvents } from '../../analytics/events';
import type { NotificationPreferenceChangedProps } from '../../analytics/events';
import { mediumTap } from '../../utils/haptics';
import { readUserCacheSync } from '../../lib/userCache';
import { NOTIF_CATEGORY_PREFS_KEY } from '../../storage/notificationCategoryPrefs';
import { usePlanRenewalGate } from './usePlanRenewalGate';
import { preferenceSaveFailureOf, PreferenceSaveFailure } from './notificationPreferenceErrors';
import { SupportEmailFallback, useSupportEmail } from '../../components/support/SupportEmailFallback';
import {
  PLAN_RENEWAL_OFFERS_COPY,
  PLAN_RENEWAL_OFFERS_WRITE_FIELD,
  planRenewalOffersForRole,
  planRenewalOffersFromServer,
} from './planRenewalOffers';

function usePreferenceColors() {
  const { semanticColors: sc } = useTheme();
  return useMemo(() => ({
    background: sc.bgPrimary, surface: sc.bgPrimary, border: sc.border,
    primary: sc.accent, white: sc.textOnAccent, textPrimary: sc.textPrimary,
    textSecondary: sc.textMuted, textMuted: sc.textMuted,
  }), [sc]);
}

// ─── Types ────────────────────────────────────────────────────────────────────

type NotifCategory = 'coach_direct' | 'workout_reminders' | 'plan_renewal' | 'milestones' | 'system';

interface CategoryPrefs {
  coach_direct: boolean;
  // Legacy storage only: no sender consumes this choice and no row exposes it.
  client_bot: boolean;
  workout_reminders: boolean;
  plan_renewal: boolean;
  milestones: boolean;
  system: boolean;
}

const DEFAULT_PREFS: CategoryPrefs = {
  coach_direct: true,
  client_bot: true,
  workout_reminders: true,
  plan_renewal: false, // STORE-B2: no yes to renewal offers until the person turns it on
  milestones: true,
  system: true,
};

// Removed by signOut() with the other session keys (LS-908R2 B-R2-1).
const STORAGE_KEY = NOTIF_CATEGORY_PREFS_KEY;

// Map from category ID to backend notification preference fields.
// Each category maps to one or more backend fields that are sent as a
// single PATCH payload. Sending multiple fields per toggle ensures
// push and in-app channels are kept in sync with a single user action.
const BACKEND_FIELD_MAP: Record<NotifCategory, Record<string, boolean>> = {
  coach_direct: { message_push: true, message_inapp: true },
  milestones: { milestone_push: true, milestone_inapp: true },
  system: { digest_email: true },
  workout_reminders: { workout_reminder_push: true, workout_reminder_inapp: true },
  // STORE-B2: the yes or no to the Day 1 and Day 7 renewal offers only; the Day 0 notice, Home's pop-up and
  // banner stay.
  plan_renewal: { [PLAN_RENEWAL_OFFERS_WRITE_FIELD]: true },
};

// Read the server value of the workout reminder toggle. Returns null when the
// response does not carry the field (older backend) so local state stands.
export function workoutRemindersFromServer(data: unknown): boolean | null {
  if (typeof data !== 'object' || data === null) return null;
  const value = (data as { workout_reminder_push?: unknown }).workout_reminder_push;
  return typeof value === 'boolean' ? value : null;
}

/**
 * B-312-2: the server value of any category, read from the first backend
 * field it maps to. Null when the response does not carry it.
 */
export function serverValueOf(category: NotifCategory, data: unknown): boolean | null {
  if (typeof data !== 'object' || data === null) return null;
  // STORE-B2: the server keeps the yes to renewal offers as a time (null = no); an older server lacks the field.
  if (category === 'plan_renewal') return planRenewalOffersFromServer(data);
  const field = Object.keys(BACKEND_FIELD_MAP[category])[0];
  const value = (data as Record<string, unknown>)[field];
  return typeof value === 'boolean' ? value : null;
}

function buildBackendPayload(category: NotifCategory, value: boolean): Record<string, boolean> {
  const template = BACKEND_FIELD_MAP[category];
  const payload: Record<string, boolean> = {};
  for (const key of Object.keys(template)) {
    payload[key] = value;
  }
  return payload;
}

// ─── Category metadata ────────────────────────────────────────────────────────

interface CategoryMeta {
  id: NotifCategory;
  label: string;
  description: string;
  icon: IoniconName;
  /** The setting in plain words, used in a failure message. */
  noun: string;
}

const CATEGORIES: CategoryMeta[] = [
  {
    id: 'coach_direct',
    noun: 'coach message',
    label: 'Coach messages',
    description: 'Direct message push and in-app alerts.',
    icon: 'person-circle-outline',
  },
  {
    id: 'workout_reminders',
    noun: 'workout reminder',
    label: 'Workout reminders',
    description: 'A short note from Roman at your preferred training time on session days.',
    icon: 'barbell-outline',
  },
  {
    id: 'plan_renewal',
    ...PLAN_RENEWAL_OFFERS_COPY,
    icon: 'refresh-circle-outline',
  },
  {
    id: 'milestones',
    noun: 'milestone',
    label: 'Milestones',
    description: 'Recorded milestone alerts.',
    icon: 'ribbon-outline',
  },
  {
    id: 'system',
    noun: 'system notification',
    label: 'System',
    description: 'Daily and weekly summary email.',
    icon: 'information-circle-outline',
  },
];

/**
 * C-312-2: workout reminders are sent to clients only (backend #609 runs them
 * for role 'student'), so coaches and owners do not see a switch that would do
 * nothing for them. While the role is not known yet the row is shown; the
 * backend still decides who gets reminders.
 */
export function categoriesForRole(role: string | null | undefined): CategoryMeta[] {
  if (typeof role === 'string' && role.length > 0 && role !== 'student') {
    return CATEGORIES.filter((c) => c.id !== 'workout_reminders' && c.id !== 'plan_renewal');
  }
  return CATEGORIES;
}

const defaultRole = (): string | null => readUserCacheSync()?.role ?? null;

// ─── Component ────────────────────────────────────────────────────────────────

export default function NotificationPreferencesScreen({
  navigation,
  role = defaultRole,
}: {
  navigation: NavigationProp<ParamListBase>;
  /** Injectable for tests; defaults to the signed-in account's cached role. */
  role?: () => string | null;
}) {
  const colors = usePreferenceColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // RENEWAL-M, STORE-B2: the plan renewal offers row only once the server carries its setting (older servers reject
  // the field)
  // and renewal is switched on: the plan read carries `renewal` only then (B1, the one phone rollout gate).
  const [renewalOnServer, setRenewalOnServer] = useState(false);
  // LO-908R2 B1: a failed plan read is read again on open and on Try again, and told while it still fails.
  const { renewalOn, gateFailed, rereadIfFailed } = usePlanRenewalGate(planRenewalOffersForRole(role()));
  const categories = useMemo(
    () => categoriesForRole(role()).filter((c) => c.id !== 'plan_renewal' || (renewalOn && renewalOnServer)),
    [role, renewalOn, renewalOnServer],
  );

  const [prefs, setPrefs] = useState<CategoryPrefs>(DEFAULT_PREFS);
  // B-312-2: the latest preferences, so every write and rollback starts from
  // what is on screen now rather than a snapshot taken by an older toggle.
  const prefsRef = useRef<CategoryPrefs>(DEFAULT_PREFS);
  // B-312-2: one write per category at a time. The ref blocks a second change
  // in the same frame; the state disables the switch until the server answers.
  const pendingRef = useRef<Set<NotifCategory>>(new Set());
  const [pending, setPending] = useState<ReadonlySet<NotifCategory>>(() => new Set());
  const [loading, setLoading] = useState(true);
  // FR-B2 B2: the last read of the server failed (offline or no answer), told with Try again.
  const [readFailed, setReadFailed] = useState(false);
  const readingRef = useRef(false);
  // LO-908R2 C1: Try again shows that it is reading.
  const [retrying, setRetrying] = useState(false);
  const [saveFailure, setSaveFailure] = useState<
    (PreferenceSaveFailure & { category: NotifCategory; attempted: boolean }) | null
  >(null);
  // A server failure offers a direct way to write to support, with the short
  // reference in the subject so support can find the request.
  const supportEmail = useSupportEmail(
    saveFailure?.reference
      ? `Notification setting, reference ${saveFailure.reference}`
      : 'Notification setting',
  );

  const commitPrefs = useCallback(async (update: (current: CategoryPrefs) => CategoryPrefs) => {
    const next = update(prefsRef.current);
    prefsRef.current = next;
    setPrefs(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Non-fatal: worst case the toggle resets on next cold start.
    }
  }, []);

  // Load persisted prefs on mount.
  const loadPrefs = useCallback(async () => {
    if (readingRef.current) return;
    readingRef.current = true;
    try {
      await rereadIfFailed();
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      let next: CategoryPrefs = raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
      try {
        const res = await notificationsApi.getPreferences();
        for (const category of CATEGORIES) {
          const server = serverValueOf(category.id, res?.data);
          if (server !== null) next = { ...next, [category.id]: server };
        }
        setRenewalOnServer(serverValueOf('plan_renewal', res?.data) !== null);
        setReadFailed(false);
      } catch {
        // Offline or no answer: the other rows keep the locally stored value; the renewal row stays hidden (never a
        // yes the server has not given) and the notice offers Try again (FR-B2 B2).
        setRenewalOnServer(false);
        setReadFailed(true);
      }
      prefsRef.current = next;
      setPrefs(next);
    } catch {
      // Fall back to defaults — preference loss is non-fatal.
    } finally {
      readingRef.current = false;
      setLoading(false);
    }
  }, [rereadIfFailed]);

  useEffect(() => {
    loadPrefs();
  }, [loadPrefs]);

  const handleToggle = useCallback(
    async (category: NotifCategory, value: boolean) => {
      // B-312-2: ignore a change while this category's last one is in flight.
      if (pendingRef.current.has(category)) return;
      pendingRef.current.add(category);
      setPending(new Set(pendingRef.current));
      mediumTap();
      setSaveFailure(null);
      const previousValue = prefsRef.current[category];

      try {
        // Optimistic update of this category only, persisted locally.
        await commitPrefs((current) => ({ ...current, [category]: value }));

        // Sync to backend. On failure, roll back this category only (a newer
        // change to another category stands) and say what happened.
        try {
          await notificationsApi.updatePreferences(buildBackendPayload(category, value));
        } catch (err: unknown) {
          await commitPrefs((current) => ({ ...current, [category]: previousValue }));
          // B-312-1: say what happened and what to do next, by status.
          const noun = CATEGORIES.find((c) => c.id === category)?.noun ?? 'notification';
          const failure = preferenceSaveFailureOf(err, noun);
          setSaveFailure({ ...failure, category, attempted: value });
          // B-312-2: when the write may still have reached the server (no
          // response, or an unexpected answer), show the server's value.
          if (failure.kind === 'offline' || failure.kind === 'server') {
            try {
              const res = await notificationsApi.getPreferences();
              const server = serverValueOf(category, res?.data);
              if (server !== null) {
                await commitPrefs((current) => ({ ...current, [category]: server }));
              }
            } catch {
              // Still unreachable: the rolled-back value and the notice stand.
            }
          }
        }

        // Analytics.
        const props: NotificationPreferenceChangedProps = { category, enabled: value };
        track(AnalyticsEvents.NOTIFICATION_PREFERENCE_CHANGED, { ...props });
      } finally {
        pendingRef.current.delete(category);
        setPending(new Set(pendingRef.current));
      }
    },
    [commitPrefs],
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.topBar}>
        <HapticPressable
          intent="light"
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </HapticPressable>
        <Text style={styles.topTitle}>Notification categories</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.intro}>
          Choose which alerts to receive.
        </Text>

        {readFailed || gateFailed || retrying ? (
          <View style={styles.notice} accessibilityLiveRegion="polite" testID="notif-pref-read-error">
            <Ionicons name="cloud-offline-outline" size={18} color={colors.textPrimary} style={styles.noticeIcon} />
            <View style={styles.noticeBody}>
              <Text selectable style={styles.noticeText}>
                Notification preferences could not be loaded. Check your connection, then try again.
              </Text>
              <View style={styles.noticeActions}>
                <HapticPressable
                  onPress={() => {
                    setRetrying(true);
                    void loadPrefs().finally(() => setRetrying(false));
                  }}
                  disabled={retrying}
                  accessibilityRole="button"
                  accessibilityLabel="Try again"
                  accessibilityState={{ disabled: retrying, busy: retrying }}
                  testID="notif-pref-read-error-retry"
                  style={styles.noticeAction}
                >
                  {retrying ? (
                    <ActivityIndicator color={colors.primary} accessibilityLabel="Loading preferences" />
                  ) : (
                    <Text style={styles.noticeActionText}>Try again</Text>
                  )}
                </HapticPressable>
              </View>
            </View>
          </View>
        ) : null}

        <Text style={[styles.overline, (readFailed || gateFailed || retrying) && styles.overlineAfterNotice]}>Categories</Text>
        <View style={styles.card}>
          {categories.map((cat, idx) => (
            <View
              key={cat.id}
              style={[styles.row, idx < categories.length - 1 && styles.rowDivider]}
            >
              <View style={styles.rowLeft}>
                <Ionicons
                  name={cat.icon}
                  size={20}
                  color={prefs[cat.id] ? colors.primary : colors.textMuted}
                  style={styles.rowIcon}
                />
                <View style={styles.rowText}>
                  <Text style={styles.rowLabel}>{cat.label}</Text>
                  <Text style={styles.rowDesc}>{cat.description}</Text>
                </View>
              </View>
              <Switch
                style={{ minHeight: 44 }}
                value={prefs[cat.id]}
                onValueChange={(v) => handleToggle(cat.id, v)}
                disabled={pending.has(cat.id)}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor={colors.white}
                accessibilityRole="switch"
                accessibilityLabel={cat.id === 'coach_direct' ? 'Coach Messages' : cat.label}
                accessibilityState={{ checked: prefs[cat.id], disabled: pending.has(cat.id), busy: pending.has(cat.id) }}
              />
            </View>
          ))}
        </View>

        {saveFailure ? (
          <View
            style={styles.notice}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID="notif-pref-save-error"
          >
            <Ionicons
              name="alert-circle-outline"
              size={18}
              color={colors.textPrimary}
              style={styles.noticeIcon}
            />
            <View style={styles.noticeBody}>
              <Text selectable style={styles.noticeText} testID="notif-pref-save-error-text">
                {saveFailure.message}
              </Text>
              {/* A working next action for every failure the user can act on.
                  Signed out has none here: the app is already returning to
                  sign-in. */}
              {saveFailure.kind !== 'signed_out' ? (
                <View style={styles.noticeActions}>
                  <HapticPressable
                    onPress={() => handleToggle(saveFailure.category, saveFailure.attempted)}
                    accessibilityRole="button"
                    accessibilityLabel={`Try saving the ${
                      CATEGORIES.find((c) => c.id === saveFailure.category)?.noun ?? 'notification'
                    } setting again`}
                    testID="notif-pref-save-error-retry"
                    style={styles.noticeAction}
                  >
                    <Text style={styles.noticeActionText}>Try again</Text>
                  </HapticPressable>
                  {saveFailure.kind === 'server' ? (
                    <HapticPressable
                      onPress={() => {
                        void supportEmail.open();
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Write to support"
                      testID="notif-pref-save-error-support"
                      style={styles.noticeAction}
                    >
                      <Text style={styles.noticeActionText}>Write to support</Text>
                    </HapticPressable>
                  ) : null}
                </View>
              ) : null}
              {saveFailure.kind === 'server' ? (
                <SupportEmailFallback
                  handle={supportEmail}
                  textStyle={styles.noticeText}
                  linkColor={colors.primary}
                  testID="notif-pref-support-fallback"
                />
              ) : null}
            </View>
          </View>
        ) : null}

        <Text style={styles.footnote}>
          The System switch controls daily and weekly summary email.
        </Text>
      </ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

function makeStyles(colors: ReturnType<typeof usePreferenceColors>) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.background,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 56,
      paddingBottom: 12,
      backgroundColor: colors.background,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    backBtn: {
      width: 44,
      height: 44,
      justifyContent: 'center',
      alignItems: 'center',
    },
    topTitle: {
      flex: 1, textAlign: 'center',
      fontSize: 26,
      fontFamily: 'CormorantGaramond_400Regular',
      color: colors.textPrimary,
    },
    content: {
      padding: 20,
      paddingBottom: 40,
    },
    notice: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: 12,
      padding: 12,
      borderRadius: 4,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    noticeIcon: {
      marginRight: 8,
      marginTop: 1,
    },
    noticeBody: {
      flex: 1,
    },
    noticeActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginTop: 8,
    },
    noticeAction: {
      minHeight: 44,
      justifyContent: 'center',
      marginRight: 20,
    },
    noticeActionText: {
      fontSize: 14,
      lineHeight: 20,
      fontFamily: 'Inter_600SemiBold',
      color: colors.primary,
    },
    noticeText: {
      fontSize: 14,
      lineHeight: 20,
      fontFamily: 'Inter_400Regular',
      color: colors.textPrimary,
    },
    intro: {
      fontSize: 14,
      fontFamily: 'Inter_400Regular',
      color: colors.textSecondary,
      lineHeight: 22,
      marginBottom: 20,
    },
    card: {
      backgroundColor: colors.surface,
      overflow: 'hidden',
      marginBottom: 16,
    },
    overline: { fontFamily: 'Inter_500Medium', fontSize: 11, letterSpacing: 1.8, textTransform: 'uppercase', color: colors.textMuted, marginBottom: 8 },
    overlineAfterNotice: { marginTop: 20 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 14,
      paddingHorizontal: 0,
    },
    rowDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowLeft: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      flex: 1,
      marginRight: 12,
    },
    rowIcon: {
      marginTop: 2,
      marginRight: 12,
    },
    rowText: {
      flex: 1,
    },
    rowLabel: {
      fontSize: 15,
      fontFamily: 'Inter_500Medium',
      color: colors.textPrimary,
      marginBottom: 2,
    },
    rowDesc: {
      fontSize: 13,
      fontFamily: 'Inter_400Regular',
      color: colors.textMuted,
      lineHeight: 18,
    },
    footnote: {
      fontSize: 13,
      fontFamily: 'Inter_400Regular',
      color: colors.textMuted,
      lineHeight: 18,
      marginTop: 4,
    },
  });
}
