/**
 * RomanChatScreen — the Roman Phase 1 chat surface (client + coach).
 *
 * One screen serves both ROMAN_SURFACES (roman.dto.ts L18). The host surface is
 * passed as a route param (`surface`) — ClientNavigator passes 'client',
 * CoachNavigator passes 'coach' — so there is no client-side role-guessing and
 * the value is always one the backend @IsIn(ROMAN_SURFACES) accepts.
 *
 * FACE+VOICE (operator rule, P0): Roman's face renders with every Roman-voiced
 * string — the header carries his avatar, the empty state (RomanGreeting), each
 * assistant bubble, the typing indicator, and every typed state. No new
 * client-side Roman prose exists beyond romanVoice.ts, which is sourced from the
 * identity spec (cited there per string).
 *
 * Typed states (brief §3): loading skeleton, "Roman unavailable" (404 flag-off
 * — calm, no retry loop), offline, generic error, send-failure (the words come
 * back into the empty composer, else Roman's card keeps them), rate-limited
 * (calm backoff copy), and the daily AI cap pop-up (AiDailyCapModal, owner
 * words + local reset time).
 *
 * ROMAN-CHAT-CLEAR-M (owner #DYN-E90, point 3): the box is empty the moment
 * Send is tapped and open while Roman thinks; the quick-start chips show only
 * while the chat has no message of the client. No message is lost on the way:
 * its words, send-once key and quote wait beside the box (lib/chatDrafts) until
 * its answer ends the send, also after Back or a closed app.
 *
 * Emotional target (DESIGN_INTELLIGENCE §5.1): the user leaves feeling attended
 * to and in capable hands. Primary path (Hick's Law §4.4): a single composer +
 * send — no competing actions on the surface.
 *
 * B30 (owner 14:57, "a luxurious AI chat room, the UI and class of a premium
 * Anthropic mixed with iMessage"; prototype 69-73): serif "Roman" title with
 * its overline, a launch state with Roman's whole portrait and one line, four
 * quick-start chips that send fixed prompts, Roman's replies as serif reading
 * text that fades in paragraph by paragraph (Reduce Motion: at once), the
 * client's turns as quiet bubbles, and the composer with the forest send
 * square in the src/ui Screen footer, above the keyboard and the gesture bar.
 *
 * Owner 2026-10-09 00:0x: a client with no coach, or a 403 ROMAN_REQUIRES_COACH,
 * gets the "Join a coach" lock instead of the room. Nothing is sent to Roman.
 */
import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavigationContext } from '@react-navigation/native';
import { chatSignIn, useChatDraft, type ChatDraft, type FailedSend } from '../../lib/chatDrafts';
import * as Clipboard from 'expo-clipboard';
import { generateIdempotencyKey } from '../../utils/idempotency';
import {
  AccessibilityInfo,
  Alert,
  FlatList,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { Screen } from '../../ui';
import RomanRoomHead from './RomanRoomHead';
import RomanQuickStarts from '../../components/roman/RomanQuickStarts';
import RomanAvatar from '../../components/roman/RomanAvatar';
import RomanGreeting from '../../components/roman/RomanGreeting';
import RomanPrivacyLine from '../../components/roman/RomanPrivacyLine';
import RomanMessageBubble from '../../components/roman/RomanMessageBubble';
import RomanTypingIndicator from '../../components/roman/RomanTypingIndicator';
import RomanComposer from '../../components/roman/RomanComposer';
import RomanState from '../../components/roman/RomanState';
import AiRefusalNotice from '../../components/ai/AiRefusalNotice';
import AiDailyCapModal from '../../components/ai/AiDailyCapModal';
import RomanConsentGate from '../../components/roman/RomanConsentGate';
import RomanLoadingSkeleton from '../../components/roman/RomanLoadingSkeleton';
import { aiRefusalCopy } from '../../lib/ai/aiRefusal';
import { useRomanReveal } from '../../components/roman/useRomanReveal';
import RomanHeldCard from '../../components/roman/RomanHeldCard';
import {
  romanPoolEmpty,
  romanRateLimited,
  ROMAN_LOADING_OLDER,
  ROMAN_REPLY_ANNOUNCE_PREFIX,
  ROMAN_HELD_NOT_SENT,
  ROMAN_HELD_NOT_SENT_KEPT,
  ROMAN_HELD_NO_ANSWER,
  ROMAN_HELD_NOT_READY,
  ROMAN_AI_ON_ASK_AGAIN,
} from '../../components/roman/romanVoice';
import { useRomanChat } from './useRomanChat';
import RomanLogBox from './logbox/RomanLogBox';
import { MoreBelow, useLogBoxPlace } from './logbox/logBoxPlace';
import { spokenBox } from '../../utils/log/logBox';
import { openFood } from '../../navigation/openFood';
import { useClientStore } from '../../store/clientStore';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { logger } from '../../utils/logger';
import { authEpoch, onAuthEpochChange } from '../../services/accountBinding';
import { reportMessage, type RomanMessage, type RomanSurface } from '../../api/romanApi';
import type { ReportReason } from '../../api/messagesApi';
import MessageActionSheet from '../../components/messaging/MessageActionSheet';
import ReportMessageSheet from '../../components/messaging/ReportMessageSheet';
import ReplyComposer from '../../components/messaging/ReplyComposer';
import {
  behindPlace, isInChat, isLocalRomanId, placeInChat, quotedReply, romanQuoteExcerpt, splitRomanQuote, typedWords, withRomanQuote,
} from '../../components/roman/romanReply';
import { spacing, typography } from '../../theme/tokens';
import JoinCoachState, { ROMAN_LOCK_BODY, ROMAN_LOCK_TITLE, useClientNeedsCoach } from '../../components/coachless/JoinCoachState';
import { useTheme } from '../../theme/useTheme';
import { featureFlags } from '../../config/featureFlags';
import CreditPoolEmptyLinks from '../../components/coach/credits/CreditPoolEmptyLinks';

export interface RomanChatScreenProps {
  /** Host surface; defaults to 'client' when a route omits it. */
  surface?: RomanSurface;
}

/** Roman's locked state for a client with no coach (Back keeps the stack). */
function RomanCoachLock(): React.ReactElement {
  const navigation = useContext(NavigationContext);
  return (
    <JoinCoachState
      roman
      title={ROMAN_LOCK_TITLE}
      body={ROMAN_LOCK_BODY}
      onBack={navigation ? () => navigation.goBack() : undefined}
      testID="roman-coach-lock"
    />
  );
}

export default function RomanChatScreen({
  surface = 'client',
}: RomanChatScreenProps): React.ReactElement {
  const needsCoach = useClientNeedsCoach();
  // Checked before the room mounts, so no session is opened for them.
  if (surface === 'client' && needsCoach) return <RomanCoachLock />;
  // COACH-AI-CONSENT: the coach room opens only while the coach's own Roman is on.
  if (surface === 'coach') {
    return (
      <RomanConsentGate surface="coach">
        <RomanChatRoom surface="coach" />
      </RomanConsentGate>
    );
  }
  return <RomanChatRoom surface={surface} />;
}

/** The chat a selection belongs to: this sign-in (auth epoch) and the open session. */
function useChatKey(sessionId: string | null): string {
  const [epoch, setEpoch] = useState(authEpoch);
  useEffect(() => onAuthEpochChange(setEpoch), []);
  return `${epoch}:${sessionId ?? ''}`;
}

type ChatBoundSet = (next: RomanMessage | null | ((cur: RomanMessage | null) => RomanMessage | null)) => void;

/**
 * A Roman reply picked in one chat (KT-13, FIX-950R1). It reads as null the moment the chat
 * changes (no frame where an erased reply is still drawn or sent) and is then let go. The setter
 * is stable and always files a pick under the chat open now, so a memoised hold handler works
 * in every chat, and a late clear from an older send can only drop the reply it sent.
 */
function useChatBound(chat: string): [RomanMessage | null, ChatBoundSet] {
  const [held, setHeld] = useState<{ chat: string; m: RomanMessage } | null>(null);
  const chatRef = useRef(chat);
  useEffect(() => {
    chatRef.current = chat;
    setHeld((h) => (h && h.chat !== chat ? null : h));
  }, [chat]);
  const set = useCallback<ChatBoundSet>(
    (next) =>
      setHeld((h) => {
        const now = chatRef.current;
        const cur = h && h.chat === now ? h.m : null;
        const m = typeof next === 'function' ? next(cur) : next;
        return m ? { chat: now, m } : null;
      }),
    [],
  );
  return [held && held.chat === chat ? held.m : null, set];
}

function RomanChatRoom({ surface }: { surface: RomanSurface }): React.ReactElement {
  const navigation = useContext(NavigationContext);
  const { semanticColors: sc } = useTheme();
  const user = useCurrentUser();
  const {
    phase,
    session,
    isFirstOpen,
    messages,
    sending,
    sendError,
    nextCursor,
    loadingOlder,
    reload,
    loadOlder,
    send,
    readBoxes,
    clearSendError,
  } = useRomanChat(surface);
  // CHAT-DISCARD (owner 10-21): half-typed text stays with this chat on the device (src/lib/chatDrafts.ts).
  const [draft, setDraft, {
    keyFor, keepFailed, keptSend, aside, setAside, dropAside, backToBox, whenRead, dropFailed,
  }] = useChatDraft('roman');
  // Shown after AI help is allowed for a message the server already stored.
  const [askAgainHint, setAskAgainHint] = useState(false);
  // ROMAN-CHAT-CLEAR-M: the key of the send that is out, the words last sent from this room (`typed`: as they stood in
  // the box), and the last message the server stored without an answer (its words stand in the chat; the card's Send
  // again uses them). `spent`: the server is done with that send, so Send again is a new message, without the quote the
  // stored one carries.
  const outKey = useRef<string | null>(null);
  const lastSent = useRef({ words: '', typed: '' });
  const stored = useRef<{ key: string; spent: boolean } | null>(null);
  // OS "Reduce Motion" preference. When ON, the auto-scroll to the newest turn
  // is instant rather than animated, matching the reduced-motion parity the
  // typing indicator already honours (R3 P2-1). Defaults to motion-on so a
  // failed probe never strands the latest message off-screen.
  const [reduceMotion, setReduceMotion] = useState(false);
  // ROMAN-HOLD-M (#197-D3): the held reply (menu open), the reply being
  // answered (quote strip over the composer) and the reply being reported.
  // KT-13 (FIX-950R1): each belongs to the chat and sign-in it was picked in, so an
  // erase, Delete all, a fresh or another chat, or a sign-out drops it at once.
  const chat = useChatKey(session?.id ?? null);
  const [actionTarget, setActionTarget] = useChatBound(chat);
  const [replyTarget, setReplyTarget] = useChatBound(chat);
  const [reportTarget, setReportTarget] = useChatBound(chat);
  // The chat open now, for a report that settles after the chat it was sent from is gone (FIX-950R2).
  const chatNow = useRef(chat);
  useLayoutEffect(() => {
    chatNow.current = chat;
  }, [chat]);

  // QUOTE-KEY-REOPEN-M: a quoted send whose key is kept (still out, or "not ready yet") keeps its quote with that key
  // (lib/chatDrafts), so after Back, a reopen or a restart the strip comes back over the same words, and Send rebuilds
  // the exact words the key was filed under. Only in the session it was picked in (R2: another drops the quote, the key
  // stays), and only while the box rebuilds those words byte for byte; otherwise nothing is drawn, as before. Runs once
  // the session's chat key is known: useChatBound (above, so its effect runs first) drops a pick filed before it.
  // Never after a sign-out, sign-in or re-bootstrap while the room is open (KT-13: the pick's sign-in is gone).
  const sessionId = session?.id ?? null;
  const openEpoch = useRef(authEpoch());
  const restoredFor = useRef<string | null>(null);
  useEffect(() => {
    const kept = keptSend();
    const q = kept?.quote;
    // The client room only (canHold), its session open, no strip up, a quote kept, the sign-in it opened under.
    if (surface !== 'client' || !sessionId || replyTarget || !kept || !q) return;
    // LS-988R1 C3: decided once per chat, when the kept words first reach the box; never on a later keystroke.
    if (restoredFor.current === chat) return;
    restoredFor.current = chat;
    if (authEpoch() !== openEpoch.current) return;
    if (q.session !== sessionId) {
      keepFailed(kept.text, kept.key);
      return;
    }
    if (withRomanQuote(q.excerpt, draft).trim() !== kept.text) return;
    setReplyTarget(quotedReply(q));
  }, [chat, sessionId, draft, replyTarget, surface, keptSend, keepFailed, setReplyTarget]);
  // LS-988R1 C1: the strip this room shows now (none once the room has closed), for a send that ends later.
  const stripNow = useRef(replyTarget);
  stripNow.current = replyTarget;
  const roomOpen = useRef(true);
  useEffect(() => {
    roomOpen.current = true;
    return () => { roomOpen.current = false; };
  }, []);
  // R3: Cancel reply, or another reply picked, drops the kept quote (not the key), so a reopen never brings it back.
  const dropKeptQuote = useCallback((unless?: string) => {
    const kept = keptSend();
    if (kept?.quote && kept.quote.id !== unless) keepFailed(kept.text, kept.key);
  }, [keptSend, keepFailed]);

  // ROMAN-CHAT-CLEAR-M: the words of a send that did not go through (`sent`, beside the box under `key`) go back into an
  // empty box. Beside other words, or another reply picked meanwhile, nothing is replaced: Roman's card keeps them. A
  // quote belongs to the chat it was picked in (KT-13): in another chat the words go on without it. True: in the box.
  const sessionNow = useRef(sessionId);
  sessionNow.current = sessionId;
  const bringBack = useCallback((key: string, sent: FailedSend, typed: string, keep: boolean) => {
    const { quote } = sent;
    const here = !quote || quote.session === sessionNow.current;
    const left: FailedSend = here ? { ...sent, held: true } : { text: sent.text, key: sent.key, held: true };
    if (!dropAside(key, left)) {
      if (!roomOpen.current) return false; // a Roman opened since has settled it
      setAside(left);
    }
    if (roomOpen.current && !stripNow.current && backToBox(left.key, typed, keep)) return true;
    if (!here) {
      const bare = typed.trim();
      if (lastSent.current.words === sent.text) lastSent.current = { words: bare, typed: bare }; // the card's Send again sends these
      dropAside(left.key, { text: bare, key: generateIdempotencyKey(), held: true });
    }
    return false;
  }, [dropAside, setAside, backToBox]);

  // ROMAN-CHAT-CLEAR-M: on opening, a send that had no answer when the room closed (Back, a restart, a closed app). The
  // chat shows it: its kept copy goes. Not there: its words are back in the empty box under the same key (the effect
  // above brings its quote), or, beside other words, on Roman's card.
  const onOpened = useRef<(kept: ChatDraft) => void>(() => undefined);
  onOpened.current = (kept) => {
    const box = kept.failed;
    if (box && isInChat(messages, box, sessionId) && kept.text.trim() === typedWords(box).trim()) {
      setDraft('');
      setReplyTarget((r) => (r?.id === box.quote?.id ? null : r));
    }
    (kept.aside ?? []).filter((f) => f.key !== outKey.current).forEach((f) => {
      if (isInChat(messages, f, sessionId)) {
        dropAside(f.key);
        return;
      }
      if (stored.current?.key === f.key) stored.current = null; // its chat was erased: the words are all there is of it
      bringBack(f.key, f, typedWords(f), true);
    });
  };
  useEffect(() => {
    if (phase !== 'ready' || !sessionId) return undefined;
    let here = true;
    void whenRead().then((kept) => { if (here && kept) onOpened.current(kept); });
    return () => { here = false; };
  }, [phase, sessionId, whenRead]);
  // A send held on the card that the chat shows after all (only its answer was lost) went through: the card goes. Not
  // the card of a message the chat showed before its last try: that try was for Roman's answer.
  useEffect(() => {
    if (phase !== 'ready' || sending) return;
    aside.forEach((f) => { if (f.held && f.key !== stored.current?.key && isInChat(messages, f, sessionId)) dropAside(f.key); });
  }, [phase, sending, messages, aside, dropAside, sessionId]);

  const listRef = useRef<FlatList<RomanMessage>>(null);
  // Last assistant message id we announced to assistive tech, so a re-render
  // does not re-announce the same reply (U4).
  const lastAnnouncedId = useRef<string | null>(null);
  // Last send-error message we announced, so a re-render does not re-announce
  // the same failure (R3 P1-2).
  const lastAnnouncedError = useRef<string | null>(null);
  // The empty room's scroll: the greeting, and Roman's card under it (ROMAN-RETRY-B-M).
  const emptyScrollRef = useRef<ScrollView>(null);
  // ROMAN-CHAT: how tall that scroll is now. The greeting stood in a view of its own, which a keyboard made shorter than
  // the greeting: it hung out, Roman's portrait over the chips. While one types it makes itself small enough to stand whole.
  const [room, setRoom] = useState<number>();

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch((err) => {
        // Default to motion-on when the probe fails; the auto-scroll is purely
        // a comfort animation so a failed query never blocks reaching the
        // newest turn. Log the failed platform probe so it stays observable
        // (Bradley #36 — no silently swallowed catch).
        logger.warn('RomanChatScreen.reduceMotionQuery', err);
      });
    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        if (mounted) setReduceMotion(enabled);
      },
    );
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  const scrollToLatest = useCallback(() => {
    // Guard: scrollToEnd is a no-op (and warns) on an empty list.
    if (messages.length === 0) return;
    listRef.current?.scrollToEnd({ animated: !reduceMotion });
  }, [messages.length, reduceMotion]);

  // Scroll to the newest turn whenever the thread grows (send + receive), and
  // when the keyboard opens, so the latest message is never stranded (U3). Android shortens the list after that event:
  // while the keyboard is up the list follows its latest message as it shortens, until the reader scrolls.
  const followLatest = useRef(false);
  // ROMAN-LOGS-M: a new box that logs a meal opens at its top, and the chat stands still while a finger works in a box.
  const place = useLogBoxPlace({ list: listRef, last: messages[messages.length - 1], toEnd: scrollToLatest, isStill: reduceMotion });
  useEffect(() => {
    place.onNew();
  }, [messages.length, sending, scrollToLatest]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => { if (place.isInBox()) return; followLatest.current = true; scrollToLatest(); });
    const hide = Keyboard.addListener('keyboardDidHide', () => { followLatest.current = false; });
    return () => { show.remove(); hide.remove(); };
  }, [scrollToLatest]);

  // Announce a freshly arrived Roman reply for screen-reader users, deduped by
  // message id so the same reply is announced at most once (U4).
  // ROMAN-NOTICE-M: when it is a crisis reply and the keyboard is up, the keyboard closes, so that all its buttons are in
  // sight; the words in the box stay. Once, on arrival: the reply is the newest turn, and the one before was the person's
  // own (a later read may give the same reply another id). What an opened chat holds has not just arrived.
  const awaited = useRef(false);
  useEffect(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m.role !== 'assistant') continue;
      if (m.id !== lastAnnouncedId.current) {
        lastAnnouncedId.current = m.id;
        // ROMAN-LOGS-M: so it is for the box that logs a meal: what comes next is a tap in it.
        if ((m.safetyActions || m.logBox) && awaited.current && i === messages.length - 1 && Keyboard.isVisible()) {
          followLatest.current = true; // the list grows as the keyboard goes
          Keyboard.dismiss();
        }
        AccessibilityInfo.announceForAccessibility(
          `${ROMAN_REPLY_ANNOUNCE_PREFIX}${m.logBox ? spokenBox(m.content, m.logBox) : m.content}`,
        );
      }
      break;
    }
    awaited.current = phase === 'ready' && messages[messages.length - 1]?.role === 'user';
  }, [messages, phase]);

  const isEmpty = messages.length === 0;
  // ROMAN-CHAT-CLEAR-M: the kept words of the send that failed. Neither beside the box nor in it (a Roman closed since
  // had sent them after all): nothing is left to say of that send, and Send again must not send what is typed now.
  const ofLast = sendError ? aside.find((f) => f.text === lastSent.current.words) : undefined;
  const gone = !ofLast && lastSent.current.words !== '' && draft.trim() !== lastSent.current.typed;
  const failure = gone ? null : sendError;
  // R2b: a consent / egress refusal gets its own notice with a working action
  // (Allow AI help, or Contact support with the reference), never the
  // generic send-failed row.
  const refusal = failure?.kind === 'aiRefused' ? (failure.refusal ?? null) : null;
  // COACH-AI-CONSENT: coach_consent_required is CAC-5 in this notice; the room and draft stay (onRefusalRetry).
  const refusalAudience = surface === 'coach' ? 'coach' : 'client';
  // Daily AI cap: the pop-up carries the copy, so no inline error row. The
  // draft (or the stored turn) stays; the composer is never blocked, so a
  // crisis message, which the server never caps, still goes through.
  const dailyCap = failure?.kind === 'dailyCap' ? (failure.dailyCap ?? null) : null;
  // ROMAN-CHAT-CLEAR-M: the words Send again sends when the box does not hold them: those of the send that just failed or
  // had no answer, else the last ones that did not go through.
  const waits = failure
    ? ofLast
    : sending
      ? undefined
      : askAgainHint
        ? aside.find((f) => f.key === stored.current?.key)
        : aside.filter((f) => f.held).pop();
  // The card also stands for words an earlier send left beside the box, once no newer line is there.
  const sendErrorCopy =
    failure == null
      ? (waits?.held ? ROMAN_HELD_NOT_SENT_KEPT : null)
      : dailyCap
      ? null
      : refusal
        ? (() => {
            const c = aiRefusalCopy(refusal, refusalAudience, 'roman');
            return `${c.title}. ${c.body}`;
          })()
        : failure.kind === 'poolEmpty'
          ? romanPoolEmpty(refusalAudience)
          : failure.kind === 'rateLimited'
            ? romanRateLimited(failure.retryAfterSeconds)
            : failure.turnStored
              ? (failure.replyPending ? ROMAN_HELD_NOT_READY : ROMAN_HELD_NO_ANSWER)
              : waits?.held ? ROMAN_HELD_NOT_SENT_KEPT : ROMAN_HELD_NOT_SENT;

  // Announce a send failure (and its remedy) to assistive tech the moment it
  // appears. The optimistic user turn was rolled back in useRomanChat, so the
  // visible thread silently loses the message — the inline error row also
  // carries accessibilityLiveRegion="assertive", and this explicit announce is
  // the belt-and-braces guarantee on platforms that under-announce live
  // regions. Deduped by copy so a re-render does not repeat it (R3 P1-2).
  useEffect(() => {
    if (sendErrorCopy == null) {
      lastAnnouncedError.current = null;
      return;
    }
    if (sendErrorCopy !== lastAnnouncedError.current) {
      lastAnnouncedError.current = sendErrorCopy;
      AccessibilityInfo.announceForAccessibility(sendErrorCopy);
    }
  }, [sendErrorCopy]);

  /** Sends the box's words, a chip's prompt, or (`how` a kept send) exactly the words Roman's card keeps. */
  const sendText = useCallback(
    async (text: string, how: 'typed' | 'chip' | FailedSend) => {
      // One request at a time: a second tap before the button rests sends nothing and moves nothing.
      if (outKey.current || text.trim() === '') return;
      setAskAgainHint(false);
      const again = typeof how === 'object' ? how : undefined;
      // A typed reply carries its quote; a chip never does (chips hide while replying).
      const quoted = how === 'typed' ? replyTarget : null;
      // SEND-ONCE-PHONE (b#1228): the draft's send-once key; Send again with the same words after a failure that
      // keeps it (lib/sendOnce.ts) replays it, so the server answers from what the first send stored.
      // LO-963R1 N7: the key belongs to the exact words sent, quote included (m#953, lib/sendOnce.ts).
      const words = (again ? again.text : quoted ? withRomanQuote(quoted.content, text) : text).trim();
      const held = keyFor(words);
      const key = held ?? generateIdempotencyKey();
      // QUOTE-KEY-REOPEN-M: the quote as it went in these words travels with their key.
      const excerpt = quoted && sessionId && words !== text.trim() ? splitRomanQuote(words)?.quote : undefined;
      const quote = again ? again.quote : quoted && sessionId && excerpt ? { id: quoted.id, excerpt, session: sessionId } : undefined;
      // The server has this message already, and this try is for its answer. (`spent`: it is a new message.)
      const has = stored.current?.key === key && !stored.current.spent ? stored.current : null;
      // Its place in the chat is the one of its first try, while the chat shows that; a new message has a place of its own.
      const before = stored.current?.key === key && !has ? undefined : [again, keptSend(), ...aside].find((f) => f?.text === words);
      const place = behindPlace(messages, before, sessionId) ? before?.place : sessionId ? placeInChat(messages, words, sessionId) : undefined;
      const asked: FailedSend = { text: words, key, ...(quote ? { quote } : {}), ...(place ? { place } : {}) };
      // The chat shows a stored message without an answer: going on with other words lets its kept copy go.
      if (stored.current && stored.current.key !== key) dropAside(stored.current.key);
      stored.current = null;
      lastSent.current = { words, typed: text.trim() };
      outKey.current = key;
      // ROMAN-CHAT-CLEAR-M: the words, their key and quote move beside the box in the write that empties it, before the
      // request (LS-953R2 B1): a Back, a reopen or a restart before this send ends finds them. Only its end takes them.
      setAside(asked, how === 'typed' ? text : undefined);
      if (quoted) {
        stripNow.current = null;
        setReplyTarget((r) => (r?.id === quoted.id ? null : r));
      }
      const signedIn = chatSignIn();
      let kept = false;
      const outcome = await send(words, { key, keep: () => { kept = true; } });
      outKey.current = null;
      if (chatSignIn() !== signedIn) return; // a sign-out wiped them: nothing of it is kept again
      // A Roman opened during the wait has the words back in its box (above): there they stay, with their key as it is now.
      const inBox = keptSend()?.key === key;
      if (outcome === 'sent') {
        dropAside(key);
        if (inBox) {
          setDraft((d) => (d.trim() === text.trim() ? '' : d));
          dropFailed(words);
          setReplyTarget((r) => (r && r.id === quote?.id ? null : r));
        }
        return;
      }
      // The key stays while Send again may replay it; one the server will not take again is replaced.
      const keep = outcome === 'noop' ? held !== undefined : kept;
      if (inBox) {
        if (!keep) dropFailed(words);
        return;
      }
      const next: FailedSend = keep ? asked : { ...asked, key: generateIdempotencyKey() };
      if (outcome === 'stored-no-reply') {
        // The message stands in the chat and the box stays as it is.
        if (!roomOpen.current) {
          if (!keep) dropAside(key);
          return;
        }
        if (!dropAside(key, next)) setAside(next);
        stored.current = { key: next.key, spent: !keep };
        return;
      }
      if (outcome === 'noop' && how === 'chip') {
        if (!keep) dropAside(key);
        return;
      }
      // It did not go through (or nothing was sent): the words are back, with the strip of the reply they answered.
      if (has && chatNow.current === chat) stored.current = { key: next.key, spent: !keep }; // the chat still shows it
      const strip = quoted ?? (quote ? quotedReply(quote) : null);
      if (bringBack(key, next, text, keep) && strip && chatNow.current === chat) setReplyTarget(strip);
    },
    [
      send, replyTarget, sessionId, chat, messages, aside, setDraft, keyFor, keptSend, setAside, dropAside, bringBack,
      dropFailed, setReplyTarget,
    ],
  );

  const onSend = useCallback(async () => {
    await sendText(draft, 'typed');
  }, [draft, sendText]);

  const onPickChip = useCallback((prompt: string) => { void sendText(prompt, 'chip'); }, [sendText]);

  const onChangeDraft = useCallback(
    (text: string) => {
      setDraft(text);
      // A stale send-error must not linger while the user edits the draft (U2); a card that keeps other words stays.
      if (sendError != null && !ofLast) clearSendError();
    },
    [sendError, ofLast, setDraft, clearSendError],
  );

  // Send again (U2): the words Roman's card keeps, else the draft.
  const onRetrySend = useCallback(() => {
    if (!waits) {
      void onSend();
      return;
    }
    const typed = typedWords(waits);
    const spent = waits.key === stored.current?.key && stored.current.spent;
    void sendText(typed, spent ? { text: typed, key: waits.key } : waits);
  }, [waits, sendText, onSend]);

  // After a grant (or the coach's Try again) for a refusal that came in the
  // stream, the server already stored the message: never append it again on
  // its own. Re-read state is already shown; tell the person how to ask again
  // (Sol B-326-3): the words are in the box again for that, or the card has
  // Send again beside other words. A refusal before the turn was stored
  // re-sends as before.
  const onRefusalRetry = useCallback(() => {
    if (sendError?.turnStored) {
      clearSendError();
      setAskAgainHint(true);
      if (waits && !replyTarget && backToBox(waits.key, typedWords(waits), true) && waits.quote) {
        setReplyTarget(quotedReply(waits.quote));
      }
      return;
    }
    onRetrySend();
  }, [sendError, waits, replyTarget, clearSendError, backToBox, setReplyTarget, onRetrySend]);

  // ROMAN-HOLD-M: hold one of Roman's replies for the people's chat menu. Client room only:
  // the coach's own Roman room is unchanged (a coach-visible change is the owner's call).
  const canHold = surface === 'client';
  const onHold = useCallback((m: RomanMessage) => {
    if (m.role === 'assistant') setActionTarget(m);
  }, []);

  const onReply = useCallback(() => {
    if (actionTarget) {
      dropKeptQuote(actionTarget.id);
      setReplyTarget(actionTarget);
    }
    setActionTarget(null);
  }, [actionTarget, dropKeptQuote]);

  const onCopy = useCallback(async () => {
    const held = actionTarget;
    setActionTarget(null);
    if (!held) return;
    try {
      await Clipboard.setStringAsync(held.content);
    } catch (err) {
      logger.warn('RomanChatScreen.copy', err);
    }
  }, [actionTarget]);

  const onOpenReport = useCallback(() => {
    if (actionTarget) setReportTarget(actionTarget);
    setActionTarget(null);
  }, [actionTarget]);

  // A failure throws to the sheet, which keeps the pick and says so; sending
  // again is safe: the server keeps one report per person and reply.
  const onSubmitReport = useCallback(
    async (payload: { reason: ReportReason; details?: string }) => {
      if (!reportTarget) return;
      await reportMessage(reportTarget.id, payload);
      // LS-950R2 C3: a late answer leaves a newer chat (or sign-in) alone: no sheet closed, no alert.
      if (chatNow.current !== chat) return;
      setReportTarget(null);
      Alert.alert('Reported', 'Your report has been submitted.');
    },
    [reportTarget, chat],
  );

  // B30: the reply that arrives after a send fades in like reading.
  const freshId = useRomanReveal(messages, sending);
  // ROMAN-LOGS-M: "See it in Food" opens Food on the day of the box, read anew.
  const onSeeFood = useCallback((day: string) => {
    if (user?.id) void useClientStore.getState().loadDayData(user.id, day);
    const tabs = navigation?.getParent?.() ?? navigation;
    if (tabs) openFood(tabs as unknown as Parameters<typeof openFood>[0]);
  }, [navigation, user?.id]);
  // Back in the chat, a food of a box may have been changed or taken out on Food: the boxes are read again.
  const hasBox = messages.some((m) => !!m.logBox);
  useEffect(() => (hasBox ? navigation?.addListener?.('focus', () => { void readBoxes(); }) : undefined), [hasBox, navigation, readBoxes]);
  const { onTouched, onPlaced, onSheet } = place;
  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<RomanMessage>) => (
      <RomanMessageBubble
        message={item}
        reveal={item.id === freshId}
        reduceMotion={reduceMotion}
        onLongPress={canHold && item.role === 'assistant' ? onHold : undefined}
        box={item.logBox ? (
          <RomanLogBox box={item.logBox} userId={user?.id} readBoxes={readBoxes} onSeeFood={onSeeFood} onTouched={onTouched}
            onPlaced={(e) => onPlaced(item.id, e.nativeEvent.layout.height)} onSheet={onSheet} onHold={canHold ? () => onHold(item) : undefined} />
        ) : undefined}
        testID={`roman-message-${item.id}`}
      />
    ),
    [freshId, reduceMotion, onHold, canHold, user?.id, readBoxes, onSeeFood, onTouched, onPlaced, onSheet],
  );

  // ROMAN-RETRY-B-M (#203-E41, "Roman's place, held"): the line that sat in a row under the list is Roman's card at
  // the end of the conversation (the list's footer, or under the greeting on an empty thread), so it scrolls with the
  // turns. Today's triggers bring it into view: the send's end (sending -> false, above) and the list's content size.
  const held =
    sendErrorCopy != null && !refusal && !(askAgainHint && failure == null) ? (
      <RomanHeldCard
        testID="roman-send-error"
        accessibilityRole="alert"
        accessibilityLiveRegion="assertive"
        line={sendErrorCopy}
        pending={sendErrorCopy === ROMAN_HELD_NOT_READY}
        onSendAgain={waits?.held || (failure?.kind !== 'rateLimited' && failure?.kind !== 'poolEmpty') ? onRetrySend : undefined}
        sending={sending}
      />
    ) : askAgainHint && failure == null ? (
      <RomanHeldCard
        testID="roman-ask-again"
        accessibilityLiveRegion="polite"
        line={ROMAN_AI_ON_ASK_AGAIN}
        onSendAgain={waits ? onRetrySend : undefined}
      />
    ) : null;
  // CREDITBUILD: the approved buy links under the coach's used-up line (flag off), unchanged, now under the card.
  const buyLinks =
    featureFlags.coachAiCredits && surface === 'coach' && failure?.kind === 'poolEmpty' ? (
      <CreditPoolEmptyLinks inset={spacing.xl + 28 + spacing.sm} />
    ) : null;

  const header = <RomanRoomHead onBack={navigation ? () => navigation.goBack() : undefined} />;

  if (phase === 'requiresCoach' || sendError?.kind === 'requiresCoach') {
    return <RomanCoachLock />;
  }

  if (phase === 'loading') {
    return (
      <Screen edges={['top']} scroll={false} header={header} contentStyle={styles.body} testID="roman-chat-screen">
        <RomanLoadingSkeleton />
      </Screen>
    );
  }

  if (phase === 'unavailable' || phase === 'offline' || phase === 'error') {
    return (
      <Screen edges={['top']} scroll={false} header={header} contentStyle={styles.body} testID="roman-chat-screen">
        <RomanState
          kind={phase}
          onRetry={phase === 'unavailable' ? undefined : reload}
          testID="roman-chat-state"
        />
      </Screen>
    );
  }

  const composer = (
    <RomanComposer
      value={draft}
      onChangeText={onChangeDraft}
      onSend={onSend}
      sending={sending}
      accessory={
        replyTarget ? (
          <ReplyComposer
            target={{ id: replyTarget.id, body: romanQuoteExcerpt(replyTarget.content), authorLabel: 'Roman' }}
            onCancel={() => {
              dropKeptQuote();
              setReplyTarget(null);
            }}
          />
        ) : surface === 'client' && !sending && !messages.some((m) => m.role === 'user') ? (
          <RomanQuickStarts onPick={onPickChip} />
        ) : null
      }
      // Two lines while the card shows (ROMAN-RETRY-B-M), whole again once other words are typed under it.
      maxLines={held && !(waits && draft !== '') ? 2 : undefined}
      testID="roman-composer"
    />
  );

  return (
    <Screen
      edges={['top']}
      scroll={false}
      header={header}
      footer={composer}
      contentStyle={styles.body}
      testID="roman-chat-screen"
    >
      <View style={styles.flex}>
        {isEmpty ? (
          // ROMAN-RETRY-B-M: the first send never stored, so the card sits under the greeting; at iPhone 320 with 130%
          // text the greeting alone fills the room, so they scroll, and the card's arrival brings it into view.
          <ScrollView
            ref={emptyScrollRef}
            style={styles.flex}
            alwaysBounceVertical={false}
            // The keyboard is up when the first message did not go through: the first tap on Send again is a tap on it.
            keyboardShouldPersistTaps="handled"
            onLayout={(e) => setRoom(e.nativeEvent.layout.height)}
            onContentSizeChange={() => { if (held) emptyScrollRef.current?.scrollToEnd({ animated: !reduceMotion }); }}
            testID="roman-empty-scroll"
          >
            <RomanGreeting
              surface={surface}
              isFirstOpen={isFirstOpen}
              firstName={user?.firstName}
              room={held ? undefined : room}
              testID="roman-empty-greeting"
            />
            {surface === 'client' && !held ? <RomanPrivacyLine /> : null}
            {held}
            {buyLinks}
          </ScrollView>
        ) : (
          <FlatList
            ref={listRef}
            style={styles.flex}
            contentContainerStyle={styles.listContent}
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={renderItem}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onEndReachedThreshold={0.4}
            onEndReached={nextCursor != null ? loadOlder : undefined}
            onContentSizeChange={place.onContentSizeChange}
            onLayout={(e) => place.onLayout(e, followLatest.current)}
            onScroll={place.onScroll}
            onScrollToIndexFailed={place.onNoPlace}
            scrollEventThrottle={32}
            onScrollBeginDrag={() => { followLatest.current = false; place.onDrag(); }}
            // Expose the thread as a list so assistive tech communicates the
            // navigational structure; each row carries role="listitem" in
            // RomanMessageBubble (R3 P1-3). The ARIA `role` prop is used (not
            // accessibilityRole) because RN's AccessibilityRole union omits
            // "listitem" while the `role` union types both list + listitem.
            role="list"
            ListFooterComponent={
              <>
                {held}
                {buyLinks}
                {loadingOlder ? (
                  <View
                    style={styles.olderNote}
                    testID="roman-loading-older"
                    accessibilityRole="progressbar"
                    accessibilityLabel={ROMAN_LOADING_OLDER}
                    accessibilityLiveRegion="polite"
                    accessibilityState={{ busy: true }}
                  >
                    <RomanAvatar crop="neutral" size={24} />
                    <Text style={[styles.olderNoteText, { color: sc.textMuted }]} accessibilityRole="text">
                      {ROMAN_LOADING_OLDER}
                    </Text>
                  </View>
                ) : null}
              </>
            }
            testID="roman-message-list"
          />
        )}
        {place.isMoreBelow ? <MoreBelow onPress={place.goToEnd} /> : null}

        {sending ? <RomanTypingIndicator testID="roman-typing" /> : null}

        {refusal ? (
          <AiRefusalNotice
            refusal={refusal}
            audience={refusalAudience}
            surface="roman"
            onRetry={onRefusalRetry}
            testID="roman-ai-refusal"
          />
        ) : null}

        <AiDailyCapModal
          cap={dailyCap}
          audience={refusalAudience}
          onClose={clearSendError}
          testID="roman-daily-cap"
        />

        {/* B32 (prototype 68): consent before Roman's first answer. */}
        {surface === 'client' ? <RomanConsentGate surface="client" /> : null}

        {/* ROMAN-RETRY-B-M: the send-error row and the buy links under it are Roman's card in the conversation (held). */}

        {/* ROMAN-HOLD-M: the people's chat hold menu and report sheet; REFINE-950: drawn as their GOAL frames draw them
            (dm-menu P3 b05, mobile-879-05) through look="roman", which only this room passes. */}
        <MessageActionSheet
          look="roman"
          visible={actionTarget != null}
          messagePreview={actionTarget ? romanQuoteExcerpt(actionTarget.content) : undefined}
          onReply={onReply}
          onCopy={() => void onCopy()}
          onReport={onOpenReport}
          onClose={() => setActionTarget(null)}
          canReport={actionTarget != null && !isLocalRomanId(actionTarget.id)}
          canReply={actionTarget?.safetyActions == null}
        />
        {/* LO-950R2 N3: keyed by chat, so a chat change also drops the sheet's pick, words and error. */}
        <ReportMessageSheet
          key={chat}
          look="roman"
          visible={reportTarget != null}
          messagePreview={reportTarget ? romanQuoteExcerpt(reportTarget.content, 400) : ''}
          onSubmit={onSubmitReport}
          onClose={() => setReportTarget(null)}
          revealError
        />

      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  // The list and the states run edge to edge; rows carry their own gutter.
  body: {
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  listContent: {
    paddingBottom: spacing.lg,
  },
  olderNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  olderNoteText: {
    ...typography.bodySmall,
  },
});
