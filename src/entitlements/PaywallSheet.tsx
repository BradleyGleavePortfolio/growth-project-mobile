/**
 * PaywallSheet — global modal sheet shown when EntitlementProvider's
 * paywallVisible flips true (either from a 402 emission via the API
 * interceptor or from a manual openPlans() call). This is the visual
 * counterpart to the policy gate in ProtectedScreen; it is mounted once
 * at the provider tree so any paid screen can trigger it without each
 * caller having to render its own.
 *
 * Defense in depth (Option B): even if the server fully gates every paid
 * endpoint, the sheet still gives the unentitled user a calm recovery
 * surface instead of a raw error. If the package list can't be loaded
 * (offline, server down), the "Subscribe" CTA falls back to the full
 * ClientPackages screen.
 *
 * iOS (audit #304 B1, App Review 3.1.1): this sheet sits in front of
 * Roman, Community, Log, Workouts, Messages and other app features. On a
 * build where `nonP2PPurchasesHidden()` is true it therefore never lists a
 * package and never shows a Subscribe CTA: a Stripe purchase framed as
 * "unlock this feature" is exactly what 3.1.1 forbids. It shows
 * "Your coach manages your access" with a Message-your-coach action instead,
 * and does not fetch packages at all. Server-provided 402 copy is ignored in
 * that mode (it may say "subscribe"). The only iOS purchase surface is the
 * 1:1 coaching screen (ClientPackages, labelled by oneToOneCoachingLabel),
 * reached deliberately from More, never from a feature gate.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { clientPaymentsApi, ClientCoachPackage } from '../api/clientPaymentsApi';
import { useTheme } from '../theme/ThemeProvider';
import { logger } from '../utils/logger';
import { nonP2PPurchasesHidden } from '../config/purchaseSurfaces';
import { useCoachlessClient } from '../hooks/useCoachlessClient';
import { colors as palette, layout, radius, typography } from '../theme/tokens';
import { PrimaryButton, TextLink } from '../ui';
import { StyleCLoadingLines, useBottomInset } from '../ui/layout/StyleCPage';
import { edgeInk } from '../components/EdgeMasthead';

export const COACH_MANAGED_TITLE = 'Your coach manages your access';
export const COACH_MANAGED_BODY =
  'Your coach sets up what is included in your coaching. Send them a message and they will take it from here.';
// B22/B24: a coachless client logs without a coach (b#888), so this gate only
// meets them on coach-only surfaces (community, sessions, 1:1 coaching) and
// never speaks of logging. A coachless client may not have a code yet.
// Owner 2026-10-09 00:0x: coach-only screens show a clear "Join a coach".
export const COACHLESS_TITLE = 'This part comes with a coach';
export const COACHLESS_BODY = 'It opens once you join a coach. Each coach sets up what their coaching includes.';
export const COACHLESS_CTA = 'Join a coach';

export interface PaywallSheetProps {
  visible: boolean;
  message?: string | null;
  onClose: () => void;
  onSubscribe: (packageId?: string) => void;
  /** Opens Messages (coachless clients enter a code in its existing sheet). */
  onMessageCoach?: () => void;
  /** The word of an iPhone that the sheet with onMessageCoach has gone (Modal's onDismiss; Android never says it). */
  onGone?: () => void;
  /** Defaults to nonP2PPurchasesHidden(); injectable for tests. */
  purchasesHidden?: boolean;
}

type PackagesState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; packages: ClientCoachPackage[] }
  | { kind: 'unavailable'; reason: 'not_configured' | 'error'; message?: string };

export function PaywallSheet({
  visible,
  message,
  onClose,
  onSubscribe,
  onMessageCoach,
  onGone,
  purchasesHidden,
}: PaywallSheetProps) {
  const noCoach = useCoachlessClient();
  const hidden = (purchasesHidden ?? nonP2PPurchasesHidden()) || noCoach;
  if (hidden) {
    return (
      <CoachManagedAccessSheet
        visible={visible}
        onClose={onClose}
        onMessageCoach={onMessageCoach}
        onGone={onGone}
        noCoach={noCoach}
      />
    );
  }
  return (
    <PackagePaywallSheet
      visible={visible}
      message={message}
      onClose={onClose}
      onSubscribe={onSubscribe}
    />
  );
}

/**
 * Hidden-purchase or coachless variant: no packages, prices or Subscribe.
 * One primary recovery action (message the coach or enter a coach code).
 */
function CoachManagedAccessSheet({
  visible,
  onClose,
  onMessageCoach,
  onGone,
  noCoach,
}: {
  visible: boolean;
  onClose: () => void;
  onMessageCoach?: () => void;
  onGone?: () => void;
  noCoach: boolean;
}) {
  return (
    <SheetFrame
      visible={visible}
      onClose={onClose}
      onGone={onGone}
      testID="paywall-coach-managed"
      title={noCoach ? COACHLESS_TITLE : COACH_MANAGED_TITLE}
      message={noCoach ? COACHLESS_BODY : COACH_MANAGED_BODY}
      close="Not now"
      action={onMessageCoach ? { label: noCoach ? COACHLESS_CTA : 'Message your coach', onPress: onMessageCoach, testID: 'paywall-message-coach' } : null}
    />
  );
}

/** The sheet both variants stand on (MOCK-C5 C_end): the gold top rule, a serif title, one forest button, a quiet link. */
function SheetFrame({ visible, onClose, onGone, testID, title, message, close, action, children }: {
  visible: boolean;
  onClose: () => void;
  onGone?: () => void;
  testID?: string;
  title: string;
  message: string;
  close: string;
  action: { label: string; onPress: () => void; testID: string } | null;
  children?: React.ReactNode;
}) {
  const { semanticColors: sc } = useTheme();
  const bottom = useBottomInset();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose} onDismiss={onGone}>
      <View style={[styles.backdrop, { backgroundColor: sc.overlay }]} testID="paywall-sheet">
        <View style={[styles.sheet, { backgroundColor: sc.bgPrimary }]} testID={testID}>
          <View style={[styles.grip, { backgroundColor: sc.border }]} />
          <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottom + layout.footerTopGap }]}>
            <Text style={[styles.title, { color: sc.textPrimary }]} accessibilityRole="header">{title}</Text>
            <Text style={[styles.message, { color: edgeInk(sc) }]}>{message}</Text>
            {children}
            {action ? <PrimaryButton label={action.label} onPress={action.onPress} testID={action.testID} wrap /> : null}
            <TextLink label={close} onPress={onClose} tone="accent" testID="paywall-close" style={styles.close} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function PackagePaywallSheet({
  visible,
  message,
  onClose,
  onSubscribe,
}: Omit<PaywallSheetProps, 'onMessageCoach' | 'purchasesHidden'>) {
  const { semanticColors: sc } = useTheme();
  const ink = edgeInk(sc);
  const [pkgState, setPkgState] = useState<PackagesState>({ kind: 'idle' });

  const loadPackages = useCallback(async () => {
    setPkgState({ kind: 'loading' });
    const res = await clientPaymentsApi.getPackages();
    if (!res.ok) {
      if (res.reason === 'error') {
        logger.warn('PaywallSheet', 'getPackages failed', res.message);
      }
      setPkgState({
        kind: 'unavailable',
        reason: res.reason,
        message: res.reason === 'error' ? res.message : undefined,
      });
      return;
    }
    setPkgState({ kind: 'ready', packages: res.data });
  }, []);

  useEffect(() => {
    if (visible) {
      void loadPackages();
    } else {
      setPkgState({ kind: 'idle' });
    }
  }, [visible, loadPackages]);

  const renderPackages = () => {
    if (pkgState.kind === 'loading') {
      return (
        <View style={[styles.packageRow, { backgroundColor: sc.bgSurface, borderColor: sc.border }]} testID="paywall-loading">
          <StyleCLoadingLines rows={1} />
        </View>
      );
    }
    if (pkgState.kind === 'unavailable') {
      // Structured copy (Rule 9): one clear sentence + one explicit action.
      const copy =
        pkgState.reason === 'not_configured'
          ? 'Your coach has not enabled plans yet. Please reach out to them.'
          : "Plans did not load just now. Tap Subscribe to keep trying.";
      return (
        <Text style={[styles.unavailable, { color: ink }]} testID="paywall-packages-unavailable">
          {copy}
        </Text>
      );
    }
    if (pkgState.kind === 'ready' && pkgState.packages.length === 0) {
      return (
        <Text style={[styles.unavailable, { color: ink }]}>
          No plans are currently available from your coach.
        </Text>
      );
    }
    if (pkgState.kind !== 'ready') return null;
    return (
      <View style={styles.packageList} testID="paywall-package-list">
        {pkgState.packages.map((pkg) => (
          <TouchableOpacity
            key={pkg.id}
            onPress={() => onSubscribe(pkg.id)}
            style={[styles.packageRow, { backgroundColor: sc.bgSurface, borderColor: sc.border, borderLeftColor: palette.camel }]}
            accessibilityRole="button"
            testID={`paywall-package-${pkg.id}`}
          >
            <Text style={[styles.packageName, { color: sc.textPrimary }]}>{pkg.name}</Text>
            {pkg.description ? <Text style={[styles.packageDescription, { color: ink }]}>{pkg.description}</Text> : null}
            <Text style={[styles.packagePrice, { color: sc.accentText }]}>{formatPrice(pkg)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  return (
    <SheetFrame
      visible={visible}
      onClose={onClose}
      title="Choose a Plan"
      message={message ?? 'Select a coaching package to unlock this feature.'}
      close="Maybe later"
      action={{ label: 'See all plans', onPress: () => onSubscribe(), testID: 'paywall-subscribe' }}
    >
      {renderPackages()}
    </SheetFrame>
  );
}

function formatPrice(pkg: ClientCoachPackage): string {
  const currency = (pkg.currency || 'usd').toUpperCase();
  const amount = pkg.price.toFixed(2);
  if (pkg.type === 'recurring' && pkg.interval) {
    return `${currency} ${amount} / ${pkg.interval}`;
  }
  return `${currency} ${amount}`;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, borderTopWidth: 3, borderTopColor: palette.romanAccent,
    maxHeight: '90%', overflow: 'hidden',
  },
  grip: { alignSelf: 'center', width: 40, height: 5, borderRadius: radius.chip, marginTop: 10 },
  scroll: { paddingHorizontal: layout.gutter, paddingTop: 16 },
  title: { ...typography.h2 },
  message: { ...typography.body, marginTop: 8, marginBottom: 20 },
  unavailable: { ...typography.body, marginBottom: 20 },
  packageList: { marginBottom: 8 },
  packageRow: {
    borderWidth: StyleSheet.hairlineWidth, borderLeftWidth: 3, borderRadius: radius.card, borderTopLeftRadius: 0, borderBottomLeftRadius: 0,
    padding: 16, marginBottom: 12,
  },
  packageName: { ...typography.h2, letterSpacing: 0 },
  packageDescription: { ...typography.bodySmall, marginTop: 4 },
  packagePrice: { ...typography.h3, letterSpacing: 0, fontVariant: ['tabular-nums'], marginTop: 8 },
  close: { marginTop: 8 },
});

export default PaywallSheet;
