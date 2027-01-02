/**
 * CoachCodeSheet — enter a coach code after signup (coachless Home).
 *
 *   1. Live validation: POST /coachless/coach-code/check (no write) shows the
 *      coach's name or the specific refusal. A complete generated code
 *      (TGP- + 7, or the older GP- + 6) or the pre-filled code is checked at
 *      once; any other well-formed text (e.g. a vanity code) after a typing
 *      pause. Only the latest check is applied.
 *   2. Join: POST /coachless/coach-code/redeem with an Idempotency-Key. One
 *      key per code; a retry of the same code reuses it (a lost answer
 *      replays the same result), a different code gets a new key.
 *   3. Welcome moment from the redeem answer: the coach, then the next step:
 *      an active plan from the code (Done), the featured plan through the
 *      Day 1 plan sheet (Choose a plan), or a message to the coach when the
 *      coach sells no plan in the app or the code's free plan waits for the
 *      onboarding agreement (a granted client is never sent to pay).
 *
 * Opened with no code filled in, a line under Cancel leads to support (FIRST-WEEK-M).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { typography, radius } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { track } from '../../lib/analytics';
import { generateIdempotencyKey } from '../../utils/idempotency';
import { patchUserCache, readUserCacheSync } from '../../lib/userCache';
import { useRomanJoinOfferHold } from '../../lib/romanJoinOffer';
import { presentJoinFrom } from '../../lib/joinPackage';
import { useNextWindow } from '../../hooks/useNextWindow';
import { useSandSheet } from '../../screens/client/active-workout/useSandSheet';
import { useEntitlement } from '../../entitlements/EntitlementProvider';
import { logger } from '../../utils/logger';
import { priceLabel, purchasableFromCoachPackage } from '../../lib/planTerms';
import { isCompleteInviteCode } from '../../lib/inviteCodeInput';
import {
  checkCoachCode,
  coachlessFailureOf,
  failureFromCheck,
  isWellFormedCoachCode,
  redeemCoachCode,
  type CoachCard,
  type CoachlessFailure,
  type RedeemResult,
} from '../../api/coachlessApi';
import { grantState, keepsIdempotencyKey, refusalLine } from './coachlessCopy';
import { useCoachSharingNotice } from '../../lib/coachSharingNotice';
import CoachSharingNotice from '../coachSharing/CoachSharingNotice';
import InviteCoachCardDetails from '../invite/InviteCoachCardDetails';
import { SupportEmailFallback, useSupportEmail } from '../support/SupportEmailFallback';
import { nameOrNull, YOUR_COACH, atStart } from '../../utils/userName';

/** Typing pause before a code that is not TGP- + 7 or GP- + 6 (e.g. vanity) is checked. */
export const CHECK_DEBOUNCE_MS = 1200;

export interface CoachCodeSheetProps {
  visible: boolean;
  /** Prefill (the featured code when opened from the offer). */
  initialCode?: string | null;
  onClose: () => void;
  /** The word of an iPhone that it has gone, for a page that keeps it mounted until then. */
  onGone?: () => void;
  /** Attached: the server state changed (refetch Home). */
  onAttached: (result: RedeemResult) => void;
  /** Welcome -> Day 1 plan sheet, the featured package first when there is one. */
  onChoosePlan: (featuredPackageId: string | null) => void;
  /** Welcome -> the coach thread (coach sells no plan in the app). */
  onMessageCoach: () => void;
  /** Tests pass 0. */
  debounceMs?: number;
}

type Check =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'valid'; coach: CoachCard }
  | { state: 'refused'; failure: CoachlessFailure };

const norm = (s: string) => s.trim().toUpperCase();
/** Left over the code box when the keyboard is up: the clock (24 on Android) and a little air. */
const ABOVE_BOX = 32;

export function featuredPlanLine(result: RedeemResult): string | null {
  const pkg = result.next.featured_package;
  if (!pkg) return null;
  const p = purchasableFromCoachPackage(pkg);
  return p ? `${pkg.name}, ${priceLabel(p)}` : pkg.name;
}

export default function CoachCodeSheet({
  visible,
  initialCode,
  onClose,
  onGone,
  onAttached,
  onChoosePlan,
  onMessageCoach,
  debounceMs = CHECK_DEBOUNCE_MS,
}: CoachCodeSheetProps) {
  const { semanticColors: sc } = useTheme();
  const { refreshEntitlement } = useEntitlement();
  const [code, setCode] = useState(initialCode ?? '');
  const [check, setCheck] = useState<Check>({ state: 'idle' });
  const [joining, setJoining] = useState(false);
  const [joinFailure, setJoinFailure] = useState<CoachlessFailure | null>(null);
  const [welcome, setWelcome] = useState<RedeemResult | null>(null);
  const keyRef = useRef<{ code: string; key: string } | null>(null);
  const checkSeq = useRef(0);
  // The way out to the page of the code's package.
  const { open: goOut, close: goneOut, onGone: isOut, there: goingOut } = useNextWindow<null>();
  const sheet = useSandSheet(visible && !goingOut); // Android: a dark clock first, this page is light and Home is green
  // B-SHARE-127: the sentence above Join; its version is sent with the code.
  const sharingVersion = useCoachSharingNotice();

  // Owner 62y2: the Roman and AI offer waits until this sheet closes.
  useRomanJoinOfferHold(visible);
  useEffect(() => {
    if (visible) setCode(initialCode ?? '');
  }, [visible, initialCode]);
  // With the keyboard up at large text, Cancel sat under it (LO-845 N3): scroll towards the end when the keyboard
  // opens, once Android has shortened the sheet for it (after that event), and when the check line or coach card
  // grows the sheet, so Join and Cancel come into view above it. Never past the box in use: where all of it does not
  // fit, the sheet stops with the box just under the clock and Join is a scroll away (LS-1106 C1, LO-1106 C1).
  const scrollRef = useRef<ScrollView>(null);
  const keyboardUp = useRef(false);
  const boxTop = useRef<number | null>(null); // the code box, from the top of the sheet; null on the welcome, which has none
  const toEnd = useCallback(() => {
    if (!keyboardUp.current) return;
    if (boxTop.current === null) scrollRef.current?.scrollToEnd({ animated: true });
    else scrollRef.current?.scrollTo({ y: Math.max(0, boxTop.current - ABOVE_BOX), animated: true }); // the phone stops at the end
  }, []);
  useEffect(() => {
    if (!visible) return undefined;
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      keyboardUp.current = true;
      toEnd();
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      keyboardUp.current = false;
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [visible, toEnd]);

  // Live validation (debounced; a stale answer never overwrites a newer one).
  useEffect(() => {
    if (!visible) {
      checkSeq.current += 1;
      return; // an iPhone still draws it while it leaves: it leaves as it was
    }
    setJoinFailure(null);
    if (welcome || !isWellFormedCoachCode(code)) {
      checkSeq.current += 1;
      setCheck({ state: 'idle' });
      return;
    }
    const seq = ++checkSeq.current;
    setCheck({ state: 'idle' }); // "Checking the code" only once the request is sent.
    const t = setTimeout(() => {
      setCheck({ state: 'checking' });
      checkCoachCode(code)
        .then((r) => {
          if (seq !== checkSeq.current) return;
          setCheck(
            r.valid
              ? { state: 'valid', coach: r.coach }
              : { state: 'refused', failure: failureFromCheck(r.code) },
          );
        })
        .catch((err: unknown) => {
          if (seq !== checkSeq.current) return;
          setCheck({ state: 'refused', failure: coachlessFailureOf(err) });
        });
    }, isCompleteInviteCode(code) || norm(code) === norm(initialCode ?? '') ? 0 : debounceMs);
    return () => clearTimeout(t);
  }, [code, visible, welcome, debounceMs, initialCode]);

  const join = useCallback(async () => {
    if (!visible || joining || !isWellFormedCoachCode(code)) return; // an iPhone still draws it while it leaves: Cancel is Cancel
    const n = norm(code);
    if (!keyRef.current || keyRef.current.code !== n) {
      keyRef.current = { code: n, key: generateIdempotencyKey() };
    }
    setJoining(true);
    setJoinFailure(null);
    const asker = readUserCacheSync()?.id;
    try {
      const result = await redeemCoachCode(code, keyRef.current.key, sharingVersion);
      keyRef.current = null;
      const paidFirst = result.status === 'checkout_required';
      if (!paidFirst) {
        // Local mirror only; the server already holds the attach.
        await patchUserCache({ coach_id: result.coach.id }, asker).catch((e: unknown) =>
          logger.warn('CoachCodeSheet', 'user cache patch failed', e),
        );
        // B-386-SOL-1: a code with a free or prepaid plan activates access on the
        // server; refresh the shared gate now (the same refresh checkout uses),
        // not only on the next foreground.
        void refreshEntitlement().catch((e: unknown) =>
          logger.warn('CoachCodeSheet', 'entitlement refresh after redeem failed', e),
        );
      }
      track('coachless_code_redeemed', { already_attached: result.already_attached });
      // B-PACKAGE-135: the code's package screen (FinishJoining) takes over from the welcome, once this sheet has gone:
      // an iPhone says so (onDismiss), elsewhere at once. It leaves as it is, still busy, and takes no second tap.
      let next: (() => void) | undefined;
      if (presentJoinFrom(result, (show) => { next = show; }) || paidFirst) {
        goOut(null);
        goneOut(() => {
          onClose();
          next?.();
        });
        if (!paidFirst) onAttached(result);
        return;
      }
      boxTop.current = null;
      setWelcome(result);
      onAttached(result);
      setJoining(false);
    } catch (err) {
      const failure = coachlessFailureOf(err);
      if (!keepsIdempotencyKey(failure.code)) keyRef.current = null;
      track('coachless_code_refused', { code: failure.code });
      setJoinFailure(failure);
      setJoining(false);
    }
  }, [visible, code, joining, onAttached, onClose, goOut, goneOut, refreshEntitlement, sharingVersion]);

  const close = useCallback(() => {
    if (joining) return;
    onClose(); // each opening is a sheet of its own: nothing to clear
  }, [joining, onClose]);

  const shown = joinFailure ?? (check.state === 'refused' ? check.failure : null);
  const canJoin = isWellFormedCoachCode(code) && !joining;

  return (
    <>{sheet.clock}<Modal
      visible={sheet.visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
      onDismiss={() => {
        isOut();
        onGone?.();
      }}
    >
      <AndroidKeyboardSpace style={{ backgroundColor: sc.bgPrimary }}><ScrollView
        ref={scrollRef}
        onContentSizeChange={toEnd}
        onLayout={toEnd}
        style={{ flex: 1, backgroundColor: sc.bgPrimary }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        testID="coach-code-sheet"
      >
        {welcome ? (
          <Welcome
            result={welcome}
            onDone={close}
            onChoosePlan={() => {
              const id = welcome.next.featured_package?.id ?? null;
              close();
              onChoosePlan(id);
            }}
            onMessage={() => {
              close();
              onMessageCoach();
            }}
          />
        ) : (
          <>
            <Text style={[styles.eyebrow, { color: sc.textMuted }]}>COACH CODE</Text>
            <Text style={[styles.title, { color: sc.textPrimary }]}>Enter a coach code</Text>
            <Text style={[styles.body, { color: sc.textMuted }]}>
              A coach code connects this account to a coach for coaching and programs.
            </Text>
            <TextInput
              value={code}
              onChangeText={(t) => setCode(t.toUpperCase())}
              onLayout={(e) => { boxTop.current = e.nativeEvent.layout.y; }}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              maxLength={40}
              placeholder="GP-A1B2C3"
              placeholderTextColor={sc.textMuted}
              accessibilityLabel="Coach code"
              testID="coach-code-input"
              onSubmitEditing={() => void join()}
              returnKeyType="go"
              style={[styles.input, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgSurface }]}
            />
            <View style={styles.status} accessibilityLiveRegion="polite">
              {check.state === 'checking' ? (
                <Text style={[styles.small, { color: sc.textMuted }]} testID="coach-code-checking">
                  Checking the code
                </Text>
              ) : shown ? (
                <Text style={[styles.small, { color: sc.accentText }]} testID="coach-code-refusal">
                  {refusalLine(shown)}
                </Text>
              ) : check.state === 'valid' ? (
                <>
                  <Text style={[styles.small, { color: sc.textPrimary }]} testID="coach-code-valid">
                    {pairedLine(check.coach)}
                  </Text>
                  <InviteCoachCardDetails
                    headline={check.coach.headline}
                    specialties={check.coach.specialties}
                    testID="coach-code-card"
                  />
                </>
              ) : null}
            </View>
            <CoachSharingNotice
              version={sharingVersion}
              coachName={check.state === 'valid' ? coachOf(check.coach) : null}
            />
            <Pressable
              onPress={() => void join()}
              disabled={!canJoin}
              accessibilityRole="button"
              accessibilityLabel="Join this coach"
              accessibilityState={{ disabled: !canJoin, busy: joining }}
              testID="coach-code-join"
              style={({ pressed }) => [
                styles.cta,
                { backgroundColor: canJoin ? sc.accent : sc.disabledBg, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              {joining ? (
                <ActivityIndicator color={sc.textOnAccent} />
              ) : (
                <Text style={[styles.ctaText, { color: canJoin ? sc.textOnAccent : sc.textOnDisabled }]}>Join</Text>
              )}
            </Pressable>
            <Pressable onPress={close} accessibilityRole="button" testID="coach-code-cancel" style={styles.secondary}>
              <Text style={[styles.secondaryText, { color: sc.textPrimary }]}>Cancel</Text>
            </Pressable>
            {initialCode ? null : <NoCodeYet />}
          </>
        )}
      </ScrollView></AndroidKeyboardSpace>
    </Modal></>
  );
}

/** FIRST-WEEK-M (#CABO-E27): a person with no code at hand has a way on. */
function NoCodeYet() {
  const { semanticColors: sc } = useTheme();
  const email = useSupportEmail('Support request');
  return (
    <>
      <Pressable onPress={() => void email.open()} accessibilityRole="button" accessibilityLabel="No code yet? Contact support"
        accessibilityHint="Opens an email to support" testID="coach-code-no-code" style={({ pressed }) => [styles.noCode, { opacity: pressed ? 0.6 : 1 }]}>
        <Text style={[styles.noCodeText, { color: sc.textPrimary }]}>
          No code yet? <Text style={[styles.noCodeLink, { color: sc.accentText }]}>Contact support</Text>
        </Text>
      </Pressable>
      <SupportEmailFallback handle={email} textStyle={[styles.small, { color: sc.textPrimary }]} linkColor={sc.accentText} testID="coach-code-support" centered />
    </>
  );
}

/** The coach by name, else by business name; null with neither. */
const coachOf = (c: CoachCard): string | null => nameOrNull(c.name) ?? nameOrNull(c.business_name);
const pairedLine = (c: CoachCard) => (coachOf(c) ? `Coach: ${coachOf(c)}` : `You will be paired with ${YOUR_COACH}.`);

function Welcome({
  result,
  onDone,
  onChoosePlan,
  onMessage,
}: {
  result: RedeemResult;
  onDone: () => void;
  onChoosePlan: () => void;
  onMessage: () => void;
}) {
  const { semanticColors: sc } = useTheme();
  const { coach } = result;
  const named = coachOf(coach);
  const who = named ?? YOUR_COACH;
  const grant = grantState(result.grant?.status);
  const plan = featuredPlanLine(result);
  const next =
    grant === 'active' ? 'done' : grant === null && result.next.packages_available > 0 ? 'plan' : 'message';
  return (
    <View testID="coach-code-welcome">
      <Text style={[styles.eyebrow, { color: sc.textMuted }]}>WELCOME</Text>
      {coach.photo_url ? (
        <Image source={{ uri: coach.photo_url }} style={styles.photo} accessibilityIgnoresInvertColors />
      ) : null}
      <Text style={[styles.title, { color: sc.textPrimary }]}>
        {!named ? `You're working with ${YOUR_COACH}.` : result.already_attached ? `${named} is already your coach.` : `${named} is now your coach.`}
      </Text>
      {coach.business_name && coach.business_name !== named ? (
        <Text style={[styles.body, { color: sc.textMuted }]}>{coach.business_name}</Text>
      ) : null}
      <Text style={[styles.body, { color: sc.textPrimary }]} testID="coach-code-next">
        {next === 'done'
          ? `Your plan with ${who} is active.`
          : next === 'plan'
            ? plan
              ? `Next, start the plan: ${plan}.`
              : `Next, choose a plan from ${who}.`
            : grant === 'pending'
              ? `This code includes a plan with ${who}. It turns on once the onboarding agreement is accepted. Message ${who} if it does not show in Membership soon.`
              : `${atStart(who)} has no plan to buy in the app yet. Send a message to get started.`}
      </Text>
      <Pressable
        onPress={next === 'done' ? onDone : next === 'plan' ? onChoosePlan : onMessage}
        accessibilityRole="button"
        testID="coach-code-next-cta"
        style={({ pressed }) => [styles.cta, { backgroundColor: sc.accent, opacity: pressed ? 0.85 : 1 }]}
      >
        <Text style={[styles.ctaText, { color: sc.textOnAccent }]}>
          {next === 'done' ? 'Done' : next === 'plan' ? 'Choose a plan' : `Message ${who}`}
        </Text>
      </Pressable>
      {next !== 'done' ? (
        <Pressable onPress={onDone} accessibilityRole="button" testID="coach-code-later" style={styles.secondary}>
          <Text style={[styles.secondaryText, { color: sc.textPrimary }]}>Later</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 28, paddingTop: 40, paddingBottom: 64 },
  eyebrow: { ...typography.eyebrow, marginBottom: 12 },
  title: { ...typography.h2, marginBottom: 12 },
  body: { ...typography.body, marginBottom: 16 },
  small: { ...typography.bodySmall },
  input: {
    ...typography.body,
    borderWidth: 0.5,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
    letterSpacing: 1,
  },
  status: { minHeight: 44, justifyContent: 'center', marginVertical: 8 },
  photo: { width: 64, height: 64, borderRadius: 32, marginBottom: 16 },
  cta: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, marginTop: 8 },
  ctaText: { ...typography.bodyMd },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  secondaryText: { ...typography.bodyMd },
  noCode: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  noCodeText: { ...typography.body, lineHeight: 24, textAlign: 'center' },
  noCodeLink: { fontFamily: typography.bodyMd.fontFamily, fontWeight: typography.bodyMd.fontWeight, textDecorationLine: 'underline' },
});
