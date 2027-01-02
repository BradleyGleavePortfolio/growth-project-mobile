/**
 * ConnectProviderSheet — bottom sheet that authorizes ONE wearable provider.
 *
 * UX bible (Agent 1 §3.6 Provider OAuth Sheet): a single-purpose sheet with a
 * provider brand header, a one-line plain-language statement of what data we'll
 * read, and one primary action — Continue. Contextual permission: this is only
 * ever reached when the user has chosen to connect, never front-loaded.
 *
 * Two fully-implemented connect flows, branched on the provider's auth model:
 *
 *   • Cloud OAuth (Oura, WHOOP, Garmin, Fitbit, Strava, …): Continue calls
 *     `POST /v1/wearables/connections/oauth/start` to mint the authorization
 *     URL + CSRF state, then opens it via `WebBrowser.openAuthSessionAsync`.
 *     The provider redirects to the SERVER callback, which swaps the code and
 *     sends the browser back with a single-use ticket; the sheet then finishes
 *     the link with `oauth/complete` (A6, AUTHB-05: only the signed-in person
 *     who started it can) and invalidates the connections cache so the hub
 *     re-reads the new status. We do NOT handle tokens client-side (#1/#12).
 *
 *   • On-device (Apple HealthKit, Health Connect, Samsung Health): there is no
 *     server OAuth round-trip — the user grants access through the platform's
 *     native permission UI. Continue drives the real native permission request
 *     via `connectOnDeviceProvider` (the single native seam), then re-reads the
 *     connection list so the hub reflects the granted state. Every outcome —
 *     granted, denied, store-not-installed, or unsupported-on-this-platform —
 *     renders an explicit, polished state; there is no placeholder and no
 *     silent failure.
 *
 * Built on React Native's `Modal` with a slide-up sheet container (the repo has
 * no `@gorhom/bottom-sheet` dependency, and PR-HK-1-mobile must not add deps —
 * CFG owns package.json). The presentation is sheet-like (bottom-anchored,
 * rounded top, dim scrim, swipe-to-dismiss affordance via the grabber + scrim
 * tap) to satisfy the BottomSheet intent without a new dependency.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import {
  claimReturnTicket,
  configFor,
  isOnDeviceProvider,
  wearablesConnectionsApi,
  type WearableProvider,
} from '../../../api/wearablesConnectionsApi';
import {
  useInvalidateWearableConnections,
  useStartOauth,
} from '../../../hooks/useWearableConnections';
import {
  connectOnDeviceProvider,
  openHealthConnectPermissions,
  openHealthConnectStore,
} from '../../../services/health/onDeviceConnect';
import { signOut } from '../../../services/authActions';
import {
  beginOnDeviceConnect,
  connectOnDevice,
  deviceSourceFor,
  resumeOnDeviceImport,
  type OnDeviceImportOutcome,
  type OnDeviceSource,
} from '../../../services/health/onDeviceSync';
import {
  currentAuthGeneration,
  OnDeviceSessionChangedError,
  type SessionFence,
} from '../../../services/health/sessionFence';
import {
  cloudConnectFailureMessage,
  cloudFinishFailureMessage,
  cloudReturnFailed,
  cloudReturnedErrorMessage,
  cloudReturnTicket,
  cloudSessionLockedMessage,
  connectFailureMessage,
  ctaLabelFor,
  emptyImportMessage,
  INGEST_DISABLED_COPY,
  partialImportMessage,
  permissionOutcomeMessage,
  returnFromSettingsMessage,
  settingsDidNotOpenMessage,
  type OnDeviceMessage,
} from './onDeviceCopy';
import {
  HEALTH_CONNECT_DISABLED_MESSAGE,
  isHealthConnectProviderDisabled,
} from '../../../config/healthConnect';
import { colors, layout, lightTokens, radius, spacing, typography, withAlpha } from '../../../theme/tokens';
import { emitTutorialSignal } from '../../../tutorial/tutorialEvents';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { LetterTile } from './healthStyleC';

/**
 * The auth-session return URL. The backend server callback swaps the code,
 * then redirects the in-app browser to this app-scheme deep link (with a
 * single-use ticket, A6), which closes the auth session and hands control back
 * to this sheet. The
 * scheme (`tgp://`) is the app's registered scheme (see RootNavigator linking).
 */
const RETURN_URL = 'tgp://wearables/connected';

export interface ConnectProviderSheetProps {
  /** The provider to connect, or null when the sheet is closed. */
  provider: WearableProvider | null;
  /** Whether the sheet is visible. */
  visible: boolean;
  /** Called to dismiss the sheet (scrim tap, grabber, cancel, or completion). */
  onClose: () => void;
  /**
   * Called after a connect flow returns (success or dismissed) so the parent
   * can react — typically a no-op because the cache is already invalidated
   * here, but exposed for the parent to close the sheet / show a toast.
   */
  onConnected?: () => void;
  /** The client has no coach: the disclosure names no coach (FW-BODY U10). */
  coachless?: boolean;
  /**
   * A6 (AUTHB-05): a returned link ticket the app link delivered
   * (ConnectionsScreen) rather than the sign-in window; the sheet finishes it.
   */
  returnTicket?: string | null;
  /**
   * WATCH-GUIDE-M: opened by the watch guide. The title says what is asked, three short lines say what, when and who in
   * place of the disclosure, and a source that connected with nothing to bring in closes the sheet: the guide's next page
   * says what comes and when. `who` is the coach as a sentence names them ("Sam, your coach").
   */
  guided?: { who: string } | null;
}

/**
 * Bottom-sheet authorize flow for a single provider. Renders nothing when no
 * provider is selected.
 */
export default function ConnectProviderSheet({
  provider,
  visible,
  onClose,
  onConnected,
  coachless = false,
  returnTicket = null,
  guided = null,
}: ConnectProviderSheetProps) {
  const { height, fontScale } = useWindowDimensions();
  const startOauth = useStartOauth();
  const invalidate = useInvalidateWearableConnections();
  const [error, setError] = useState<string | null>(null);
  /**
   * What the primary button does after an on-device message: start Connect
   * again, continue an incomplete import (Sol B-317-2), or nothing (the
   * button is hidden and the person closes the sheet).
   */
  const [retry, setRetry] = useState<OnDeviceMessage['action']>('connect');
  const [ctaOverride, setCtaOverride] = useState<string | undefined>(undefined);
  const [resumeTarget, setResumeTarget] = useState<{
    source: OnDeviceSource;
    connectionId: string;
    partial: boolean;
  } | null>(null);
  const [requestingOnDevice, setRequestingOnDevice] = useState(false);
  const [importing, setImporting] = useState(false);
  /** The source connected and the sheet stays open to explain (empty import). */
  const [connectedNotice, setConnectedNotice] = useState(false);
  const isGuided = guided != null;
  /** A6: a returned cloud link is being finished. */
  const [finishing, setFinishing] = useState(false);

  /**
   * S14 round 3 (Sol A-317-1): the session fence for the current on-device
   * Connect run. Created on the Continue tap BEFORE the native permission
   * prompt, so the run stays bound to the person who tapped; cancelled when
   * the sheet closes or unmounts, so a late continuation never adopts
   * whoever is signed in by then.
   */
  const attemptRef = useRef<SessionFence | null>(null);
  /**
   * S-WEAR-3 (Sol B-317-6): synchronous attempt epoch. Bumped on every
   * Continue tap and, synchronously, on close, provider change and unmount.
   * A Connect run captures it BEFORE its first await and goes on only while
   * it is unchanged, so closing the sheet while the signed-in person is
   * still being read (before any fence exists) stops the run too: no
   * permission prompt, registration, local grant or phone read.
   */
  const epochRef = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      epochRef.current += 1;
      attemptRef.current?.cancel();
      attemptRef.current = null;
    };
  }, []);
  useEffect(() => {
    // Closing the sheet (or switching provider) ends the run and its state.
    epochRef.current += 1;
    attemptRef.current?.cancel();
    attemptRef.current = null;
    setError(null);
    setRetry('connect');
    setCtaOverride(undefined);
    setResumeTarget(null);
    setConnectedNotice(false);
    // B-317-11: busy state belongs to the attempt; a run that is still
    // settling for the previous sheet never keeps this one disabled.
    setImporting(false);
    setRequestingOnDevice(false);
    setFinishing(false);
  }, [visible, provider]);

  /**
   * B-317-11: an on-device attempt is current only while this sheet is
   * mounted, still on the epoch it started on (close, provider change,
   * unmount and a new Continue all move it) and still holds the attempt's
   * fence. Every continuation after an await asks this before any visible
   * effect, Sentry report or busy-state write.
   */
  const isCurrentAttempt = useCallback(
    (epoch: number, fence: SessionFence | null) =>
      mountedRef.current && epochRef.current === epoch && attemptRef.current === fence,
    [],
  );

  const onDevice = provider != null && isOnDeviceProvider(provider);
  const config = provider != null ? configFor(provider) : null;
  const buildDisabled =
    provider != null && isHealthConnectProviderDisabled(provider);

  const showMessage = useCallback((message: OnDeviceMessage | null) => {
    if (!mountedRef.current || message == null) return;
    setError(message.text);
    setRetry(message.action);
    setCtaOverride(message.cta);
  }, []);

  /**
   * A6 (AUTHB-05): finish a returned cloud link with its single-use ticket.
   * Success closes the sheet with a success haptic; a refused or expired
   * ticket keeps it open with the failed-return copy and Continue, and any
   * other failure with the cloud connect copy for its status.
   */
  const finishReturn = useCallback(
    async (ticket: string, target: WearableProvider) => {
      if (!claimReturnTicket(ticket)) return; // the other return path has it
      const epoch = epochRef.current;
      const generation = currentAuthGeneration();
      const current = () =>
        mountedRef.current && epochRef.current === epoch && currentAuthGeneration() === generation;
      setFinishing(true);
      try {
        await wearablesConnectionsApi.completeOauth(ticket);
        invalidate();
        if (!current()) return;
        void HapticService.success();
        emitTutorialSignal('wearable_connected');
        onConnected?.();
        onClose();
      } catch (err) {
        invalidate();
        if (current()) showMessage(cloudFinishFailureMessage(err, configFor(target).displayName));
      } finally {
        if (current()) setFinishing(false);
      }
    },
    [invalidate, onConnected, onClose, showMessage],
  );

  useEffect(() => {
    if (visible && provider != null && returnTicket) void finishReturn(returnTicket, provider);
  }, [visible, provider, returnTicket, finishReturn]);

  const handleCloudConnect = useCallback(
    async (target: WearableProvider, epoch: number) => {
      const name = configFor(target).displayName;
      // Sol B-317-10: the attempt is live only while this sheet is mounted and
      // showing this attempt (the epoch moves on close, provider change,
      // unmount and a new Continue) AND nobody has signed out or switched
      // account since the tap (sign-out bumps the auth generation first,
      // synchronously). Captured before the first await.
      const generation = currentAuthGeneration();
      const sameSession = () => currentAuthGeneration() === generation;
      const current = () => mountedRef.current && epochRef.current === epoch && sameSession();
      let result: WebBrowser.WebBrowserAuthSessionResult;
      try {
        const { authorizationUrl } = await startOauth.mutateAsync(target);
        if (!current()) return; // sheet closed while the link was minted
        // Open the provider authorization URL in an in-app auth session. The
        // server callback completes the exchange; the session closes when the
        // server redirects back to RETURN_URL (or the user dismisses it).
        // GOOGLE-FOLLOWUP-M (#ALM-E135): a private window on iPhone, so iOS shows
        // no "Wants to Use ... to Sign In" box before the provider's page.
        result = await WebBrowser.openAuthSessionAsync(authorizationUrl, RETURN_URL, {
          preferEphemeralSession: true,
        });
      } catch (err) {
        // Sol B-317-8: map the status and machine code, never one generic line.
        if (current()) showMessage(cloudConnectFailureMessage(err, name));
        return;
      }
      if (!current()) {
        // A stale completion (sheet closed, replaced or unmounted while the
        // browser was open) never announces, connects or closes anything. In
        // the same session the authoritative list is still re-read, because
        // the server may have finished the connection.
        if (sameSession()) invalidate();
        return;
      }
      if (result.type === 'locked') {
        showMessage(cloudSessionLockedMessage(name));
        return;
      }
      // Regardless of success/dismiss, re-read the authoritative connection
      // list — the server may have completed the connection even if the
      // in-app session reported a dismiss (e.g. redirect handled out-of-band).
      invalidate();
      // B-WEARLIST-125: the server callback reports a failed connect in the
      // return URL; keep the sheet open with a retry instead of closing it.
      if (result.type === 'success' && cloudReturnFailed(result.url)) {
        showMessage(cloudReturnedErrorMessage(name));
        return;
      }
      const ticket = result.type === 'success' ? cloudReturnTicket(result.url) : null;
      if (ticket != null) {
        await finishReturn(ticket, target);
        return;
      }
      // Client tutorial: only an explicit success counts as connected; a
      // dismiss is confirmed (or not) by the re-read connections list.
      if (result.type === 'success') emitTutorialSignal('wearable_connected');
      if (result.type === 'success' || result.type === 'dismiss') {
        onConnected?.();
        onClose();
      }
    },
    [startOauth, invalidate, onConnected, onClose, showMessage, finishReturn],
  );

  /**
   * Act on an import outcome. Only a COMPLETE import closes the sheet as a
   * success; an incomplete one keeps the sheet open with a truthful message
   * and a working Continue import / Try again action (Sol B-317-2).
   */
  const handleImportOutcome = useCallback(
    (outcome: OnDeviceImportOutcome, name: string, target: WearableProvider, firstRun: boolean) => {
      invalidate();
      if (!mountedRef.current) return;
      if (outcome.kind === 'disabled') {
        showMessage({ text: INGEST_DISABLED_COPY, action: 'none' });
        return;
      }
      if (outcome.kind === 'not_authorized') {
        setResumeTarget(null);
        showMessage({
          text: `This phone is no longer set up to sync ${name} for your account. Tap Continue to connect ${name} again.`,
          action: 'connect',
        });
        return;
      }
      if (!outcome.complete) {
        setResumeTarget({
          source: outcome.source,
          connectionId: outcome.connectionId,
          partial: outcome.postedCount > 0,
        });
        emitTutorialSignal('wearable_connected');
        showMessage(partialImportMessage(name, outcome));
        return;
      }
      setResumeTarget(null);
      emitTutorialSignal('wearable_connected');
      if (firstRun && outcome.postedCount === 0 && !isGuided) {
        // Connected, nothing to bring in (S-WEAR-3): say so and where to check,
        // instead of closing as if data had arrived. B-362-1 / Sol B-362-4:
        // the host's onConnected closes the sheet, so it is not called; the
        // list was re-read above and the person closes the sheet.
        setConnectedNotice(true);
        showMessage(emptyImportMessage(target, name));
        return;
      }
      onConnected?.();
      onClose();
    },
    [invalidate, onConnected, onClose, showMessage, isGuided],
  );

  const runImport = useCallback(
    async (
      name: string,
      target: WearableProvider,
      firstRun: boolean,
      run: () => Promise<OnDeviceImportOutcome>,
      epoch: number,
      fence: SessionFence,
    ) => {
      // B-317-11: the import belongs to the attempt that started it. The
      // sheet stays mounted across close and reopen (ConnectionsScreen only
      // changes visible / provider), so a mount check alone would let a late
      // import act on the NEXT sheet. Captured before the first await.
      const generation = currentAuthGeneration();
      const current = () => isCurrentAttempt(epoch, fence);
      const staleSettled = () => {
        // The phone may have sent data before the close: in the same session
        // the authoritative list is still re-read. Nothing else happens: no
        // success signal, onConnected, close, message or Sentry report.
        if (currentAuthGeneration() === generation) invalidate();
      };
      if (current()) setImporting(true);
      try {
        const outcome = await run();
        if (!current() || currentAuthGeneration() !== generation) {
          // Closed, replaced or unmounted meanwhile, or the session ended or
          // switched while the last pass finished: no success is announced.
          staleSettled();
          return;
        }
        handleImportOutcome(outcome, name, target, firstRun);
      } catch (err) {
        if (!current()) {
          staleSettled();
          return;
        }
        if (currentAuthGeneration() !== generation) {
          // Still this sheet, but the session ended or switched while the
          // import ran: the session-change copy, no re-read for the next
          // person and no Sentry report for a failure the stop caused.
          showMessage(connectFailureMessage(new OnDeviceSessionChangedError(), name));
          return;
        }
        invalidate();
        // The failure copy (and its Sentry report) is built only for the
        // current attempt.
        showMessage(connectFailureMessage(err, name));
      } finally {
        if (current()) setImporting(false);
      }
    },
    [handleImportOutcome, invalidate, isCurrentAttempt, showMessage],
  );

  const handleOnDeviceConnect = useCallback(
    async (target: WearableProvider, epoch: number) => {
      const name = messageNameFor(target);
      // Sol B-317-6: the attempt is live only while the sheet is mounted,
      // visible and showing this provider (the epoch moves on any of those).
      const current = () => mountedRef.current && epochRef.current === epoch;
      // Bind the run to the person who tapped, BEFORE the native prompt.
      let fence: SessionFence;
      try {
        fence = await beginOnDeviceConnect();
      } catch (err) {
        if (current()) showMessage(connectFailureMessage(err, name));
        return;
      }
      if (!current()) {
        // Closed while the signed-in person was being read: discard the late
        // fence; nothing is prompted, registered, recorded or read.
        fence.cancel();
        return;
      }
      attemptRef.current?.cancel();
      attemptRef.current = fence;
      try {
        // Sign-out may already have begun (it stops every fence at once).
        fence.throwIfStopped();
      } catch (err) {
        showMessage(connectFailureMessage(err, name));
        return;
      }

      // Sol B-317-9: native setup (availability, initialization) awaits before
      // the permission screen; the helper asks this after each of those awaits
      // and right before the screen opens, so a close, unmount, provider
      // change or sign-out during setup opens no new prompt.
      const live = (): boolean => {
        if (attemptRef.current !== fence || !current()) return false;
        try {
          fence.throwIfStopped();
          return true;
        } catch {
          return false;
        }
      };
      const outcome = await connectOnDeviceProvider(target, live);
      if (attemptRef.current !== fence || !current()) return; // sheet closed meanwhile
      if (outcome === 'stopped') {
        // Still this sheet, so the session moved during setup: say so (the
        // same copy as a session change after the prompt). No prompt opened.
        try {
          fence.throwIfStopped();
        } catch (err) {
          showMessage(connectFailureMessage(err, name));
        }
        return;
      }
      switch (outcome) {
        case 'disabled':
          showMessage({ text: HEALTH_CONNECT_DISABLED_MESSAGE, action: 'none' });
          return;
        case 'granted': {
          // S14: permission granted on-device. Register the device source,
          // record the tapping person's local authorization for this phone,
          // and import the last 30 days so the Health and Sleep views show
          // real data. connectOnDevice re-checks the fence before every step.
          const source = deviceSourceFor(target);
          if (source == null) {
            showMessage(permissionOutcomeMessage('unsupported', target, name));
            return;
          }
          await runImport(name, target, true, () => connectOnDevice(source, fence), epoch, fence);
          return;
        }
        default:
          showMessage(permissionOutcomeMessage(outcome, target, name));
      }
    },
    [runImport, showMessage],
  );

  /** Open Health Connect permissions or its Play Store page (S-WEAR-3). */
  const handleOpenExternal = useCallback(
    async (kind: 'settings' | 'store', name: string) => {
      // C-317-c: the message is for the sheet that asked; a close, provider
      // change or unmount while the settings or store app opens drops it.
      const epoch = epochRef.current;
      const opened =
        kind === 'settings' ? await openHealthConnectPermissions() : await openHealthConnectStore();
      if (!mountedRef.current || epochRef.current !== epoch) return;
      showMessage(opened ? returnFromSettingsMessage(name) : settingsDidNotOpenMessage(kind, name));
    },
    [showMessage],
  );

  const handleResume = useCallback(async () => {
    if (provider == null || resumeTarget == null) return;
    const name = messageNameFor(provider);
    const fence = attemptRef.current;
    if (fence == null) {
      showMessage({
        text: `Tap Continue to connect ${name} again.`,
        action: 'connect',
      });
      return;
    }
    // B-317-11: a resume continues the current attempt (same epoch and
    // fence), captured synchronously before the first await.
    const epoch = epochRef.current;
    setError(null);
    setRequestingOnDevice(true);
    try {
      await runImport(
        name,
        provider,
        false,
        () => resumeOnDeviceImport(resumeTarget.source, resumeTarget.connectionId, fence),
        epoch,
        fence,
      );
    } finally {
      if (isCurrentAttempt(epoch, fence)) setRequestingOnDevice(false);
    }
  }, [provider, resumeTarget, runImport, showMessage, isCurrentAttempt]);

  const handleContinue = useCallback(async () => {
    if (provider == null) return;
    const name = messageNameFor(provider);
    if (isHealthConnectProviderDisabled(provider)) {
      setError(HEALTH_CONNECT_DISABLED_MESSAGE);
      setRetry('none');
      return;
    }
    if (retry === 'resume' && resumeTarget != null) {
      await handleResume();
      return;
    }
    if (retry === 'login') {
      // The session ended: sign out cleanly so the person lands on Log in.
      onClose();
      await signOut();
      return;
    }
    if (retry === 'open_settings' || retry === 'open_store') {
      await handleOpenExternal(retry === 'open_settings' ? 'settings' : 'store', name);
      return;
    }
    // A new attempt: bump the epoch synchronously, before any await.
    epochRef.current += 1;
    const epoch = epochRef.current;
    setError(null);
    setRetry('connect');
    setCtaOverride(undefined);
    setResumeTarget(null);
    setConnectedNotice(false);

    setRequestingOnDevice(true);
    try {
      if (isOnDeviceProvider(provider)) {
        await handleOnDeviceConnect(provider, epoch);
      } else {
        await handleCloudConnect(provider, epoch);
      }
    } finally {
      // B-317-11: only this attempt's own sheet is un-busied; a close or
      // provider change already reset it for the next one.
      if (mountedRef.current && epochRef.current === epoch) setRequestingOnDevice(false);
    }
  }, [
    provider,
    retry,
    resumeTarget,
    handleResume,
    handleOpenExternal,
    handleOnDeviceConnect,
    handleCloudConnect,
    onClose,
  ]);

  const ctaLabel =
    retry === 'resume' && resumeTarget != null
      ? resumeTarget.partial
        ? 'Continue import'
        : 'Try again'
      : ctaLabelFor({ action: retry, cta: ctaOverride });
  const showCta = !buildDisabled && retry !== 'none';
  // B-317-11: the attempt's own busy flag (set for cloud and on-device
  // attempts alike). The shared mint mutation's isPending is not used: a
  // mint still pending for a closed sheet must not disable the next one.
  const continuing = requestingOnDevice || finishing;
  // A connected source is closed, not cancelled (Sol B-362-4).
  const dismissLabel =
    buildDisabled || !showCta || resumeTarget != null || connectedNotice ? 'Close' : 'Cancel';

  // The guide's first look on a low phone or with large letters: the two buttons stand side by side, so the words keep their room.
  const low = isGuided && height / fontScale < 600;
  const beside = low && showCta && error == null && !importing;

  return (
    <Modal
      visible={visible && provider != null}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      accessibilityViewIsModal
    >
      <Pressable
        style={styles.scrim}
        // Both outer parts are closed as elements: an iPhone's screen reader does not go inside one that is.
        accessible={false}
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        onPress={onClose}
      >
        {/* Inner pressable stops scrim taps from closing when tapping the sheet. */}
        <Pressable style={styles.sheet} accessible={false} onPress={() => {}}>
          <View style={styles.grabber} accessibilityElementsHidden />

          {config != null && (
            // Long words with large text scroll; the sheet never runs over the top edge.
            <ScrollView style={styles.scroll} bounces={false} keyboardShouldPersistTaps="handled">
              {guided && !buildDisabled ? <GuidedWords store={config.displayName} who={guided.who} coachless={coachless} low={low} /> : (<>
              <View style={styles.header}>
                <LetterTile name={config.displayName} />
                <Text
                  style={styles.title}
                  accessibilityRole="header"
                  accessibilityLabel={`Connect ${config.displayName}`}
                >
                  Connect {config.displayName}
                </Text>
              </View>

              <Text style={styles.body}>
                {buildDisabled
                  ? HEALTH_CONNECT_DISABLED_MESSAGE
                  : config.dataDescription}
              </Text>

              {onDevice && !buildDisabled && (
                <View
                  style={styles.note}
                  accessibilityRole="text"
                  accessibilityLabel={onDeviceDisclosure(config.displayName, config.provider, coachless)}
                >
                  <Text style={styles.noteText}>
                    {onDeviceDisclosure(config.displayName, config.provider, coachless)}
                  </Text>
                </View>
              )}
              </>)}
            </ScrollView>
          )}

          {config != null && (
            // The buttons stay in sight under the words, with what Continue answers right over them.
            <View style={[styles.foot, beside && styles.beside]}>
              {importing && (
                <Text style={[styles.noteText, styles.importing]} accessibilityLiveRegion="polite">
                  Bringing in your last 30 days of health data. This can take a minute.
                </Text>
              )}

              {error != null && (
                <ScrollView style={[styles.answer, { maxHeight: height * 0.35 - spacing.md }]} bounces={false}>
                  <Text style={styles.error} accessibilityRole="alert">
                    {error}
                  </Text>
                </ScrollView>
              )}

              {showCta && (
                <Pressable
                  style={[styles.cta, beside && styles.half, continuing && styles.ctaDisabled]}
                  onPress={handleContinue}
                  disabled={continuing}
                  accessibilityRole="button"
                  accessibilityState={{
                    disabled: continuing,
                    busy: continuing,
                  }}
                  accessibilityLabel={
                    ctaLabel === 'Continue'
                      ? `Continue connecting ${config.displayName}`
                      : ctaLabel === 'Continue import' || ctaLabel === 'Try again'
                        ? `${ctaLabel} for ${config.displayName}`
                        : ctaLabel
                  }
                >
                  {continuing ? (
                    <ActivityIndicator color={lightTokens.textOnAccent} />
                  ) : (
                    <Text style={styles.ctaText}>{ctaLabel}</Text>
                  )}
                </Pressable>
              )}

              <Pressable
                style={[styles.cancel, beside && styles.half]}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={dismissLabel}
              >
                <Text style={styles.cancelText}>{dismissLabel}</Text>
              </Pressable>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/**
 * B-364-1: the name on-device messages use. Samsung Health shares its data
 * through Health Connect, so what connects, asks and reads is Health Connect.
 */
function messageNameFor(provider: WearableProvider): string {
  return provider === 'SAMSUNG_HEALTH' ? 'Health Connect' : configFor(provider).displayName;
}

/**
 * S14 (C-317-2): what Continue does, shown BEFORE the permission prompt.
 * Plain copy consistent with the approved Apple Health usage string in
 * app.json (coach personalizes training, recovery and check-ins). This is the
 * required data collection for the feature, not the optional AI processing
 * choice (consent box 2), which this sheet does not change. B-364-1: for
 * Samsung Health, Health Connect asks, and every app's Health Connect data
 * is read, not only Samsung Health's. FW-BODY U10: a client with no coach is
 * told what the data is for without a coach, and that a coach they join can
 * see it (the coach read checks the coach link only).
 */
export function onDeviceDisclosure(
  displayName: string,
  provider?: WearableProvider,
  coachless = false,
): string {
  const data =
    provider === 'SAMSUNG_HEALTH'
      ? 'Health Connect data, from Samsung Health and every other app that shares with Health Connect,'
      : `${displayName} data,`;
  const purpose = coachless
    ? 'so your activity, heart rate and sleep show there. If you join a coach, your coach can see this data too.'
    : 'so your coach can personalize your training, recovery, and check-ins.';
  return (
    `When you continue, ${provider === 'SAMSUNG_HEALTH' ? 'Health Connect' : displayName} asks ` +
    `for permission on this phone. TGP Fitness then brings in your last 30 days of ${data} ` +
    `and new data each time you open Health, ${purpose} Nothing is read or shared until you allow it.`
  );
}

/** WATCH-GUIDE-M: the guide's words before the phone asks: what is read, when, and who sees it. */
function GuidedWords({ store, who, coachless, low }: { store: string; who: string; coachless: boolean; low: boolean }) {
  const facts = [
    ['What', `All it can find in ${store}: activity, heart rate, workouts, sleep. Also weight or blood pressure, if an app puts it there.`],
    ['When', 'The last 30 days now. Then new numbers each time you open this app.'],
    ['Who', coachless ? 'You. If you join a coach, your coach can see these too.' : `You and ${who}, for your training, recovery and check-ins.`],
  ] as const;
  return (
    <>
      <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={low ? 1.1 : undefined}>Let this app read your numbers</Text>
      <Text style={styles.guided}>This app is TGP Fitness. Your phone asks you next.</Text>
      <View style={styles.facts}>
        {facts.map(([name, words]) => (
          <View key={name} style={[styles.fact, low && styles.factLow]} accessible accessibilityLabel={`${name}. ${words}`}>
            {low ? null : <Text style={styles.factName}>{name}</Text>}
            <Text style={[styles.guided, styles.factWords]}>{low ? <><Text style={styles.factName}>{name}</Text>{` ${words}`}</> : words}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.guided}>Nothing is read or shared until you allow it.</Text>
    </>
  );
}

const styles = StyleSheet.create({
  guided: { ...typography.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  facts: { marginTop: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: lightTokens.border, marginBottom: spacing.md },
  fact: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderColor: lightTokens.border },
  factName: { ...typography.bodyMd, fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 22, color: colors.ink, minWidth: 48 },
  factWords: { flex: 1 },
  factLow: { paddingVertical: spacing.sm },
  beside: { flexDirection: 'row', gap: spacing.md },
  half: { flex: 1, marginTop: 0 },
  scrim: {
    flex: 1,
    backgroundColor: withAlpha(colors.ink, 0.45),
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.bone,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    maxHeight: '92%',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    // The outlined button ends clear of the home indicator.
    paddingBottom: spacing['3xl'],
  },
  // The words alone give way, down to a line of the title. The foot never shrinks: on a phone, two parts that both shrink,
  // one of them with a least height, push the buttons under the bottom edge (a browser does not show it). A long answer
  // scrolls instead; with its room over the button, which stays, it takes 35 percent of the window.
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
    minHeight: 40,
  },
  foot: {
    paddingTop: spacing.lg,
  },
  answer: {
    flexGrow: 0,
    marginBottom: spacing.md,
  },
  importing: {
    marginBottom: spacing.md,
  },
  grabber: {
    alignSelf: 'center',
    width: spacing['2xl'],
    height: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.stone,
    marginBottom: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  title: {
    ...typography.h2,
    color: colors.ink,
    flexShrink: 1,
  },
  body: {
    ...typography.body,
    color: colors.graphite,
  },
  // A white card, as every group on the Health pages.
  note: {
    backgroundColor: lightTokens.bgSurface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: lightTokens.border,
    borderRadius: radius.card,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  noteText: {
    ...typography.bodySmall,
    color: colors.graphite,
  },
  error: {
    ...typography.bodySmall,
    color: colors.error,
  },
  cta: {
    backgroundColor: colors.forest,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: layout.buttonHeight,
  },
  ctaDisabled: {
    opacity: 0.5,
  },
  ctaText: {
    ...typography.bodyMd,
    color: lightTokens.textOnAccent,
    textAlign: 'center',
  },
  // The outlined second button.
  cancel: {
    borderWidth: 1,
    borderColor: colors.forest,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: layout.buttonHeight,
    marginTop: spacing.md,
  },
  cancelText: {
    ...typography.bodyMd,
    color: colors.forest,
  },
});
