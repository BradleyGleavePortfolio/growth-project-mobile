/**
 * Settings > Privacy > Roman and AI (D2 ruling 2026-10-01; Opus A-05).
 *
 * Box 2 of the onboarding agreement, at any time: shows the current choice
 * from GET /me/ai-consent and lets the client allow it
 * (POST /me/ai-consent/roman with this build's version and copy hash) or
 * withdraw it (DELETE /me/ai-consent/roman), each after a confirmation.
 *
 * Box 1 (the training waiver, and The Growth Project and the coach
 * collecting and using the client's information to coach them) cannot be
 * withdrawn while keeping an account; the screen points to Settings > Account > Delete account.
 *
 * While the consent ledger is not deployed (404 / 503) the screen says the
 * choice is unavailable right now and records nothing.
 *
 * Sol B-310-5: a "no" given during onboarding that the ledger has not
 * confirmed yet is sent first when this screen opens (behind any ledger write
 * already queued); if it still does not go through, the screen says so.
 * Allow here is a newer choice and clears that pending "no" before it is
 * sent; a confirmed Withdraw here settles it.
 *
 * Roman memory, on by default (R11-C2B, owner 2026-10-07 10:18): Allow grants the server's client-ai-v5
 * copy while the server says memory is on (the same rule as box 2 of the consultation), otherwise v4.
 * At the very bottom, a "Roman's memory" switch: ON for a live v5 grant. Off grants client-ai-v4 (Roman
 * stays allowed and stops using his notes). On grants the server's v5 copy again with its sha256. Shown
 * only on a live grant, and for a v4 holder only while the server offers v5.
 * R11-C2C (owner 2026-10-07 11:46): Roman's notes are deleted only with the account (backend #845);
 * there is no control that deletes them. Until #845 is live, production deletes them on memory off, so
 * the off copy says neither "deleted" nor "kept": it is true on both.
 *
 * Owner 62x (2026-10-12): a client with no coach has no access to Roman. The screen shows only that
 * sentence and "Your conversations with Roman", the existing list where prior chats are deleted (its
 * own empty state when there are none). No Allow, Withdraw or memory control, and no ledger read; the
 * server refuses a grant from a client with no coach (403 ROMAN_REQUIRES_COACH).
 *
 * Prototype 74 (ROMAN-ROOM-133, presentation only): the shared src/ui Screen (real insets, so Android
 * clears the status bar), a "Privacy" overline over the serif title, Roman's portrait beside a one-line
 * on/off state, and rounded radius tokens. The consent wording, choices and ledger writes are unchanged.
 *
 * B-A (FIXCONSENT2, b#1047): a live grant is read with the copies on file; every new choice (Allow, memory
 * on, memory off) is made in the copies this screen asks for (client-ai-v6 / v7; v8 / v9 while the crisis flag
 * reads on), shown before it is sent
 * exactly as it is recorded, and each POST / DELETE sends the GET's ask, so its answer reads like the GET's.
 * CONSENT-SETTINGS (owner #162-6, b#1117): it asks for the Health-notes copies first, as P0 does; while the
 * server serves them every new choice is made in them (client-ai-v12 / v10; v13 / v11 while the flag reads on),
 * otherwise in today's (readRomanConsent).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, Text, View } from 'react-native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import RomanAvatar from '../../components/roman/RomanAvatar';
import { Screen } from '../../ui';
import { StyleCProblem, StyleCYouBar, StyleCYouBody, StyleCYouMasthead, styleCCard, styleCYouContent } from '../../ui/layout/StyleCYouPage';
import { colors as palette, layout, radius, typography, type SemanticTokens } from '../../theme/tokens';
import { useTheme, ThemeColors } from '../../theme/ThemeProvider';
import {
  aiConsentApi as defaultApi,
  AiConsentAsk,
  AiConsentOutcome,
  AiConsentStatusResponse,
  AiConsentUpgradeCopy,
} from '../../api/aiConsentApi';
import {
  AI_LEDGER_NOT_SENT,
  drainAiWithdrawal,
  grantAiChoiceAs,
  offeredFamilyOf,
  pinnedMemoryCopy,
  readAiWithdrawalPending,
  readRomanConsent,
  ROMAN_HEALTH_ASK,
  romanBox2MemoryCopyOf,
  romanFamily,
  romanFamilyOf,
  romanGrantBody,
  servesHealthNotes,
  withdrawAiChoiceAs,
  type RomanCopyFamily,
} from '../../lib/consultation/aiConsent';
import { readUserCacheSync } from '../../lib/userCache';
import { romanPrivacyText, useCoachAlert } from '../../lib/romanCrisisSentence';
import { useCrisisAlertNow } from '../../hooks/useFeatureFlags';
import { SUPPORT_EMAIL } from '../../lib/consultation/copy';
import { reportUnexpected } from '../../lib/consultation/report';
import { shortReference } from '../../utils/correlation';
import { logger } from '../../utils/logger';
import { ROMAN_CHATS_COPY } from './romanChatsCopy';

export type RomanAiConsentApi = Pick<typeof defaultApi, 'getStatus' | 'grantRoman' | 'withdrawRoman'>;

type View_ =
  | { phase: 'loading' }
  | { phase: 'unavailable' }
  | { phase: 'error'; offline: boolean; reference: string | null }
  | { phase: 'ready'; status: AiConsentStatusResponse; ask: AiConsentAsk };

export type RomanAiChoice = 'allowed' | 'not_allowed' | 'reconsent' | 'update_app';

export const ROMAN_AI_COPY = {
  title: 'Roman and AI',
  allowedHead: 'Allowed',
  allowedBody: 'Roman and your coach\u2019s AI tools may use your information, processed by Anthropic.',
  notAllowedHead: 'Not allowed',
  notAllowedBody: 'Roman and your coach\u2019s AI tools do not use your information. Your coaching, plan, messages and Roman\u2019s guided tour work as usual.',
  reconsentBody: 'The wording of this choice has changed since you last chose, so it is off for now. You can allow it again below.',
  updateApp: 'This choice has been updated since this version of the app. Please update the app to change it.',
  notSent: 'You were signed out before this choice was saved, so nothing changed. Sign in and choose again.',
  unavailable: `The Roman and AI setting is switched off by TGP Fitness at the moment, so it cannot be changed here yet. Nothing is recorded. You can check back later, or write to support at ${SUPPORT_EMAIL}.`,
  loadOffline: 'The app could not reach the server to load your choice. Check your connection, then tap Try again.',
  loadServer: (ref: string | null) =>
    `The server could not load your choice. Tap Try again. If it keeps happening, write to support at ${SUPPORT_EMAIL}${ref ? ` and mention reference ${ref}` : ''}.`,
  actionOffline:
    'The app could not reach the server, so your change is not confirmed. The choice shown above is the current one. Check your connection, then try again.',
  actionBusy: 'Your choice was changed several times in a row, so this change was not saved. Wait a minute, then try again.',
  actionConflict: 'Your choice was being changed somewhere else at the same moment, so this change was not saved. The choice shown above is the current one. You can change it again.',
  actionServer: (ref: string | null) =>
    `The server could not save your change, so the choice shown above still stands. Try again. If it keeps happening, write to support at ${SUPPORT_EMAIL}${ref ? ` and mention reference ${ref}` : ''}.`,
  allow: 'Allow',
  withdraw: 'Withdraw',
  retry: 'Try again',
  confirmAllowTitle: 'Allow Roman and AI?',
  confirmWithdrawTitle: 'Withdraw your permission?',
  confirmWithdrawBody:
    'Roman and your coach\u2019s AI drafts will stop using your information. Your coaching, plan and messages carry on as before. You can allow it again at any time.',
  cancel: 'Cancel',
  accountLine:
    'Your training agreement, and TGP Fitness and your coach using your information to coach you, stay in place while you have an account. To stop all collection, delete your account in Settings > Account > Delete account.',
  deleteAccount: 'Delete account',
  pendingWithdraw:
    'You switched Roman and AI off during setup, and that is not confirmed yet, so the choice above may still be in place. Tap Withdraw to try again now.',
  allowedMemoryBody:
    'Roman and your coach\u2019s AI tools may use your information, processed by Anthropic. Roman may also keep notes and summaries about you, as described above.',
  memoryLabel: 'Roman\u2019s memory',
  memoryHelper:
    'Roman keeps notes from chats and logs to give answers that fit. Turning this off stops Roman from using them. Notes are deleted when the account is deleted.',
  confirmMemoryOnTitle: 'Turn on Roman\u2019s memory?',
  memoryOn: 'Turn on',
  confirmMemoryOffTitle: 'Turn off Roman\u2019s memory?',
  confirmMemoryOffBody:
    'Roman stops keeping and using notes about you. Roman and AI stay allowed. You can turn it on again at any time.',
  memoryOff: 'Turn off',
  memoryOffDone: 'Roman\u2019s memory is off. Roman no longer uses his notes about you.',
  memoryChanged:
    'The wording of this option changed before your choice was saved, so nothing changed. The current wording and choice are shown here.',
  overline: 'Privacy',
  // Prototype 74: the state beside Roman's portrait (on = a live server grant, as the heading).
  stateOn:
    'Roman is on. Turning Roman off stops sending your data to Anthropic. Your past conversations stay until you delete them.',
  stateOff: 'Roman is off. Your past conversations stay until you delete them.',
  // Owner 62x, verbatim: a client with no coach.
  noAccess: 'You have no access to Roman, but may delete prior data here.',
} as const;

// Every check below uses the copies the server answered with (romanFamilyOf): client-ai-v6 / v7
// (owner 57c), client-ai-v4 / v5 for a live grant of them, coach-free for one recorded before 62y2.
// A new choice uses the copies asked for instead (memorySwitchOf, allowCopyOf, B-A).

/** The server's v5 paragraph for a live client-ai-v5 (memory) grant, or null. */
function memoryParagraphOf(status: AiConsentStatusResponse): string | null {
  const c = status.copy;
  const v = romanFamilyOf(status).memoryVersion;
  if (status.current_version !== v || c?.version !== v) return null;
  const text = c.paragraph?.text;
  return text && text.trim() ? text : null;
}

/** A live client-ai-v5 grant whose text the server sent (Roman memory allowed). */
export function isMemoryAllowed(status: AiConsentStatusResponse): boolean {
  return (
    status.state === 'granted' &&
    status.granted === true &&
    !status.needs_reconsent &&
    status.version === romanFamilyOf(status).memoryVersion &&
    memoryParagraphOf(status) !== null
  );
}

/**
 * What the status means for this build (backend #622 `state`).
 * Withdraw is offered whenever the latest decision is a grant, even of older
 * copy, so a client can always stop it.
 */
export function choiceOf(status: AiConsentStatusResponse): { choice: RomanAiChoice; withdrawable: boolean } {
  const latestIsGrant = status.state === 'granted' || status.state === 'needs_reconsent';
  const base = romanFamilyOf(status).baseVersion;
  if (isMemoryAllowed(status)) return { choice: 'allowed', withdrawable: true };
  if (status.current_version !== base) return { choice: 'update_app', withdrawable: latestIsGrant };
  if (status.state === 'granted' && status.granted && status.version === base) {
    return { choice: 'allowed', withdrawable: true };
  }
  if (latestIsGrant) return { choice: 'reconsent', withdrawable: true };
  return { choice: 'not_allowed', withdrawable: false };
}

/**
 * The "Roman's memory" switch (R11-C2B), or null to show none. ON for a live client-ai-v5 grant. OFF
 * for a live v4 grant while the server says memory is on and sends the pinned v5 copy (`memory_copy`,
 * or `upgrade` from a server before it); `onCopy` is what turning it on grants. The 10-06 server sent
 * `upgrade` without `memory_on`, so it shows nothing. No live grant shows nothing.
 * B-A (b#1047): the live grant is read in its own family, but the new memory agreement must be
 * the `asked` family's (the copies this screen asked for, crisis while the flag reads on), pinned and
 * shown as sent; any other offer (a server before b#1047 offers the family on file) shows no switch.
 */
export function memorySwitchOf(
  status: AiConsentStatusResponse,
  asked: RomanCopyFamily,
): { on: boolean; onCopy: AiConsentUpgradeCopy | null } | null {
  if (isMemoryAllowed(status)) return { on: true, onCopy: null };
  const liveV4 = choiceOf(status).choice === 'allowed' && status.version === romanFamilyOf(status).baseVersion;
  if (!liveV4 || status.memory_on !== true) return null;
  const onCopy = pinnedMemoryCopy(status.memory_copy, asked) ?? pinnedMemoryCopy(status.upgrade, asked);
  return onCopy ? { on: false, onCopy } : null;
}

/** A new choice (not allowed / reconsent): made in the `asked` family, whatever is on file (B-A). */
function isNewChoice(status: AiConsentStatusResponse): boolean {
  const { choice } = choiceOf(status);
  return choice === 'not_allowed' || choice === 'reconsent';
}

/** What Allow grants on a new choice: the asked family's pinned memory copy while memory is on, else null (its base). */
export function allowCopyOf(status: AiConsentStatusResponse, asked: RomanCopyFamily): AiConsentUpgradeCopy | null {
  return isNewChoice(status) ? romanBox2MemoryCopyOf(status, asked) : null;
}

/** The heading: "Allowed" only for a live server grant (C-310-2). */
export function headOf(status: AiConsentStatusResponse): string {
  return status.granted === true && status.state === 'granted' && !status.needs_reconsent
    ? ROMAN_AI_COPY.allowedHead
    : ROMAN_AI_COPY.notAllowedHead;
}

function toView(out: AiConsentOutcome, ask: AiConsentAsk): View_ {
  if (out.kind === 'ok' && out.status) return { phase: 'ready', status: out.status, ask };
  if (out.kind === 'unavailable') return { phase: 'unavailable' };
  const status = out.kind === 'error' ? out.status : null;
  const requestId = out.kind === 'error' ? out.requestId ?? null : null;
  if (status === null && out.kind === 'error') return { phase: 'error', offline: true, reference: null };
  // Unexpected: a short reference, a support path, and a Sentry report.
  reportUnexpected('GET /me/ai-consent', { status, code: out.kind === 'error' ? out.code : out.kind, requestId });
  return { phase: 'error', offline: false, reference: shortReference(requestId) };
}

/**
 * What to say when Allow or Withdraw did not go through (owner rule
 * 2026-10-01 13:34: say what happened and what to do next).
 */
export function actionNoticeOf(out: Extract<AiConsentOutcome, { kind: 'error' }>, op: 'allow' | 'withdraw'): string {
  if (out.status === null) return ROMAN_AI_COPY.actionOffline;
  if (out.status === 429) return ROMAN_AI_COPY.actionBusy;
  if (out.status === 409 && out.code === 'AI_CONSENT_CONFLICT') return ROMAN_AI_COPY.actionConflict;
  reportUnexpected(op === 'allow' ? 'POST /me/ai-consent/roman' : 'DELETE /me/ai-consent/roman', out);
  return ROMAN_AI_COPY.actionServer(shortReference(out.requestId));
}

const defaultSessionUserId = () => readUserCacheSync()?.id ?? null;

export default function RomanAiConsentScreen({
  navigation,
  api = defaultApi,
  sessionUserId = defaultSessionUserId,
}: {
  navigation: NavigationProp<ParamListBase>;
  api?: RomanAiConsentApi;
  /** The signed-in user right now (pending onboarding withdrawal, B-310-5). */
  sessionUserId?: () => string | null;
}) {
  const { colors, semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(colors, sc), [colors, sc]);
  // Owner 62x: a client with no coach has no access to Roman (no ledger read, no controls).
  const cachedUser = readUserCacheSync();
  const coachless = Boolean(cachedUser?.id && !cachedUser.coach_id);
  // CRISIS-APP-COPY: the crisis-sentence copies are asked for exactly while on.
  const crisisAlert = useCrisisAlertNow();
  const crisisOn = crisisAlert();
  // ROMAN-QUIET-M: what a client reads about the coach follows the last answer of the flags, also while this is open.
  const coachAlert = useCoachAlert();
  const [view, setView] = useState<View_>({ phase: 'loading' });
  // B-A: every new choice is made in the copies the server served for the ask on screen (Health-notes while it
  // serves them; FIX-850-R1 B1: crisis or not as the server answered, never rebuilt from the flag), and each write
  // sends the ask whose answer is on screen (b#1047).
  const shownAsk: AiConsentAsk = view.phase === 'ready' ? view.ask : { crisis: crisisOn };
  const asked = view.phase === 'ready' ? offeredFamilyOf(view.status, shownAsk, coachAlert === 'off') : romanFamily(false, crisisOn);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** An onboarding "no" that is still not confirmed after trying again here. */
  const [pendingWithdraw, setPendingWithdraw] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => {
    mounted.current = false;
  }, []);

  const load = useCallback(async () => {
    setView({ phase: 'loading' });
    setNotice(null);
    const uid = sessionUserId();
    // Session fence (B-326-2 round 3): after every await, a result for an
    // account that is no longer signed in is dropped (no state written).
    const stale = () => !mounted.current || sessionUserId() !== uid;
    if (await readAiWithdrawalPending(uid)) {
      const drained = await drainAiWithdrawal(uid, api.withdrawRoman, () => sessionUserId() === uid);
      if (stale()) return;
      setPendingWithdraw(drained === 'failed');
    } else {
      if (stale()) return;
      setPendingWithdraw(false);
    }
    const { out, ask } = await readRomanConsent(api.getStatus, { crisis: crisisAlert() }, stale);
    if (stale()) return;
    if (out.kind === 'ok' && out.status) {
      const c = out.status.copy;
      const f = romanFamilyOf(out.status);
      // C-9: the server copy for this version must be the text shown here.
      const differs =
        c?.version === f.baseVersion &&
        ((!!c.sha256 && c.sha256.toLowerCase() !== f.baseSha256) ||
          (!!c.paragraph && c.paragraph.text !== f.paragraph) ||
          (!!c.box_label && c.box_label.text !== f.boxLabel));
      if (differs) logger.warn('RomanAiConsent', 'server AI copy differs from the app copy for this version');
    }
    setView(toView(out, ask));
  }, [api, crisisAlert, sessionUserId]);

  // The copies on screen: the server's answer, else (while loading) this build's.
  const family = view.phase === 'ready' ? romanFamilyOf(view.status) : romanFamily(false, crisisOn);

  useEffect(() => {
    if (!coachless) void load();
  }, [coachless, load]);

  const act = useCallback(
    async (
      kind: 'allow' | 'withdraw',
      offer: AiConsentUpgradeCopy | null = null,
      doneNotice: string | null = null,
      base: RomanCopyFamily = family,
    ) => {
      if (busy) return;
      setBusy(true);
      setNotice(null);
      const uid = sessionUserId();
      // One queue, fenced by the account that made the choice (Sol B-310-7):
      // if that account is no longer signed in when the write's turn comes,
      // nothing is sent under the new session. Allow is newer than any
      // pending onboarding "no", so it clears that marker at its own turn.
      const out =
        kind === 'allow'
          ? await grantAiChoiceAs(uid, sessionUserId, () =>
              // The offered copy: its version and the server's sha256 of exactly the text shown.
              api.grantRoman(romanGrantBody(offer, base), shownAsk),
            )
          : await withdrawAiChoiceAs(uid, sessionUserId, () => api.withdrawRoman(shownAsk));
      if (!mounted.current) return;
      if (out === AI_LEDGER_NOT_SENT) {
        setBusy(false);
        setNotice(ROMAN_AI_COPY.notSent);
        return;
      }
      // Sent, but the account that chose is no longer signed in (sign-out
      // empties the user cache while this screen is still mounted): show
      // nothing for the old account, and never re-read under the new one.
      const stale = () => !mounted.current || sessionUserId() !== uid;
      if (stale()) return;
      // FIX-850-R1 B2: a write made in today's copies (the server served no Health-notes ones for the grant then on
      // file) asks for them again before the next new agreement, as the first load does; shown only when served, so
      // a live grant is still only read and an older server keeps today's copies.
      const health =
        out.kind === 'ok' && out.status && !shownAsk.healthNotes && !shownAsk.coachFree && !isMemoryAllowed(out.status)
          ? await api.getStatus(ROMAN_HEALTH_ASK)
          : null;
      if (stale()) return;
      setBusy(false);
      if (kind === 'allow' || out.kind === 'ok') setPendingWithdraw(false);
      if (out.kind === 'ok') {
        // B-A: the answer to a write that sent the GET's ask, read like the GET's (never one on file only).
        if (health?.kind === 'ok' && servesHealthNotes(health.status)) setView(toView(health, ROMAN_HEALTH_ASK));
        else if (out.status) setView(toView(out, shownAsk));
        else await load();
        if (doneNotice && !stale()) setNotice(doneNotice);
        return;
      }
      if (out.kind === 'version_mismatch') {
        // #622: the 409 carries no version; re-read the current state, then explain.
        await load();
        if (!stale()) setNotice(offer ? ROMAN_AI_COPY.memoryChanged : ROMAN_AI_COPY.updateApp);
        return;
      }
      if (out.kind === 'unavailable') {
        setNotice(ROMAN_AI_COPY.unavailable);
        return;
      }
      // Re-read, so the screen shows the choice that actually stands, then explain.
      const notice = actionNoticeOf(out, kind);
      await load();
      if (!stale()) setNotice(notice);
    },
    [api, busy, family, load, sessionUserId, shownAsk],
  );

  const confirmAllow = (offer: AiConsentUpgradeCopy | null) =>
    Alert.alert(ROMAN_AI_COPY.confirmAllowTitle, asked.boxLabel.replace(/^Optional: /, ''), [
      { text: ROMAN_AI_COPY.cancel, style: 'cancel' },
      { text: ROMAN_AI_COPY.allow, onPress: () => void act('allow', offer, null, asked) },
    ]);
  // Memory on: the server's memory text of the asked family, as sent, is the confirmation, and its sha256 is what is granted.
  const confirmMemoryOn = (offer: AiConsentUpgradeCopy) =>
    Alert.alert(ROMAN_AI_COPY.confirmMemoryOnTitle, offer.paragraph.text, [
      { text: ROMAN_AI_COPY.cancel, style: 'cancel' },
      { text: ROMAN_AI_COPY.memoryOn, onPress: () => void act('allow', offer) },
    ]);
  // Memory off: the asked family's base grant (client-ai-v6, or v8 while the flag reads on), its exact paragraph shown before it is recorded
  // (Roman stays allowed and stops using his notes; R11-C2C keeps them).
  const confirmMemoryOff = () =>
    Alert.alert(ROMAN_AI_COPY.confirmMemoryOffTitle, `${ROMAN_AI_COPY.confirmMemoryOffBody}\n\n${asked.paragraph}`, [
      { text: ROMAN_AI_COPY.cancel, style: 'cancel' },
      { text: ROMAN_AI_COPY.memoryOff, onPress: () => void act('allow', null, ROMAN_AI_COPY.memoryOffDone, asked) },
    ]);
  const confirmWithdraw = () =>
    Alert.alert(ROMAN_AI_COPY.confirmWithdrawTitle, ROMAN_AI_COPY.confirmWithdrawBody, [
      { text: ROMAN_AI_COPY.cancel, style: 'cancel' },
      { text: ROMAN_AI_COPY.withdraw, style: 'destructive', onPress: () => void act('withdraw') },
    ]);

  const button = (label: string, onPress: () => void, testID: string, quiet = false, hint?: string) => (
    <HapticPressable
      intent="light"
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: busy, busy }}
      style={[quiet ? styles.buttonQuiet : styles.button, busy && styles.disabled]}
      testID={testID}
    >
      <Text style={quiet ? styles.buttonQuietText : styles.buttonText}>{label}</Text>
    </HapticPressable>
  );

  function renderState() {
    if (view.phase === 'loading') {
      return <ActivityIndicator color={colors.primary} accessibilityLabel="Loading your choice" testID="roman-ai-loading" />;
    }
    if (view.phase === 'unavailable' || view.phase === 'error') {
      return (
        <View style={styles.card} testID={`roman-ai-${view.phase}`}>
          <Text style={styles.body} accessibilityLiveRegion="polite">
            {view.phase === 'unavailable'
              ? ROMAN_AI_COPY.unavailable
              : view.offline
                ? ROMAN_AI_COPY.loadOffline
                : ROMAN_AI_COPY.loadServer(view.reference)}
          </Text>
          {button(ROMAN_AI_COPY.retry, () => void load(), 'roman-ai-retry', true)}
        </View>
      );
    }
    const { choice, withdrawable } = choiceOf(view.status);
    // Opus C-310-2: "Allowed" only when the server says it is granted now
    // (never for an older grant waiting for a new choice).
    const head = headOf(view.status);
    const line =
      choice === 'allowed'
        ? isMemoryAllowed(view.status)
          ? ROMAN_AI_COPY.allowedMemoryBody
          : ROMAN_AI_COPY.allowedBody
        : choice === 'reconsent'
          ? ROMAN_AI_COPY.reconsentBody
          : choice === 'update_app'
            ? ROMAN_AI_COPY.updateApp
            : ROMAN_AI_COPY.notAllowedBody;
    return (
      <View style={styles.card} testID={`roman-ai-${choice}`}>
        <Text style={styles.head} accessibilityRole="header" testID="roman-ai-state">{head}</Text>
        <Text style={styles.body}>{line}</Text>
        {choice === 'not_allowed' || choice === 'reconsent'
          ? button(ROMAN_AI_COPY.allow, () => confirmAllow(allowCopyOf(view.status, asked)), 'roman-ai-allow')
          : null}
        {withdrawable && pendingWithdraw ? (
          <Text style={styles.body} accessibilityLiveRegion="polite" testID="roman-ai-pending-withdraw">
            {ROMAN_AI_COPY.pendingWithdraw}
          </Text>
        ) : null}
        {withdrawable ? button(ROMAN_AI_COPY.withdraw, confirmWithdraw, 'roman-ai-withdraw', true) : null}
        {busy ? <ActivityIndicator color={colors.primary} accessibilityLabel="Saving your choice" /> : null}
      </View>
    );
  }

  /** Prototype 74: Roman's portrait beside the on/off state ("on" exactly when the heading says Allowed). */
  function renderStateRow() {
    if (view.phase !== 'ready') return null;
    const on = headOf(view.status) === ROMAN_AI_COPY.allowedHead;
    return (
      <View style={styles.stateRow} testID="roman-ai-state-row">
        <RomanAvatar crop="neutral" size={40} testID="roman-ai-portrait" />
        <Text style={styles.stateLine} testID="roman-ai-state-line">
          {on ? ROMAN_AI_COPY.stateOn : ROMAN_AI_COPY.stateOff}
        </Text>
      </View>
    );
  }

  /** The "Roman's memory" switch at the very bottom (never during a pending "no"). */
  function renderMemorySwitch() {
    const sw = view.phase === 'ready' && !pendingWithdraw ? memorySwitchOf(view.status, asked) : null;
    if (!sw) return null;
    const onCopy = sw.onCopy;
    return (
        <View style={[styles.card, styles.switchRow]} testID="roman-ai-memory-row">
          <View style={styles.switchText}>
            <Text style={styles.head}>{ROMAN_AI_COPY.memoryLabel}</Text>
            <Text style={styles.caption}>{ROMAN_AI_COPY.memoryHelper}</Text>
          </View>
          <Switch
            value={sw.on}
            onValueChange={(next) => {
              if (!next) confirmMemoryOff();
              else if (onCopy) confirmMemoryOn(onCopy);
            }}
            disabled={busy}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.white}
            accessibilityRole="switch"
            accessibilityLabel={ROMAN_AI_COPY.memoryLabel}
            accessibilityHint={ROMAN_AI_COPY.memoryHelper}
            accessibilityState={{ checked: sw.on, disabled: busy }}
            testID="roman-ai-memory-switch"
          />
        </View>
    );
  }

  const openChats = () => navigation.navigate('RomanConversations');

  if (coachless) {
    // Owner 62x: the sentence and one way to the existing list of prior chats, which has its delete
    // actions and its own empty state. The one action, so the one filled button.
    return (
      <View style={styles.container} testID="roman-ai-screen" ph-no-capture>
        <Screen edges={['top']} contentStyle={styleCYouContent} header={<StyleCYouBar onBack={() => navigation.goBack()} />}>
          <StyleCYouMasthead eyebrow={ROMAN_AI_COPY.overline} title={ROMAN_AI_COPY.title} />
          <StyleCYouBody style={styles.page}>
            <View style={styles.card}><Text style={styles.body} testID="roman-ai-no-access">{ROMAN_AI_COPY.noAccess}</Text></View>
            {button(ROMAN_CHATS_COPY.entryLabel, openChats, 'roman-ai-conversations', false, ROMAN_CHATS_COPY.entryHint)}
          </StyleCYouBody>
        </Screen>
      </View>
    );
  }

  return (
    // C-310-4: excluded from analytics autocapture, so the Allow / Withdraw
    // choice never reaches product analytics.
    <View style={styles.container} testID="roman-ai-screen" ph-no-capture>
      <Screen edges={['top']} contentStyle={styleCYouContent} header={<StyleCYouBar onBack={() => navigation.goBack()} />}>
        <StyleCYouMasthead eyebrow={ROMAN_AI_COPY.overline} title={ROMAN_AI_COPY.title}>{renderStateRow()}</StyleCYouMasthead>
        <StyleCYouBody style={styles.page}>
          <View style={styles.card}>
            <Text style={styles.body} testID="roman-ai-paragraph">
              {view.phase === 'ready' && isNewChoice(view.status)
                ? // B-A: a new choice shows the one pinned copy it grants, exactly (the asked family's).
                  (allowCopyOf(view.status, asked)?.paragraph.text ?? asked.paragraph)
                : romanPrivacyText(
                    (view.phase === 'ready' && isMemoryAllowed(view.status) && memoryParagraphOf(view.status)) ||
                      family.paragraph,
                    coachAlert,
                  )}
            </Text>
          </View>
          {renderState()}
          {notice ? <StyleCProblem live="polite" testID="roman-ai-notice">{notice}</StyleCProblem> : null}
          {/* Owner 10-01 20:32 + OR-110-1: chats are kept until the client deletes
              them or their account, so they can be found and deleted here. */}
          {button(ROMAN_CHATS_COPY.entryLabel, openChats, 'roman-ai-conversations', true)}
          <View style={styles.card}>
            <Text style={styles.caption} testID="roman-ai-account-line">{ROMAN_AI_COPY.accountLine}</Text>
            {button(ROMAN_AI_COPY.deleteAccount, () => navigation.navigate('DeleteAccount'), 'roman-ai-delete-account', true)}
          </View>
          {renderMemorySwitch()}
        </StyleCYouBody>
      </Screen>
    </View>
  );
}

function makeStyles(colors: ThemeColors, sc: SemanticTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    page: { paddingTop: layout.gutter },
    // On the green, under the title: Roman's portrait beside the on or off line.
    stateRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 16 },
    stateLine: { ...typography.body, lineHeight: 23, flex: 1, color: sc.textOnAccent },
    card: { ...styleCCard(sc), padding: 16, gap: 12 },
    head: { ...typography.h3, color: sc.textPrimary },
    body: { ...typography.body, lineHeight: 24, color: sc.textPrimary },
    caption: { ...typography.bodySmall, lineHeight: 20, color: palette.graphite },
    switchRow: { flexDirection: 'row', alignItems: 'center' },
    switchText: { flex: 1, gap: 4 },
    button: {
      minHeight: layout.buttonHeight,
      borderRadius: radius.button,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: sc.accent,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    buttonText: { ...typography.bodyMd, lineHeight: 22, textAlign: 'center', color: sc.textOnAccent },
    buttonQuiet: {
      minHeight: layout.buttonHeight,
      borderRadius: radius.button,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: sc.accent,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    buttonQuietText: { ...typography.bodyMd, lineHeight: 22, textAlign: 'center', color: sc.accentText },
    disabled: { opacity: 0.5 },
  });
}
