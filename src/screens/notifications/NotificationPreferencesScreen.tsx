// Phase 9 — NotificationPreferencesScreen.
//
// Lets the user control:
//   - Per-kind, per-channel toggles (email / push / in-app) for the kinds
//     the backend has a switch for (KIND_PREFS_PREFIX)
//   - Mute-all toggle (overrides everything)
//   - Quiet hours (QUIET-PICK, the owner's #DYN-E121): off until the person
//     switches them on, then From and To in the phone's own picker. A server
//     from before that keeps one window for everybody: the page says so.
//
// All toggles have a label and a 1-sentence explanation of what they control.
// Preferences are saved on change: each toggle PATCHes only what changed.
// B-341-1: one save at a time; the switches wait while it is in flight, so a
// reply or a rollback never overwrites a later change.
// B-341-2: a failed save says what happened by status (offline, signed out,
// busy, server with a reference and the support address), the same rules as
// Settings > Notifications (notificationPreferenceErrors.ts).
// FR-B2 B1 (STORE-B2, App Store 4.5.4): every client route to notification
// settings opens this screen, so the plan renewal offers switch is here. It
// shows only when the server sends its field (an older server keeps it hidden)
// and the entitlement read carries `renewal`; it starts at the server's answer
// and is never on before the server says so. A failed read is the failed-load
// state below, whose Try again reads both again. Mute all does not hide or lock
// it: the yes can always be taken back.
// BELL-C-M (C4 Style C, C_settings): the notifications list's masthead over the paper page in every state, white
// grouped cards, one line per switch. The look only.

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Switch,
  useWindowDimensions,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeProvider';
import {
  NotificationPreferences,
  NotificationKind,
  NotificationChannel,
  QuietHours,
  KIND_PREFS_PREFIX,
  fetchNotificationPreferences,
  saveNotificationPreferences,
} from '../../services/notificationsApi';
import { preferenceSaveFailureOf } from '../settings/notificationPreferenceErrors';
import { notificationsApi } from '../../services/api';
import { readUserCacheSync } from '../../lib/userCache';
import { usePlanRenewalGate } from '../settings/usePlanRenewalGate';
import {
  PLAN_RENEWAL_OFFERS_COPY,
  PLAN_RENEWAL_OFFERS_WRITE_FIELD,
  planRenewalOffersForRole,
  planRenewalOffersFromServer,
} from '../settings/planRenewalOffers';
import HapticPressable from '../../components/HapticPressable';
import { PhonePicker } from '../../ui/pickers/PhonePicker';
import { timeCode, timeWord, toWheels } from '../coach/calendar/pickHours';
import { Screen } from '../../ui';
import { StyleCLoadingLines, StyleCMastheadView, StyleCPaper, useStyleCScreen } from '../../ui/layout/StyleCPage';
import { MastheadBand, mast } from '../client/workouts/workoutStyleC';
import { GROUND, HEADLINE_MAX, LABEL_MAX, STACK_FROM } from './ground';
import { colors as palette, layout, radius, typography } from '../../theme/tokens';

function usePreferenceColors() {
  const { semanticColors: sc, colorScheme } = useTheme();
  return useMemo(() => {
    // Body and small grey text on light ground is graphite (owner #168-13); a dark scheme keeps the theme's.
    const small = colorScheme === 'dark' ? sc.textMuted : palette.graphite;
    return {
      background: sc.bgPrimary, card: sc.bgSurface, border: sc.border,
      primary: sc.accent, textOnPrimary: sc.textOnAccent, switchOff: sc.data.planned,
      textPrimary: sc.textPrimary, textSecondary: small, textMuted: small,
    };
  }, [sc, colorScheme]);
}

// ─── Copy table ───────────────────────────────────────────────────────────────
// Every toggle must have a label and a 1-sentence explanation.

const KIND_COPY: Record<NotificationKind, { label: string; description: string }> = {
  coach: {
    label: 'Coach messages',
    description: 'Sent when your coach writes a note, approves a task, or posts a check-in reply.',
  },
  milestone: {
    label: 'Milestones',
    description: 'Alerts for recorded milestones.',
  },
  check_in: {
    label: 'Check-in reminders',
    description: 'Reminders for a missed check-in.',
  },
  message: {
    label: 'Direct messages',
    description: 'Sent when a new direct message arrives in your coaching inbox.',
  },
  build_week: {
    label: 'Build week gates',
    description: 'Notifies you when a coach approves a gated day and the next day unlocks.',
  },
  system: {
    label: 'Platform updates',
    description: 'Sent for account changes, terms updates, and service announcements.',
  },
  reminder: {
    label: 'Habit reminders',
    description: 'Sent when a tracked habit (weight, water, meal log) has not been recorded.',
  },
  tip: {
    label: 'Coaching tips',
    description: 'Periodic short-form guidance from the platform based on your current program.',
  },
};

const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  email:  'Email',
  push:   'Push',
  in_app: 'In-app',
};

// ─── Sub-components ───────────────────────────────────────────────────────────

interface SectionHeaderProps {
  title: string;
}

function SectionHeader({ title }: SectionHeaderProps) {
  const colors = usePreferenceColors();
  return (
    <Text maxFontSizeMultiplier={LABEL_MAX} style={[rowStyles.section, { color: colors.textMuted }]} accessibilityRole="header">
      {title}
    </Text>
  );
}

/** A white grouped card (radius 16, hairline edge). */
function Card({ children, testID }: { children: React.ReactNode; testID?: string }) {
  const colors = usePreferenceColors();
  return <View testID={testID} style={[rowStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>{children}</View>;
}

interface ToggleRowProps {
  label: string;
  description?: string;
  value: boolean;
  disabled?: boolean;
  onValueChange: (v: boolean) => void;
  accessibilityLabel: string;
  /** A line above: the row follows another in its card. */
  ruled?: boolean;
}

/** One line: the words at the left, the forest switch at the right (under a described row's words at the largest text). */
function ToggleRow({ label, description, value, disabled, onValueChange, accessibilityLabel, ruled }: ToggleRowProps) {
  const colors = usePreferenceColors();
  const stacked = useWindowDimensions().fontScale >= STACK_FROM && !!description;
  return (
    <View style={[rowStyles.row, stacked && rowStyles.stacked, ruled && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
      <View style={[rowStyles.text, !stacked && rowStyles.beside]}>
        <Text maxFontSizeMultiplier={LABEL_MAX} style={[description ? rowStyles.label : rowStyles.channel, { color: colors.textPrimary }]}>{label}</Text>
        {description ? <Text style={[rowStyles.description, { color: colors.textSecondary }]}>{description}</Text> : null}
      </View>
      <Switch
        style={[{ minHeight: 44 }, stacked && rowStyles.stackedSwitch]}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="switch"
        trackColor={{ false: colors.switchOff, true: colors.primary }}
        thumbColor={Platform.OS === 'android' ? (value ? colors.textOnPrimary : colors.background) : undefined}
      />
    </View>
  );
}

const rowStyles = StyleSheet.create({
  section: { ...typography.eyebrow, marginTop: 24, marginBottom: 10 },
  card: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: layout.rowMinHeight, paddingVertical: 6, gap: 12 },
  text: { minWidth: 0, gap: 2, paddingVertical: 6 },
  beside: { flex: 1 },
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: 0 },
  stackedSwitch: { alignSelf: 'flex-end' },
  label: { ...typography.bodyMd, fontSize: 16, lineHeight: 22, letterSpacing: 0 },
  channel: { ...typography.body, fontSize: 15, lineHeight: 20, letterSpacing: 0 },
  description: { ...typography.bodySmall, fontSize: 13, lineHeight: 19, letterSpacing: 0 },
  under: { paddingBottom: 14 },
});

// ─── Quiet hours ──────────────────────────────────────────────────────────────

export const QUIET_HOURS_COPY = {
  label: 'Quiet hours',
  description: 'Messages still arrive while your phone stays silent.',
  same: 'From and To are the same. Pick two different times.',
  noun: 'quiet hours',
};

/** What a server from before the choice does to everybody (B-NOTIF-6). */
export const FIXED_QUIET_HOURS_COPY = {
  label: 'Quiet hours, 9:00 PM to 8:00 AM',
  description:
    'Your time. Notifications that arrive overnight wait until 8:00 AM. A reminder for a session that starts within the hour still comes through.',
};

const TIMES = [['startTime', 'From'], ['endTime', 'To']] as const;
type TimeField = (typeof TIMES)[number][0];
/** The wheels rest this long before their time is saved; with the wheels closed it is saved at once. */
const REST_MS = 600;

/** "22:30" as minutes of the day. */
const minutesOf = (at: string) => Number(at.slice(0, 2)) * 60 + Number(at.slice(3));

/**
 * The switch, and while it is on the two times. Every turn of the wheels stands here (`turned`) until it is handed to the
 * page to save, so the answer to an earlier save never turns them back. `onSave` answers false while another save is on
 * its way: it is asked again after that one. A page that is left sends its last turn at once.
 */
function QuietHoursCard({ value, muted, saving, onSave }: {
  value: QuietHours; muted: boolean; saving: boolean; onSave: (next: QuietHours) => boolean;
}) {
  const colors = usePreferenceColors();
  const [open, setOpen] = useState<TimeField | null>(null);
  const [turned, setTurned] = useState<QuietHours | null>(null);
  const shown = turned ?? value;
  const same = shown.startTime === shown.endTime;
  const due = turned && !same ? turned : null;

  useEffect(() => {
    if (!due || saving) return undefined;
    const rest = setTimeout(() => { if (onSave(due)) setTurned(null); }, open ? REST_MS : 0);
    return () => clearTimeout(rest);
  }, [due, saving, open, onSave]);
  const last = useRef(due);
  useLayoutEffect(() => { last.current = due; });
  useEffect(() => () => {
    if (!last.current) return;
    saveNotificationPreferences({ quietHours: last.current }).catch(() => {
      // Nobody is on the page any more: opened again, it shows the times the server has.
    });
  }, []);

  const close = () => setOpen(null);
  const turnTo = (field: TimeField, time: Date) => {
    const at = timeCode(time.getHours() * 60 + time.getMinutes());
    if (at !== shown[field]) setTurned({ ...shown, [field]: at });
  };
  const flip = (enabled: boolean) => {
    close();
    setTurned(null);
    onSave({ ...value, enabled });
  };
  return (
    <Card testID="quiet-hours">
      <ToggleRow label={QUIET_HOURS_COPY.label} description={QUIET_HOURS_COPY.description} value={value.enabled}
        disabled={muted || saving} onValueChange={flip} accessibilityLabel={QUIET_HOURS_COPY.label} />
      {value.enabled ? TIMES.map(([field, word]) => {
        const at = minutesOf(shown[field]);
        return (
          <React.Fragment key={field}>
            {/* No tick of its own: the wheels give one as they open. */}
            <TouchableOpacity onPress={() => setOpen(open === field ? null : field)} disabled={muted} accessibilityRole="button"
              accessibilityLabel={`${word}, ${timeWord(at)}`} accessibilityState={{ expanded: open === field, disabled: muted }}
              style={[rowStyles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]} testID={`quiet-hours-${word.toLowerCase()}`}>
              <Text maxFontSizeMultiplier={STACK_FROM} style={[rowStyles.channel, rowStyles.beside, { color: colors.textPrimary }]}>{word}</Text>
              <Text maxFontSizeMultiplier={STACK_FROM} style={[rowStyles.label, { color: colors.primary }]}>{timeWord(at)}</Text>
              <Ionicons name={open === field ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.textMuted} />
            </TouchableOpacity>
            {open === field && !muted ? (
              <PhonePicker mode="time" value={toWheels(at)} onPicked={(time) => turnTo(field, time)} onClose={close} testID="quiet-hours-wheels" />
            ) : null}
          </React.Fragment>
        );
      }) : null}
      {value.enabled && same ? (
        <Text accessibilityLiveRegion="polite" style={[rowStyles.description, rowStyles.under, { color: colors.textPrimary }]}>{QUIET_HOURS_COPY.same}</Text>
      ) : null}
    </Card>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

// Only kinds with a backend switch are offered; a toggle for any other kind
// would not change what is delivered. No build_week: the app has no Build week
// yet, so its notice can come to nobody. No milestone: the server sends none.
// A saved answer to either is still read and kept.
const ORDERED_KINDS: NotificationKind[] = (
  ['coach', 'message', 'check_in', 'reminder', 'tip', 'system'] as NotificationKind[]
).filter((kind) => KIND_PREFS_PREFIX[kind] !== undefined);

const READ_FAILED_COPY =
  'Notification preferences could not be loaded. Check your connection, then try again.';

export const MUTE_ALL_COPY =
  'Turns off all push, in-app and email notifications, session reminders included.';

const CHANNELS: NotificationChannel[] = ['push', 'in_app', 'email'];

export default function NotificationPreferencesScreen() {
  const colors = usePreferenceColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation();
  const pageStyle = useStyleCScreen();

  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveFailure, setSaveFailure] = useState<string | null>(null);
  // B-341-1: set synchronously, so a second tap before the re-render is ignored.
  const savingRef = useRef(false);

  // FR-B2 B1: the server's yes (true) or no (false) to plan renewal offers;
  // null hides the switch (not a client, flag off, or an older server).
  // LO-908R2 B1: a failed plan read is read again on open and on Try again.
  const roleEligible = planRenewalOffersForRole(readUserCacheSync()?.role);
  const { renewalOn, gateFailed, rereadIfFailed } = usePlanRenewalGate(roleEligible);
  const offersEligible = renewalOn && roleEligible;
  const [renewalOffers, setRenewalOffers] = useState<boolean | null>(null);
  const [renewalFailure, setRenewalFailure] = useState<string | null>(null);

  const [loadAttempt, setLoadAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setIsLoading(true);
    // A plan read that answers re-runs this effect (offersEligible), which then reads the offers answer too.
    rereadIfFailed()
      .then(() => live
        ? Promise.all([
          fetchNotificationPreferences(),
          offersEligible
            ? notificationsApi.getPreferences().then((res) => planRenewalOffersFromServer(res?.data))
            : Promise.resolve(null),
        ])
        : null)
      .then((loaded) => {
        if (live && loaded) {
          setPrefs(loaded[0]);
          setRenewalOffers(loaded[1]);
        }
      })
      .catch(() => {
        if (live) {
          setPrefs(null);
          setRenewalOffers(null);
        }
      })
      .finally(() => {
        if (live) setIsLoading(false);
      });
    return () => {
      live = false;
    };
  }, [loadAttempt, offersEligible, rereadIfFailed]);

  // `next` is shown at once; only `patch` (what changed) is sent. One save at
  // a time (B-341-1): `previous` is then the only other state there is.
  const save = useCallback(
    async (next: NotificationPreferences, patch: Partial<NotificationPreferences>, noun: string) => {
      if (savingRef.current) return;
      savingRef.current = true;
      const previous = prefs;
      setPrefs(next);
      setIsSaving(true);
      setSaveFailure(null);
      setRenewalFailure(null);
      try {
        const saved = await saveNotificationPreferences(patch);
        setPrefs(saved);
      } catch (err: unknown) {
        // Put the switch back and say what happened and what to do next.
        setPrefs(previous);
        const failure = preferenceSaveFailureOf(err, noun);
        setSaveFailure(failure.message);
        // B-341-2: with no answer, or an unexpected one, the change may still
        // have reached the server: show what the server has.
        if (failure.kind === 'offline' || failure.kind === 'server') {
          try {
            setPrefs(await fetchNotificationPreferences());
          } catch {
            // Still unreachable: the restored switch and the notice stand.
          }
        }
      } finally {
        savingRef.current = false;
        setIsSaving(false);
      }
    },
    [prefs],
  );

  // FR-B2 B1: the yes or no to plan renewal offers, written alone; the same
  // one-save-at-a-time fence and failure words as every other switch here.
  const setPlanRenewalOffers = useCallback(async (value: boolean) => {
    if (savingRef.current || renewalOffers === null) return;
    savingRef.current = true;
    const previous = renewalOffers;
    setRenewalOffers(value);
    setIsSaving(true);
    setSaveFailure(null);
    setRenewalFailure(null);
    try {
      const res = await notificationsApi.updatePreferences({ [PLAN_RENEWAL_OFFERS_WRITE_FIELD]: value });
      const saved = planRenewalOffersFromServer(res?.data);
      if (saved !== null) setRenewalOffers(saved);
    } catch (err: unknown) {
      setRenewalOffers(previous);
      const failure = preferenceSaveFailureOf(err, PLAN_RENEWAL_OFFERS_COPY.noun);
      setRenewalFailure(failure.message);
      if (failure.kind === 'offline' || failure.kind === 'server') {
        try {
          const res = await notificationsApi.getPreferences();
          const server = planRenewalOffersFromServer(res?.data);
          if (server !== null) setRenewalOffers(server);
        } catch {
          // Still unreachable: the restored switch and the notice stand.
        }
      }
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }, [renewalOffers]);

  const setMuteAll = useCallback((value: boolean) => {
    if (!prefs) return;
    save({ ...prefs, muteAll: value }, { muteAll: value }, 'mute all');
  }, [prefs, save]);

  const setQuietHours = useCallback((quietHours: QuietHours): boolean => {
    if (!prefs || savingRef.current) return false;
    void save({ ...prefs, quietHours }, { quietHours }, QUIET_HOURS_COPY.noun);
    return true;
  }, [prefs, save]);

  const setKindChannel = useCallback(
    (kind: NotificationKind, channel: NotificationChannel, value: boolean) => {
      if (!prefs) return;
      const kindChannels = { ...prefs.channels[kind], [channel]: value };
      save(
        { ...prefs, channels: { ...prefs.channels, [kind]: kindChannels } },
        { channels: { [kind]: { [channel]: value } } as NotificationPreferences['channels'] },
        `${KIND_COPY[kind].label.toLowerCase()} ${CHANNEL_LABELS[channel].toLowerCase()}`,
      );
    },
    [prefs, save],
  );

  // Every state keeps the masthead: the green, Back and the title never blink while the settings load.
  const page = (body: React.ReactNode) => (
    <Screen edges={['top']} scroll={false} testID="notification-preferences"
      style={styles.ground} contentStyle={pageStyle.contentStyle}>
      <MastheadBand color={GROUND} />
      <StyleCMastheadView
        compact
        title="Notification settings"
        onBack={() => navigation.goBack()}
        backLabel="Go back"
        trailing={isSaving ? (
          <ActivityIndicator color={mast.ink} size="small" accessibilityLabel="Saving" style={styles.saving} />
        ) : undefined}
      />
      <StyleCPaper>{body}</StyleCPaper>
    </Screen>
  );

  if (isLoading) {
    return page(<View style={styles.loading}><StyleCLoadingLines rows={5} label="Loading preferences" /></View>);
  }

  if (!prefs) return page(
    <ScrollView contentContainerStyle={styles.failed} showsVerticalScrollIndicator={false}>
      <View style={styles.failedWords}>
        <Ionicons name="alert-circle-outline" size={36} color={colors.primary} accessibilityElementsHidden importantForAccessibility="no" />
        <Text maxFontSizeMultiplier={HEADLINE_MAX} style={[styles.failedText, { color: colors.textPrimary }]}>{READ_FAILED_COPY}</Text>
      </View>
      <HapticPressable style={[styles.primary, { backgroundColor: colors.primary }]} onPress={() => setLoadAttempt((n) => n + 1)} accessibilityRole="button" accessibilityLabel="Try again">
        <Text style={[styles.primaryLabel, { color: colors.textOnPrimary }]}>Try again</Text>
      </HapticPressable>
    </ScrollView>
  );

  return page(
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Mute all */}
        <SectionHeader title="Global" />
        <Card>
          <ToggleRow
            label="Mute all notifications"
            description={MUTE_ALL_COPY}
            value={prefs.muteAll}
            disabled={isSaving}
            onValueChange={setMuteAll}
            accessibilityLabel="Mute all notifications"
          />
        </Card>

        {saveFailure ? (
          <Text
            selectable
            testID="notification-prefs-save-failed"
            accessibilityLiveRegion="polite"
            style={[styles.notice, { color: colors.textSecondary }]}
          >
            {saveFailure}
          </Text>
        ) : null}

        {prefs.quietHours.fixed ? (
          <>
            <SectionHeader title="Quiet hours" />
            <Card>
              <View
                testID="quiet-hours-fixed"
                accessible
                accessibilityLabel={`${FIXED_QUIET_HOURS_COPY.label}. ${FIXED_QUIET_HOURS_COPY.description}`}
                style={styles.quiet}
              >
                <View style={styles.quietHead}>
                  <Ionicons name="moon-outline" size={18} color={colors.primary} style={styles.quietIcon} />
                  <Text maxFontSizeMultiplier={LABEL_MAX} style={[rowStyles.label, styles.fill, { color: colors.textPrimary }]}>{FIXED_QUIET_HOURS_COPY.label}</Text>
                </View>
                <Text style={[rowStyles.description, { color: colors.textSecondary }]}>
                  {FIXED_QUIET_HOURS_COPY.description}
                </Text>
              </View>
            </Card>
          </>
        ) : <QuietHoursCard value={prefs.quietHours} muted={prefs.muteAll} saving={isSaving} onSave={setQuietHours} />}

        {/* Per-kind, per-channel toggles */}
        <SectionHeader title="Notification types" />
        <Text style={[styles.channelHeader, { color: colors.textMuted }]}>
          Push — In-app — Email
        </Text>

        {ORDERED_KINDS.map((kind) => {
          const { label, description } = KIND_COPY[kind];
          return (
            <Card key={kind}>
              <View style={styles.kindHeader}>
                <Text maxFontSizeMultiplier={LABEL_MAX} style={[rowStyles.label, { color: colors.textPrimary }]}>{label}</Text>
                <Text style={[rowStyles.description, { color: colors.textSecondary }]}>
                  {description}
                </Text>
              </View>
              {CHANNELS.map((channel) => (
                <ToggleRow
                  key={channel}
                  ruled
                  label={CHANNEL_LABELS[channel]}
                  value={prefs.channels[kind][channel]}
                  onValueChange={(v) => setKindChannel(kind, channel, v)}
                  // Mute all stops every channel, email too (backend
                  // gate: muted blocks all of them).
                  disabled={prefs.muteAll || isSaving}
                  accessibilityLabel={`${label} via ${CHANNEL_LABELS[channel]}`}
                />
              ))}
            </Card>
          );
        })}

        {renewalOffers !== null ? (
          <Card testID="plan-renewal-offers-row">
            <ToggleRow
              label={PLAN_RENEWAL_OFFERS_COPY.label}
              description={PLAN_RENEWAL_OFFERS_COPY.description}
              value={renewalOffers}
              onValueChange={setPlanRenewalOffers}
              disabled={isSaving}
              accessibilityLabel={PLAN_RENEWAL_OFFERS_COPY.label}
            />
          </Card>
        ) : null}
        {renewalOffers !== null && renewalFailure ? (
          <Text
            selectable
            testID="plan-renewal-offers-save-failed"
            accessibilityLiveRegion="polite"
            style={[styles.notice, { color: colors.textSecondary }]}
          >
            {renewalFailure}
          </Text>
        ) : null}
        {/* LO-908R2 B1: the plan read still fails, so whether the switch belongs here is not known: say so, with Try
            again (it reads the plan again first). */}
        {gateFailed ? (
          <View testID="plan-renewal-offers-read-failed" accessibilityLiveRegion="polite">
            <Text selectable style={[styles.notice, { color: colors.textSecondary }]}>{PLAN_RENEWAL_OFFERS_COPY.readFailed}</Text>
            <HapticPressable
              style={styles.gateRetry}
              onPress={() => setLoadAttempt((n) => n + 1)}
              disabled={isSaving}
              accessibilityRole="button"
              accessibilityLabel="Try again"
              accessibilityState={{ disabled: isSaving }}
            >
              <Text style={[rowStyles.label, { color: colors.primary }]}>Try again</Text>
            </HapticPressable>
          </View>
        ) : null}
      </ScrollView>,
  );
}

const makeStyles = (colors: ReturnType<typeof usePreferenceColors>) =>
  StyleSheet.create({
    ground: { backgroundColor: GROUND },
    fill: { flex: 1 },
    saving: { minWidth: layout.touchMin, minHeight: layout.touchMin },
    loading: { paddingHorizontal: layout.gutter, paddingTop: 20 },
    failed: { flexGrow: 1, paddingHorizontal: layout.gutter, paddingTop: 24, paddingBottom: 40 },
    failedWords: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingBottom: 24 },
    failedText: { ...typography.h2, letterSpacing: 0, textAlign: 'center' },
    primary: {
      minHeight: layout.buttonHeight, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center',
      paddingHorizontal: layout.gutter, paddingVertical: 12,
    },
    primaryLabel: { ...typography.bodyMd, lineHeight: 22, letterSpacing: 0.1, textAlign: 'center' },
    scrollContent: { paddingHorizontal: layout.gutter, paddingBottom: 80 },
    channelHeader: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, letterSpacing: 0, marginTop: -4, marginBottom: 10 },
    quiet: { paddingVertical: 14, gap: 4 },
    quietHead: { flexDirection: 'row', gap: 10 },
    quietIcon: { marginTop: 2 },
    notice: {
      ...typography.bodySmall, fontSize: 13, lineHeight: 19, letterSpacing: 0, color: colors.textPrimary,
      paddingLeft: 12, borderLeftWidth: 3, borderLeftColor: colors.primary, marginTop: 4, marginBottom: 4,
    },
    kindHeader: { paddingVertical: 12, gap: 2 },
    gateRetry: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 15 },
  });
