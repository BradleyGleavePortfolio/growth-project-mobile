/**
 * romanReply: press and hold on one of Roman's replies (ROMAN-HOLD-M, owner
 * #197-D3, server half backend #1223).
 *
 * Reply quotes the held reply into the next message to Roman. The Roman send
 * route takes text only (SendMessageDto.content, 8000 characters), so the quote
 * travels as the first line of that text, in the markdown quote form Roman
 * already reads: "> excerpt", a blank line, then what the person wrote. The
 * person's bubble shows that line as a quote strip, not as raw "> " text.
 */
import { ROMAN_MESSAGE_MAX_LENGTH, type RomanMessage } from '../../api/romanApi';
import type { FailedSend, SentQuote } from '../../lib/chatDrafts';
import { splitRomanQuote } from './romanQuoteSplit';

/** The quoted excerpt is at most this many characters (a reminder, not a copy). */
export const ROMAN_QUOTE_MAX = 200;

/** Local stand-ins (useRomanChat) have no server id yet, so they cannot be reported. */
export function isLocalRomanId(id: string): boolean {
  return id.startsWith('optimistic-') || id.startsWith('assistant-');
}

/** One line, at most `max` characters, ending in an ellipsis when cut. */
export function romanQuoteExcerpt(content: string, max: number = ROMAN_QUOTE_MAX): string {
  const line = content.replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim();
  if (line.length <= max) return line;
  return `${line.slice(0, Math.max(0, max - 1)).trimEnd()}\u2026`;
}

/**
 * The text sent to Roman for a reply. The quote shrinks so the whole message
 * stays within the send cap; a draft that leaves no room goes without it.
 */
export function withRomanQuote(quoted: string, text: string): string {
  const body = text.trim();
  if (body === '') return text;
  const room = ROMAN_MESSAGE_MAX_LENGTH - body.length - 4; // "> " + "\n\n"
  const excerpt = romanQuoteExcerpt(quoted, Math.min(ROMAN_QUOTE_MAX, room));
  if (room < 1 || excerpt === '') return body;
  return `> ${excerpt}\n\n${body}`;
}

/** The words of a kept send as they stood in the box: without the quote that went in front of them. */
export function typedWords(sent: FailedSend): string {
  return sent.quote ? splitRomanQuote(sent.text)?.body ?? sent.text : sent.text;
}

/** How often the chat shows these words as a message of the person. */
export function timesInChat(messages: readonly RomanMessage[], words: string): number {
  return messages.filter((m) => m.role === 'user' && m.content.trim() === words).length;
}

/** ROMAN-CHAT-CLEAR-M: the chat shows a kept send (the same words sent earlier are not it): the server has it. */
export function isInChat(messages: readonly RomanMessage[], sent: FailedSend): boolean {
  return sent.seen !== undefined && timesInChat(messages, sent.text) > sent.seen;
}

/** The reply of a kept quote, for the strip over the box. */
export const quotedReply = (q: SentQuote): RomanMessage => ({
  id: q.id, role: 'assistant', content: q.excerpt, interrupted: false, createdAt: '',
});

export { splitRomanQuote };
