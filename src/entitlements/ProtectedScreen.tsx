/**
 * ProtectedScreen — fail-closed entitlement gate.
 *
 * Wraps any paid screen so that, until the client's entitlement is *known
 * to be active*, the underlying screen is never rendered. This is the
 * defensive client mirror of `ClientEntitlementGuard` on the backend (Rule
 * 20 — single source of truth, but doubled here because the backend's
 * entitlement audit found paid surfaces without the guard wired
 * server-side).
 *
 * Policy:
 *   - status='unknown', 'loading' or 'checking' → centered spinner. We
 *     never flash the paywall before we know the answer.
 *   - status='active' → render children.
 *   - status='inactive' → render the paywall (or the coach-managed /
 *     coachless gate).
 *   - status='unavailable' (the check itself failed: weak signal, 5xx) →
 *     "Your access could not be checked" with Try again, which re-runs
 *     the check (FOOD-GATE-RETRY-130). It still fails CLOSED, not open:
 *     a 5xx must not leak a paid surface.
 *   - TRAIN-GATE-128 exception: once the server has confirmed 'active' in
 *     this app session (`confirmedActive`), a re-check ('checking') or a
 *     failed re-check ('unavailable') keeps the children mounted, so a live
 *     workout survives leaving the app and weak gym signal. Only a confirmed
 *     inactive result (or a 402) gates. The backend guard still answers
 *     every paid call, so nothing new is exposed.
 *   - B1 (owner ruling 10-08 23:5x: no client is ever locked out of basic
 *     functions): a screen marked `openToCoachless` (the client's own
 *     logging, workouts, plans, fasting, macros, check-ins and Roman
 *     guidance) is never gated, for ANY client: coachless, coached with a
 *     free package, coached with no package, or coached with a lapsed plan.
 *     These mirror the server routes marked @OpenToCoachlessClient(), which
 *     ClientEntitlementGuard lets through for every client. Screens without
 *     the mark (Community, sessions, Calendar, anything the coach sells)
 *     keep the gate below unchanged. The prop keeps its b#888 name.
 */
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useEntitlement } from './EntitlementProvider';
import { useTheme } from '../theme/ThemeProvider';
import { layout, spacing, typography } from '../theme/tokens';
import { PrimaryButton, Screen } from '../ui';
import { EdgeMasthead, edgeInk } from '../components/EdgeMasthead';
import { EdgeSeal } from '../components/ForestEdgePage';
import { nonP2PPurchasesHidden } from '../config/purchaseSurfaces';
import {
  COACH_MANAGED_BODY, COACH_MANAGED_TITLE, COACHLESS_BODY, COACHLESS_TITLE, COACHLESS_CTA,
} from './PaywallSheet';
import { useCoachlessClient } from '../hooks/useCoachlessClient';

interface ProtectedScreenProps {
  children: React.ReactNode;
  /** The screen's server routes let every client through (B22/B24, B1): never gated. */
  openToCoachless?: boolean;
  /** The stack draws its own Back bar over this screen, so the gate's green starts under it. */
  underBackBar?: boolean;
}

export function ProtectedScreen({ children, openToCoachless = false, underBackBar = false }: ProtectedScreenProps) {
  const {
    entitlementActive, status, confirmedActive, refreshEntitlement, openPlans, messageCoach,
  } = useEntitlement();
  const { semanticColors: sc } = useTheme();
  const noCoach = useCoachlessClient();

  if (openToCoachless) {
    return <>{children}</>;
  }

  if (confirmedActive === true && (status === 'checking' || status === 'unavailable')) {
    return <>{children}</>;
  }

  if (status === 'loading' || status === 'checking' || status === 'unknown') {
    return (
      <View style={[styles.fill, { backgroundColor: sc.bgPrimary }]} testID="protected-screen-loading">
        <EdgeMasthead title={null} underBackBar={underBackBar} />
        <View style={styles.center}><ActivityIndicator size="large" color={sc.accent} /></View>
      </View>
    );
  }

  // The check failed and access was not confirmed in this session (the
  // confirmed case returned above). Say so instead of a plan or coach gate
  // the client may not need, and let them re-run the check.
  if (status === 'unavailable') {
    return (
      <Gate
        underBackBar={underBackBar}
        testID="protected-screen-check-failed"
        icon="cloud-offline-outline"
        title="Your access could not be checked"
        body="Check the connection, then try again."
        label="Try again"
        onPress={() => {
          void refreshEntitlement();
        }}
        buttonID="protected-screen-try-again"
      />
    );
  }

  // Audit #304 B1 (App Review 3.1.1): on hidden iOS builds the gate never
  // says "Choose a Plan" or offers plans; the coach manages access.
  // A coachless client uses the same calm gate to reach the existing code sheet.
  if (entitlementActive !== true && (nonP2PPurchasesHidden() || noCoach)) {
    return (
      <Gate
        underBackBar={underBackBar}
        testID="protected-screen-coach-managed"
        icon={noCoach ? 'people-outline' : 'lock-closed-outline'}
        title={noCoach ? COACHLESS_TITLE : COACH_MANAGED_TITLE}
        body={noCoach ? COACHLESS_BODY : COACH_MANAGED_BODY}
        label={noCoach ? COACHLESS_CTA : 'Message your coach'}
        onPress={messageCoach}
        buttonID="protected-screen-message-coach"
      />
    );
  }

  // Fail closed: only an explicit `true` lets paid content render.
  if (entitlementActive !== true) {
    return (
      <Gate
        underBackBar={underBackBar}
        testID="protected-screen-paywall"
        icon="lock-closed-outline"
        title="Choose a Plan"
        body="Select a coaching package to access this feature."
        label="View Plans"
        onPress={openPlans}
        buttonID="protected-screen-view-plans"
      />
    );
  }

  return <>{children}</>;
}

interface GateProps {
  testID: string;
  icon: React.ComponentProps<typeof EdgeSeal>['icon'];
  title: string;
  body: string;
  label: string;
  onPress: () => void;
  buttonID: string;
  underBackBar: boolean;
}

/** The calm page in place of the screen (MOCK-C5 C_locked, C_empty): the title on the green, a mark, a line, one button. */
function Gate({ testID, icon, title, body, label, onPress, buttonID, underBackBar }: GateProps) {
  const { semanticColors: sc } = useTheme();
  return (
    // No edge of its own: the masthead takes the top, and every gated screen stands over the tab bar.
    <Screen testID={testID} edges={[]} centerContent header={<EdgeMasthead title={title} underBackBar={underBackBar} />} contentStyle={styles.page}>
      <EdgeSeal icon={icon} />
      <Text style={[styles.body, { color: edgeInk(sc) }]}>{body}</Text>
      <PrimaryButton label={label} onPress={onPress} testID={buttonID} wrap />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  page: { paddingTop: spacing.xl, gap: layout.gutter },
  body: { ...typography.body, textAlign: 'center' },
});

export default ProtectedScreen;
