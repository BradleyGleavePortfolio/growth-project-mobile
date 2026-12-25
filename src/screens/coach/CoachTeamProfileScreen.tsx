/**
 * CoachTeamProfileScreen
 *
 * The coach's business profile. Renders the coach's
 * permanent invite link (the code every sign-up path accepts) and the client
 * count. AUDIT-16-125: the stored team code (GP-TEAM-...) is not accepted by
 * any sign-up or join path, so it is no longer shown or shared; the invented
 * seat capacity and the unreachable sub-coach link are gone too.
 *
 * Renders an honest setup CTA when the backend has not provisioned the
 * /coach/team endpoint yet (404). Never invents data. agent 132
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SkeletonScreen } from '../../ui/skeletons/Skeleton';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import {
  coachTeamApi,
  type TeamProfile,
  type TeamResult,
} from '../../api/coachTeamApi';
import { coachSetupApi, type ConnectView } from '../../api/coachSetupApi';
import { stripeHolds } from '../../lib/coachSetup/connectCopy';
import { useTheme, ThemeColors } from '../../theme/ThemeProvider';
import { featureFlags } from '../../config/featureFlags';
import { useComeBack } from '../../hooks/useComeBack';
import { errorMessage } from '../../types/common';
import InviteShareCard from '../../components/coach/setup/InviteShareCard';
import { QuietError } from '../../ui/states/QuietStates';
import { layout, radius, typography, withAlpha } from '../../theme/tokens';
import { Screen } from '../../ui';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';

const BUSINESS_NAME_MAX_LENGTH = 120;

/** What is left of Stripe's last answer when it could not be asked again. */
const notRead = (last: ConnectView | null) => (last && (last.state === 'active' || stripeHolds(last)) ? last : null);

export default function CoachTeamProfileScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<{
    navigate: (route: string, params?: Record<string, unknown>) => void;
    goBack: () => void;
    canGoBack: () => boolean;
  }>();

  const [team, setTeam] = useState<TeamResult<TeamProfile> | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [savingName, setSavingName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Payouts are off: why, asked with each answer of the page; null while it is not known. A read that fails, of Stripe or
  // of the page, leaves only what Stripe holds or has finished: nobody is asked to connect Stripe on an old answer.
  const [stripe, setStripe] = useState<ConnectView | null>(null);
  const held = stripe && stripeHolds(stripe);
  useEffect(() => {
    if (!team?.ok || team.data.payouts_enabled) return undefined;
    let live = true;
    coachSetupApi.connectStatus().then(
      (view) => { if (live) setStripe(view); },
      () => { if (live) setStripe(notRead); },
    );
    return () => { live = false; };
  }, [team]);

  const load = useCallback(async () => {
    setTeam(null);
    const res = await coachTeamApi.getProfile();
    setTeam(res);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Back from Get paid, the line about payouts is right at once, as the invite card is. In silence: the page stays while it
  // reads, a failure takes back only that Stripe has to be connected, and a name saved meanwhile stands.
  const asked = useRef(0);
  const saved = useRef(0); // a name saved meanwhile stands
  const reread = async () => {
    const n = (asked.current += 1);
    const res = await coachTeamApi.getProfile();
    if (n !== asked.current || n <= saved.current) return;
    if (res.ok) setTeam(res);
    else setStripe(notRead);
  };
  useComeBack(navigation, () => void reread(), { foreground: true });

  const handleSaveProfile = async () => {
    setSaveError('');
    const name = savingName.trim();
    if (!name) {
      setSaveError('Business name is required.');
      return;
    }
    if (name.length > BUSINESS_NAME_MAX_LENGTH) {
      setSaveError('Use 120 characters or fewer for the business name.');
      return;
    }
    setSaving(true);
    try {
      const res = await coachTeamApi.upsertProfile({ business_name: name });
      saved.current = asked.current;
      setTeam({ ok: true, data: res.data });
      setSetupOpen(false);
      setSavingName('');
    } catch (err) {
      setSaveError(errorMessage(err, 'The business profile could not be saved. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  // COACH-INSETS-A-134 follow-up (B08): the Settings stack hides the native
  // header, so a pushed Business profile draws its own Back (iOS has no
  // hardware back). Same arrow and place as the other coach detail screens;
  // 44 pt target.
  const back = navigation.canGoBack() ? (
    <TouchableOpacity
      onPress={() => navigation.goBack()}
      accessibilityRole="button"
      accessibilityLabel="Back"
      style={styles.back}
      testID="team-profile-back"
    >
      <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
    </TouchableOpacity>
  ) : null;

  if (!team) {
    return <SkeletonScreen count={5} />;
  }

  if (!team.ok && team.reason === 'error') {
    return (
      <Screen edges={['top']} scroll={false} testID="team-profile">
        {back}
        <Text style={styles.header}>Business profile</Text>
        <QuietError message={team.message} onRetry={load} />
      </Screen>
    );
  }

  // Not configured — render setup CTA.
  if (!team.ok) {
    return (
      <Screen edges={['top']} scroll={false} testID="team-profile">
        {back}
        <Text style={styles.header}>Business profile</Text>
        <View style={styles.gate}>
          <Ionicons name="business-outline" size={36} color={colors.textMuted} />
          <Text style={styles.gateTitle}>Set up your business profile</Text>
          <Text style={styles.gateBody}>
            Add the name clients know your business by.
          </Text>
          <TouchableOpacity
            style={styles.cta}
            onPress={() => setSetupOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Set up business profile"
          >
            <Text style={styles.ctaText}>Set up profile</Text>
          </TouchableOpacity>
        </View>

        <Modal visible={setupOpen} transparent animationType="fade" onRequestClose={() => setSetupOpen(false)}>
          {/* The card rises above the keyboard so Save stays reachable (as coach Settings). */}
          <KeyboardAvoidingView
            style={styles.modalOverlay}
            testID="team-profile-setup-avoider"
          >
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Business profile</Text>
              <Text style={styles.label}>Business name</Text>
              <TextInput
                value={savingName}
                onChangeText={setSavingName}
                maxLength={BUSINESS_NAME_MAX_LENGTH}
                placeholder="e.g. Atlas Coaching"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
                accessibilityLabel="Business name"
              />
              {saveError ? <Text style={styles.errorText} accessibilityLiveRegion="assertive">{saveError}</Text> : null}
              <View style={styles.modalActions}>
                <TouchableOpacity
                  onPress={() => {
                    setSetupOpen(false);
                    setSaveError('');
                    setSavingName('');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.cta, saving && styles.ctaDisabled]}
                  onPress={handleSaveProfile}
                  disabled={saving}
                  accessibilityRole="button"
                  accessibilityLabel="Save business profile"
                >
                  {saving ? (
                    <ActivityIndicator color={colors.textOnPrimary} />
                  ) : (
                    <Text style={styles.ctaText}>Save</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </Screen>
    );
  }

  const profile = team.data;

  return (
    <Screen edges={['top']} contentStyle={styles.content} testID="team-profile">
      {back}
      <Text style={styles.header}>{profile.business_name}</Text>
      <Text style={styles.subheader}>Business profile</Text>

      <Text style={styles.codeLabel}>CLIENT INVITE LINK</Text>
      <InviteShareCard testID="team-invite-share" onOpen={() => { if (!profile.payouts_enabled) void reread(); }} />

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{profile.clients_assigned}</Text>
          <Text style={styles.statLabel}>Clients</Text>
        </View>
      </View>

      {!profile.payouts_enabled && stripe?.state !== 'active' ? (
        <TouchableOpacity
          onPress={() => navigation.navigate('CoachSetup', { section: 'get_paid' })}
          accessibilityRole="button"
          accessibilityLabel={held ? `${held}. Get paid` : stripe ? 'Payouts are not enabled. Connect Stripe' : 'Payouts are not enabled. Get paid'}
          style={styles.warnBanner}
        >
          <Ionicons name="warning-outline" size={16} color={colors.textMuted} />
          <Text style={styles.warnText}>
            {held ? `${held}.` : stripe ? 'Payouts are not enabled. Connect Stripe to enable revenue.' : 'Payouts are not enabled.'}
          </Text>
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        style={styles.linkRow}
        onPress={() =>
          featureFlags.coachTabsV2
            ? navigation.navigate('MoneyStack', { screen: 'CoachMoney', pop: true })
            : navigation.navigate('CoachMoney')
        }
        accessibilityRole="button"
        accessibilityLabel="Open Money"
      >
        <Ionicons name="trending-up-outline" size={20} color={colors.primary} />
        <Text style={styles.linkText}>Money and business numbers</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.linkRow}
        onPress={() => navigation.navigate('ClientsStack', { screen: 'InviteCodes', initial: false })}
        accessibilityRole="button"
        accessibilityLabel="Open invite codes"
      >
        <Ionicons name="key-outline" size={20} color={colors.primary} />
        <Text style={styles.linkText}>Invite codes</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    </Screen>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    // Screen (src/ui) owns the top (insets.top + 12) and the 24 pt gutter; never a fixed 56 (B13 B28).
    content: { paddingBottom: 32 },
    back: {
      width: layout.touchMin,
      height: layout.touchMin,
      justifyContent: 'center',
      marginBottom: 4,
    },
    header: { ...typography.h1, color: colors.textPrimary },
    subheader: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: 16 },
    codeLabel: { ...typography.eyebrow, color: colors.textMuted, marginTop: 12, marginBottom: 8 },
    statsRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
    statCard: {
      flex: 1,
      padding: 12,
      alignItems: 'center',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    statValue: { ...typography.h2, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
    statLabel: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4 },
    linkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 44,
      paddingVertical: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    linkText: { ...typography.bodySmall, flex: 1, color: colors.textPrimary },
    gate: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 16 },
    gateTitle: { ...typography.bodyMd, color: colors.textPrimary, marginTop: 12, textAlign: 'center' },
    gateBody: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginTop: 8 },
    cta: { backgroundColor: colors.primary, borderRadius: radius.button, minHeight: 44, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 12, marginTop: 16 },
    ctaDisabled: { opacity: 0.5 },
    ctaText: { ...typography.bodyMd, color: colors.textOnPrimary },
    cancelText: { ...typography.bodySmall, color: colors.textSecondary, paddingVertical: 12, paddingHorizontal: 16 },
    modalOverlay: { flex: 1, backgroundColor: withAlpha(colors.textPrimary, 0.4), justifyContent: 'center', padding: layout.gutter },
    modalContent: { backgroundColor: colors.background, borderRadius: radius.card, padding: 20 },
    modalTitle: { ...typography.h3, color: colors.textPrimary, marginBottom: 12 },
    label: { ...typography.bodySmall, color: colors.textMuted, marginBottom: 6 },
    input: {
      ...typography.bodySmall,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      borderRadius: radius.input,
      minHeight: 44,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: colors.textPrimary,
      backgroundColor: colors.background,
    },
    modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16, alignItems: 'center' },
    errorText: { ...typography.bodySmall, color: colors.textPrimary, marginTop: 8 },
    warnBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 44,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginTop: 12,
    },
    warnText: { ...typography.bodySmall, color: colors.textPrimary, flex: 1 },
  });
