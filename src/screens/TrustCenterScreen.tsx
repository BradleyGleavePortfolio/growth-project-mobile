/**
 * TrustCenterScreen — UX Psychology Report #2: Trust as Emotion
 *
 * "Trust & Privacy" screen accessible from Settings.
 *
 * Section 1: security status — the encryption line only. The invented "Last
 *   security update" date, the "Audit policy" version and their canned offline
 *   values are gone (FW-ACCOUNT-128 U3), so nothing is fetched for it.
 * Section 2: User actions — data export + account deletion
 * Section 3: Bullet list — who has access, what's encrypted. The coach and
 *   Roman lines follow the real coach link (no sharing switches; #SHARE-SIMPLE)
 *   (GET /consent/me, clients only; trustCenterSharing.ts, FW-ACCOUNT-128 U2).
 * Footer: Privacy Policy, Consumer Health Data Privacy Policy, Terms of
 *   Service, help centre.
 *   A link that does not open shows, under it, what happened and what to do
 *   next for that cause (offline / cannot open links / anything else), see
 *   trustCenterLinkFailure.ts (OR-112-15).
 *
 * Analytics events (PII-safe):
 *   trust_center_opened
 *   data_export_requested
 *   account_deletion_requested
 */

import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  ActivityIndicator,
  AccessibilityInfo,
  Platform,
  Pressable,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import HapticPressable from '../components/HapticPressable';
import { Ionicons } from '@expo/vector-icons';

import { layout } from '../theme/tokens';
import { StyleCGroup, StyleCRow, StyleCRowIcon, StyleCSection, styleCCard, styleCRow } from '../ui/layout/StyleCYouPage';
import { StyleCAnswer, StyleCBullet, StyleCYouScreen, styleCWords as words, useToldEachTime } from '../ui/layout/StyleCYouParts';
import { track } from '../lib/analytics';
import { dataExportApi } from '../services/dataExportApi';
import { readCoachSharing } from '../api/coachSharingApi';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { readUserCacheSync } from '../lib/userCache';
import { romanPrivacyText, useCoachAlert } from '../lib/romanCrisisSentence';
import { isCoachLikeRole } from '../lib/roleSelectionGate';
import { trustCoachLine, trustRomanLine } from './trustCenterSharing';
import { clientPrivacyText } from '../lib/ai/aiCoachless';
import type { TrustCoachView } from './trustCenterSharing';
import { trustCenterLinks } from './trustCenterLinks';
import type { TrustCenterLink } from './trustCenterLinks';
import {
  LINK_FAILURE_ACTIONS,
  linkFailureEmailSubject,
  linkFailureMessage,
  openTrustCenterLink,
} from './trustCenterLinkFailure';
import type { LinkFailure } from './trustCenterLinkFailure';
import { SupportEmailFallback, useSupportEmail } from '../components/support/SupportEmailFallback';
import { useTheme } from '../theme/ThemeProvider';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { deletionErrorCopy } from './settings/deletionErrors';

// ─── Rows ────────────────────────────────────────────────────────────────────

function MetaRow({ value, ...row }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return <StyleCRow {...row} detail={value} />;
}

/** A row of the card that keeps its own press feedback and is read by its title alone. `children`: the title and the line under it. */
function ActionRow({ icon, busy = false, children, ...press }: {
  icon: keyof typeof Ionicons.glyphMap; accessibilityLabel: string; busy?: boolean; intent: 'medium' | 'warning'; onPress: () => void; children: React.ReactNode;
}) {
  const sc = useTheme().semanticColors;
  return (
    <HapticPressable {...press} style={styleCRow.row} disabled={busy} accessibilityRole="button">
      <StyleCRowIcon name={icon} />
      <View style={styles.fill}>{children}</View>
      {busy ? <ActivityIndicator size="small" color={sc.accent} /> : <Ionicons name="chevron-forward" size={20} color={sc.textMuted} />}
    </HapticPressable>
  );
}

// ─── Bullet item ─────────────────────────────────────────────────────────────

function BulletItem({ text }: { text: string }) {
  // K1: no coach sentence for a client with no coach.
  const shown = clientPrivacyText(text);
  return shown ? <StyleCBullet>{shown}</StyleCBullet> : null;
}

// ─── Link failure notice ─────────────────────────────────────────────────────

type CopyState = 'idle' | 'copied' | 'copy_failed';

/**
 * Shown under a footer link that did not open (OR-112-15). Offline: what
 * happened and to tap again once connected. Cannot open links: the exact web
 * address, selectable, with Copy web address. Anything else: the address, the
 * support email with a reference, Email support, and the shared support email
 * fallback if no email app opens.
 */
function LinkFailureNotice({ link, failure }: { link: TrustCenterLink; failure: LinkFailure }) {
  const sc = useTheme().semanticColors;
  const linkText = [words.strong, styles.link, { color: sc.accentText }];
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [copies, setCopies] = useState(0);
  // Checklist (b): a copy result that lands after the notice is gone writes nothing.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const unexpected = failure.cause === 'unexpected';
  const supportEmail = useToldEachTime(useSupportEmail(unexpected ? linkFailureEmailSubject(link, failure) : undefined));
  const showAddress = failure.cause !== 'offline';

  const copyAddress = useCallback(async () => {
    setCopies((n) => n + 1);
    try {
      const ok = await Clipboard.setStringAsync(link.url);
      if (alive.current) setCopyState(ok === false ? 'copy_failed' : 'copied');
    } catch {
      if (alive.current) setCopyState('copy_failed');
    }
  }, [link.url]);

  return (
    <StyleCAnswer to="failed" style={styles.notice} testID="trust-link-failure" accessibilityLiveRegion="polite">
      <Text style={words.body} accessibilityRole="alert" testID="trust-link-failure-message">
        {linkFailureMessage(link, failure)}
      </Text>
      {showAddress ? (
        <>
          <Text selectable style={words.strong} testID="trust-link-failure-address">
            {link.url}
          </Text>
          <View style={styles.actions}>
            <Pressable
              onPress={() => void copyAddress()}
              accessibilityRole="button"
              accessibilityLabel={`Copy the web address of the ${link.pageName}`}
              hitSlop={8}
              style={styles.action}
              testID="trust-link-failure-copy"
            >
              <Text style={linkText}>{LINK_FAILURE_ACTIONS.copy}</Text>
            </Pressable>
            {unexpected ? (
              <Pressable
                onPress={() => void supportEmail.open()}
                accessibilityRole="button"
                accessibilityLabel="Email support"
                hitSlop={8}
                style={styles.action}
                testID="trust-link-failure-email"
              >
                <Text style={linkText}>{LINK_FAILURE_ACTIONS.email}</Text>
              </Pressable>
            ) : null}
          </View>
          {copyState !== 'idle' ? (
            <StyleCAnswer to={`${copyState} ${copies}`}>
              <Text
                style={words.body}
                accessibilityLiveRegion="polite"
                testID="trust-link-failure-copy-status"
              >
                {copyState === 'copied' ? LINK_FAILURE_ACTIONS.copied : LINK_FAILURE_ACTIONS.copyFailed}
              </Text>
            </StyleCAnswer>
          ) : null}
        </>
      ) : null}
      {unexpected && supportEmail.told ? (
        <StyleCAnswer to={supportEmail.told}>
          <SupportEmailFallback handle={supportEmail} textStyle={words.body} linkColor={sc.accentText} testID="trust-link-failure-support" />
        </StyleCAnswer>
      ) : null}
    </StyleCAnswer>
  );
}

// ─── Main screen ─────────────────────────────────────────────────────────────

export default function TrustCenterScreen({ navigation }: { navigation: NavigationProp<ParamListBase> }) {
  const sc = useTheme().semanticColors;
  const rowTitle = [styleCRow.label, { color: sc.textPrimary }];
  const [exportBusy, setExportBusy] = useState(false);
  const user = useCurrentUser();
  const coachAlert = useCoachAlert();
  const userId = user?.id ?? null;
  const coachAccount = isCoachLikeRole(user?.role);
  const cachedCoach = Boolean(user?.coach_id);
  const [coachView, setCoachView] = useState<TrustCoachView>({ kind: 'checking' });
  // The footer link that last failed to open, and why. `attempt` remounts the
  // notice on every new failure so its copy/email state starts fresh.
  const [linkFailure, setLinkFailure] = useState<
    { link: TrustCenterLink; failure: LinkFailure; attempt: number } | null
  >(null);
  const [returns, setReturns] = useState(0);
  const mounted = useRef(true);
  const opening = useRef(false);
  const attempts = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The page stays under its tab: who can see your data is read again when it comes back to the front. A stack says
  // 'focus' at the opening too, while the first read runs: that one is not sent twice.
  const checking = useRef(true);
  checking.current = coachView.kind === 'checking';
  useEffect(() => navigation?.addListener?.('focus', () => {
    if (!checking.current) setReturns((n) => n + 1);
  }), [navigation]);

  // Fire trust_center_opened once on mount
  useEffect(() => {
    track('trust_center_opened');
  }, []);

  // Who can see your data: the server's coach link (no sharing switches)
  // (400 = no coach). A coach account has no coach and /consent is for
  // clients only, so nothing is read for it. If the read fails, a coach read
  // before stays; else the account's own coach link decides whether a coach
  // line shows at all, so a coach just joined is named. A code on Home or in
  // Messages changes the cached account alone, so that one is looked at too.
  useEffect(() => {
    if (!userId) return;
    if (coachAccount) {
      setCoachView({ kind: 'no_coach' });
      return;
    }
    let alive = true;
    void readCoachSharing().then((read) => {
      if (!alive) return;
      if (read.kind === 'ok') setCoachView({ kind: 'read', state: read.state });
      else if (read.kind === 'no_coach') setCoachView({ kind: 'no_coach' });
      else {
        const now = readUserCacheSync();
        const coached = cachedCoach || (now?.id === userId && Boolean(now.coach_id));
        setCoachView((known) => (known.kind === 'read' ? known : { kind: coached ? 'unread' : 'no_coach' }));
      }
    });
    return () => {
      alive = false;
    };
  }, [userId, coachAccount, cachedCoach, returns]);
  const coachLine = trustCoachLine(coachView);

  const handleDataExport = useCallback(async () => {
    track('data_export_requested');
    setExportBusy(true);
    try {
      await dataExportApi.requestExport();
      Alert.alert(
        'Export requested',
        'Your data export has been queued. Open My data in Settings to track progress and download the file when ready.',
        [{ text: 'OK' }],
      );
    } catch (err) {
      Alert.alert('Export not started', deletionErrorCopy(err, 'export', 'trust_center.export'));
    } finally {
      setExportBusy(false);
    }
  }, []);

  // openTrustCenterLink never rejects; one open at a time (a second tap while
  // the first is still checking is ignored).
  const handleOpenLink = useCallback(async (link: TrustCenterLink) => {
    if (opening.current) return;
    opening.current = true;
    setLinkFailure(null);
    try {
      const failure = await openTrustCenterLink(link);
      if (mounted.current && failure) {
        attempts.current += 1;
        setLinkFailure({ link, failure, attempt: attempts.current });
      }
    } finally {
      opening.current = false;
    }
  }, []);

  // The notice comes into view by itself (StyleCAnswer); read it out on iOS
  // (Android reads the polite live region).
  useEffect(() => {
    if (!linkFailure || Platform.OS !== 'ios') return;
    AccessibilityInfo.announceForAccessibility(linkFailureMessage(linkFailure.link, linkFailure.failure));
  }, [linkFailure]);

  // Deletion needs re-authentication and shows the scheduled date + cancel,
  // so it lives on the shared Delete account screen (registered in both the
  // client and coach navigators), not in an inline alert.
  const handleDeleteAccount = useCallback(() => {
    track('account_deletion_opened');
    navigation?.navigate?.('DeleteAccount');
  }, [navigation]);

  return (
    <StyleCYouScreen
      navigation={navigation}
      backLabel="Go back"
      title="Trust & Privacy"
      line="Your health data is sensitive. Here is exactly how it is protected."
    >
      {/* ── Section 1: Security metadata ─────────────────────────────────── */}
      <StyleCSection title="Security status" heading={false}>
        <StyleCGroup>
          <MetaRow icon="lock-closed-outline" label="Encryption" value="Encrypted in transit; secure token storage" />
        </StyleCGroup>
      </StyleCSection>

      {/* ── Section 2: User actions ───────────────────────────────────────── */}
      <StyleCSection title="What you can do" heading={false}>
        <StyleCGroup>
          <ActionRow
            intent="medium"
            icon="download-outline"
            accessibilityLabel="Request data export"
            onPress={handleDataExport}
            busy={exportBusy}
          >
            <Text style={rowTitle}>Request data export</Text>
            <Text style={words.small}>Usually ready to download in about a minute</Text>
          </ActionRow>
          <ActionRow
            intent="warning"
            icon="trash-outline"
            accessibilityLabel="Delete account"
            onPress={handleDeleteAccount}
          >
            <Text style={rowTitle}>Delete account</Text>
            <Text style={words.small}>A grace period to change your mind before permanent deletion</Text>
          </ActionRow>
        </StyleCGroup>
      </StyleCSection>

      {/* ── Section 3: Transparency bullets ──────────────────────────────── */}
      <StyleCSection title="Full transparency" heading={false}>
        <View style={[styleCCard(sc), styles.card]}>
          <Text style={words.strong}>Who can see your data</Text>
          <BulletItem text="You — always" />
          {coachLine ? <BulletItem text={coachLine} /> : null}
          {/* A coach has no leaderboard and no coach: for them the second sentence is left out. */}
          {coachAccount ? <BulletItem text="Members of your community spaces — the content you choose to share there." />
            : <BulletItem text="Members of your community spaces — the content you choose to share there. If you opt in to a leaderboard, other clients of your coach can also see your display name and participation score." />}
          <BulletItem text={romanPrivacyText(trustRomanLine(coachView), coachAlert)} />
          <BulletItem text="Service providers that run the app for TGP Fitness, such as Anthropic for Roman, only as described in the Privacy Policy" />
          <BulletItem text="Your data is never sold, and your health data is never used for advertising" />
        </View>
        <View style={[styleCCard(sc), styles.card]}>
          <Text style={words.strong}>Security and storage</Text>
          <BulletItem text="Data sent to TGP Fitness servers is encrypted in transit." />
          <BulletItem text="Authentication tokens use the phone’s own secure storage." />
          <BulletItem text="Some app data is cached on this device. The Privacy Policy describes server storage and access." />
        </View>
      </StyleCSection>

      <StyleCSection title="Questions or concerns?" heading={false}>
        <StyleCGroup>
          {trustCenterLinks().map((link) => (
            <React.Fragment key={link.testID}>
              <View>
                <Text
                  testID={link.testID}
                  style={[rowTitle, styles.linkRow]}
                  accessibilityRole="link"
                  accessibilityLabel={link.accessibilityLabel}
                  onPress={() => void handleOpenLink(link)}
                >
                  {link.label}
                </Text>
                <View style={styles.linkIcon} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Ionicons name="open-outline" size={20} color={sc.textMuted} /></View>
              </View>
              {linkFailure?.link.id === link.id ? (
                <LinkFailureNotice
                  key={linkFailure.attempt}
                  link={linkFailure.link}
                  failure={linkFailure.failure}
                />
              ) : null}
            </React.Fragment>
          ))}
        </StyleCGroup>
      </StyleCSection>
    </StyleCYouScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  card: { padding: 16, gap: 10 },
  // The words are the whole row, so a tap anywhere on it opens the page.
  linkRow: { minHeight: layout.rowMinHeight, paddingVertical: 17, paddingLeft: 16, paddingRight: 48 },
  linkIcon: { position: 'absolute', right: 16, top: 0, bottom: 0, justifyContent: 'center' },
  notice: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24 },
  action: { minHeight: layout.touchMin, justifyContent: 'center' },
  link: { textDecorationLine: 'underline' },
});
