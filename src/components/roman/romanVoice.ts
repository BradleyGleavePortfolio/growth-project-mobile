/**
 * romanVoice — the ONLY client-side Roman-voiced strings the chat surface
 * renders. Strings follow the identity spec
 * (BradleyGleavePortfolio/tgp-agent-context strategy/AI_BUTLER_ROMAN_IDENTITY_SPEC.md) and the owner-approved truthful-copy greeting revision,
 * cited per string with its §section. The Phase 1 backend serves NO greeting /
 * empty / error PROSE for the chat surface — the controller returns only
 * session/message views and SSE chunks (roman.controller.ts), and there are no
 * participant-facing Roman surface keys. So these surfaces consume the spec's
 * sample-copy patterns directly, per the operator FACE+VOICE rule (avatar
 * renders beside each of these strings via RomanGreeting / the screen header).
 *
 * Voice-contract compliance (spec §1.1-§1.6), verified against §1.4 forbidden
 * moves: no emoji, no exclamation points (the one rationed exclamation is a
 * milestone instrument not used on a chat empty/error state), no contractions
 * in the default tone, no hype words, no slang. Assistant REPLY prose is NOT
 * here — it comes from the backend SSE `done` chunk verbatim (romanApi).
 */

/**
 * The host surface a greeting is rendered on — mirrors ROMAN_SURFACES
 * (roman.dto.ts L18) so the empty-state copy can speak the right register.
 */
export type RomanGreetingSurface = 'client' | 'coach';

export interface RomanGreetingInput {
  /** Which surface is rendering — selects the client vs coach register. */
  surface: RomanGreetingSurface;
  /** True the very first time Roman is opened (no prior session history). */
  isFirstOpen: boolean;
  /** Authenticated user's first name, when known. */
  firstName?: string | null;
}

/**
 * Empty-chat greeting, aware of BOTH the surface and whether this is the first
 * time Roman has been opened (R1 UX finding U1). The four registers are taken
 * adapted from the identity spec:
 *
 *   - First open (client OR coach): the §2.1 first-launch self-introduction —
 *     `"Good day. My name is Roman. Ask about training, food or recovery at any time."` This is Roman's defining first
 *     impression and must NOT be replaced by returning-user copy.
 *   - Returning client (named): §2.2 "App boot / returning user" Default —
 *     `"Welcome back, {firstName}. Where shall we
 *     begin?"`
 *   - Returning client (nameless): the §2.1 nameless ambient register, trimmed
 *     to the greeting clause, to avoid an empty "Welcome back, ." render.
 *   - Returning coach: the §2.3 coach operational register —
 *     `"Good {device time of day}, {coachName}. Ask me about programming, food or running your
 *     practice."` (ROMAN-REFUSED-M: the chat reads no client list, so it never asks what needs
 *     attention.) Without the coach's name the second sentence stands alone, never "Good morning, .".
 */
export function romanGreeting(input: RomanGreetingInput): string {
  const name = (input.firstName ?? '').trim();

  if (input.isFirstOpen) {
    // identity spec §2.1 first-launch self-introduction (both surfaces).
    return 'Good day. My name is Roman. Ask about training, food or recovery at any time.';
  }

  if (input.surface === 'coach') {
    // identity spec §2.3 coach operational register.
    const offer = 'Ask me about programming, food or running your practice.';
    if (name === '') return offer;
    const hour = new Date().getHours();
    const period = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
    return `Good ${period}, ${name}. ${offer}`;
  }

  // Returning client — identity spec §2.2 Default.
  if (name === '') {
    // Nameless ambient register — identity spec §2.1 greeting clause.
    return 'Good day. Where shall we begin?';
  }
  return `Welcome back, ${name}. Where shall we begin?`;
}

/**
 * One-line sub-copy under the greeting, inviting the first message. Derived
 * from the identity spec §2.1 Default presence line ("Whenever you need me, I
 * am present.") — restated as the empty-composer prompt with no new claim.
 */
export const ROMAN_GREETING_SUBTITLE =
  'Whenever you need me, I am present. Send a message to begin.';

/** Morning before noon, afternoon before 17:00, evening after (local time). */
export function romanDayPeriod(hour: number): 'morning' | 'afternoon' | 'evening' {
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
}

/** The first words of the launch line, all that stays of it where the keyboard leaves no more room. */
export function romanHello({ firstName, hour }: { firstName?: string | null; hour: number }): string {
  const name = (firstName ?? '').trim();
  return `Good ${romanDayPeriod(hour)}${name === '' ? '' : `, ${name}`}.`;
}

/**
 * B30 / prototype 69: the client launch line beside Roman's portrait. One
 * line: the greeting, then what Roman can do with the client's own numbers.
 * The first open adds his name once (identity spec 2.1 self-introduction).
 */
export function romanLaunchLine(input: RomanGreetingInput & { hour: number }): string {
  const intro = input.isFirstOpen ? ' My name is Roman.' : '';
  return `${romanHello(input)}${intro} I can explain your targets, your plan and today's food, using your own numbers.`;
}

/**
 * Prototype 69-73: the four quick-start chips above the composer. Each sends
 * its label as a fixed prompt through the normal send path (no new API).
 */
export const ROMAN_QUICK_STARTS = [
  'Explain my targets',
  "Today's workout",
  'Hit my protein',
  'How was my week',
] as const;

/** ROMAN-NOTICE-M (the owner's words, 12-30): what Roman is. The one text at every door to Roman. */
export const ROMAN_DISCLOSURE = 'Roman is an AI, not a human. Replies are artificially generated.';
/** As it is drawn: each sentence on a line of its own. */
export const ROMAN_DISCLOSURE_LINES = ROMAN_DISCLOSURE.replace('. ', '.\n');

/** Prototype 69: the composer placeholder. */
export const ROMAN_COMPOSER_PLACEHOLDER = 'Ask Roman anything.';

/** ROMAN-CHAT (the owner's pick, 01-01): the one notice in the chat, beside Roman's name in its head (RomanRoomHead). */
export const ROMAN_NAME_NOTE = 'AI, not a human';

/** The first sentence alone, where Roman's name has no head of its own: Your path and the locked page. */
export const ROMAN_IS_AI = ROMAN_DISCLOSURE.slice(0, ROMAN_DISCLOSURE.indexOf('.') + 1);

/**
 * Transient send/system failure (retry available). Source: identity spec §2.10
 * "Generic error / system failure", Default variant — `"That request did not
 * complete. I will try again."`
 */
export const ROMAN_ERROR_TRANSIENT = 'That request did not complete. I will try again.';

/**
 * Hard failure after retries are exhausted. Source: identity spec §2.10 Error
 * variant — `"That request did not complete, and my attempts to retry have not
 * succeeded either. I have logged the matter. Please try again in a few
 * minutes."`
 */
export const ROMAN_ERROR_EXHAUSTED =
  'That request did not complete, and my attempts to retry have not succeeded either. I have logged the matter. Please try again in a few minutes.';

/**
 * "Roman unavailable" state — backend feature gate is off (404 on every
 * /roman route, roman-feature.guard.ts). This is not a crash and not a hard
 * data-loss failure, so per §1.6 Roman states the fact plainly without
 * apology. Phrased from the §1.6 failure-tone pattern ("state the fact, state
 * the remedy, and stop") and the backend's own ROMAN_UNAVAILABLE copy ("Roman
 * is not available right now.", roman.service.ts L353/L359).
 */
export const ROMAN_UNAVAILABLE_TITLE = 'Roman is not available right now.';
export const ROMAN_UNAVAILABLE_BODY =
  'I am not able to attend to this just yet. I will be here when the service is ready.';

/**
 * Offline state. §1.6 failure tone — fact then remedy, no panic. The dry
 * self-deprecating network quip is a §2.10-permitted option but is held back
 * here so the offline state stays plainly reassuring (one quip per ~8 messages
 * ceiling, §1.5).
 */
export const ROMAN_OFFLINE_TITLE = 'I cannot reach the service.';
export const ROMAN_OFFLINE_BODY =
  'There appears to be no connection at the moment. I will try again once it returns.';

/**
 * Rate-limited (backend @Throttle / per-tier cap → 429). Calm backoff copy in
 * the §1.6 register: states the fact, states the remedy (wait), and stops.
 * `seconds`, when known from the Retry-After header, is folded into the remedy
 * clause; otherwise the generic measured line is used.
 */
export function romanRateLimited(seconds?: number): string {
  if (typeof seconds === 'number' && seconds > 0) {
    const unit = seconds === 1 ? 'second' : 'seconds';
    return `A moment, if you would. Send your next message in about ${seconds} ${unit}.`;
  }
  return 'A moment, if you would. Send your next message again shortly.';
}

/**
 * Accessibility label for the initial-load progressbar (R3 P1-1). The visible
 * skeleton blocks are hidden from assistive tech, so the busy state is exposed
 * here in Roman's readback register (§2.9) rather than as a silent placeholder.
 */
export const ROMAN_LOADING_A11Y_LABEL = 'Roman is getting ready';

/** Accessibility label announced while Roman's reply is being prepared (§2.9 readback register). */
export const ROMAN_TYPING_A11Y_LABEL = 'Roman is typing';
/** Visible "preparing a reply" line — plain, composed (§1.1). */
export const ROMAN_TYPING_LABEL = 'Roman is preparing a reply';

/**
 * Interrupted-reply note (R1 code finding F7 / UX finding P2). The backend
 * persisted a partial turn on client disconnect (toMessageView.interrupted,
 * roman.controller.ts L210). Roman states the fact and the remedy in his own
 * voice (§1.6 failure tone — state the fact, state the remedy, and stop)
 * rather than the prior generic system line. Lives here so all Roman prose is
 * sourced from one cited module, never hardcoded in a component.
 */
export const ROMAN_INTERRUPTED_NOTE =
  'This reply was interrupted. Send it again, and I will continue.';

/**
 * ROMAN-RETRY-B-M (owner #203-E41, 203-D13 op B "Roman's place, held"; words approved by the operator under #203-E15):
 * the lines Roman's held card says in his own voice where his answer would be (RomanHeldCard). Each is also the line
 * spoken once when it appears. Nothing re-sends or re-reads on its own (B-326-3): the remedy is the person's Send again.
 *
 * W8: the server stored the message, then could not answer it (an in-stream failure after the send was accepted).
 */
export const ROMAN_HELD_NO_ANSWER = 'I could not answer this one.';

/**
 * W9: Send again was answered "still being written" (ROMAN_REPLY_PENDING, m#963's `replyPending`). That frame also comes
 * in the crash window (LO-963R1 C1), so it says "not ready yet", never that Roman is working on it.
 */
export const ROMAN_HELD_NOT_READY = 'My answer is not ready yet.';

/** W10: the send did not complete and nothing was stored; the words are back in the composer (brief §3). */
export const ROMAN_HELD_NOT_SENT = 'That did not go through. Your words are still in the box.';

/** ROMAN-CHAT-CLEAR-M: the same while the box holds other words: the card keeps the first ones for its Send again. */
export const ROMAN_HELD_NOT_SENT_KEPT = 'That did not go through. Tap Send again.';

/**
 * W11 and W12: the same on Path Copilot's card, whose screen has no Send again (LO-963R1 C3): the question goes back
 * into the composer, so the line names the box (W8 + W6 and W9 + W7 in ctx#520's words table).
 */
export const ROMAN_HELD_NO_ANSWER_COPILOT = 'I could not answer this one. Send it again from the box to ask once more.';
export const ROMAN_HELD_NOT_READY_COPILOT = 'My answer is not ready yet. Send it again in a moment to see if it is ready.';

/**
 * The coach's monthly AI credit pool is used up (backend 402
 * COACH_AI_BUDGET_EXHAUSTED, B-668-1). Sending again cannot help, so the copy
 * names what still works and offers no retry. A client never sees the
 * coach's credit figures; the coach copy names no purchase step, because
 * most store builds sell no credit packs (a US-link build offers them on the
 * Coach Home meter, not here).
 */
export function romanPoolEmpty(audience: 'client' | 'coach'): string {
  return audience === 'coach'
    ? 'The AI credits on your coaching account are used up for this month, so Roman cannot answer right now. Your clients, messages and the rest of the app work as usual.'
    : "Your coach's AI credits for this month are used up, so Roman cannot answer right now. Your coach is in Messages any time, and your plan and logs work as usual.";
}

/** After AI help is allowed for a message the server already stored (B-326-3). */
export const ROMAN_AI_ON_ASK_AGAIN =
  'AI help is on now. Your message is saved above without an answer. Tap send to ask again.';

/**
 * "Loading earlier messages" footer prose (R1 UX finding P2 — generic copy on
 * a Roman surface). Roman-voiced and rendered beside his face so the line is
 * not disembodied. Derived from the §2.9 readback register ("I am gathering
 * …") with no new claim.
 */
export const ROMAN_LOADING_OLDER = 'I am gathering the earlier messages.';

/** Accessibility prefix used when announcing a freshly arrived Roman reply (§2.9 readback). */
export const ROMAN_REPLY_ANNOUNCE_PREFIX = 'Roman said: ';
