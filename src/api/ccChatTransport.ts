/**
 * DM-PARITY-CC-COACH-M (owner 203-D67, #ALM-E56): the coaching chat's routes for the shared 1:1 body
 * (components/community/space-chat/one-to-one). The coach's chat with one client is the chat key `cc:coach:<clientId>`
 * (the client's side comes with DM-PARITY-CC-CLIENT-M).
 *   - Send (the space outbox's `cc:` transport): POST /coach/clients/:id/messages { body, client_message_id,
 *     reply_to_id? } with the same key as its Idempotency-Key, as the publisher the text was queued under (its sign-in's
 *     binding and session, as spaceChatApi.send). Backend main 540779ef: `client_message_id` is a UUID
 *     (messaging.dto.ts:78-85), the header an alias that must match it (coach-messaging.controller.ts:81-83,
 *     messaging-idempotency.ts:12-26), and the same key again returns the first message (messaging.service.ts:586-618),
 *     so Try again never posts twice. Only the id is read back: a 2xx is a message the server took.
 *   - Report (SafetyMenu's transport): POST /messages/report takes five reasons (messagesApi.ts:50); the menu offers
 *     the community's eight (communitySafetyApi.ts:38-47). COMMUNITY_WIRE_REASON maps them with REPORT_WIRE_REASON's
 *     pairs, and a wider reason keeps the label that was picked first in `details` (as reportWireBody does).
 *   - Block: the one block list (POST /users/:id/block through messagesModerationApi.block, which updates the block
 *     store at once). A coach may block their own client, as ContactView already lets them (owner item 8).
 */
import { z } from 'zod';
import api, { type BoundRequestConfig } from '../services/api';
import { boundRequestSignal } from '../services/accountBinding';
import { MESSAGING_V2_TIMEOUT_MS, threadBase, toMessagingError } from './messagingV2Api';
import { DETAILS_MAX, messagesModerationApi, type ReportWireReason } from './messagesApi';
import { COMMUNITY_REPORT_REASONS } from './communitySafetyApi';
import { chatKey, registerChatTransport, type ChatTransport } from '../components/community/space-chat/one-to-one/chatTransports';
import type { SpacePublisher } from '../components/community/space-chat/spaceChatApi';
import type { SafetyMenuTransport } from '../components/community/SafetyMenu';

/** The coach's chat with one client. */
export const ccCoachChatKey = (clientId: string): string => chatKey('cc', `coach:${clientId}`);
const COACH_CHAT = /^coach:(.+)$/;

/** The community report codes onto the five reasons POST /messages/report takes (REPORT_WIRE_REASON's pairs). */
export const COMMUNITY_WIRE_REASON: Readonly<Record<string, ReportWireReason>> = {
  harassment: 'harassment',
  hate: 'harassment',
  sexual: 'sexual',
  violence: 'harassment',
  self_harm: 'self_harm',
  spam: 'spam',
  misinformation: 'other',
  other: 'other',
};

/** The wire reason for a community code, with the picked label first in details when the wire reason is wider. */
export function communityReportWire(code: string): { reason: ReportWireReason; details?: string } {
  const reason = COMMUNITY_WIRE_REASON[code] ?? 'other';
  if (reason === code) return { reason };
  const label = COMMUNITY_REPORT_REASONS.find((r) => r.code === code)?.label ?? code;
  return { reason, details: `${label}.`.slice(0, DETAILS_MAX) };
}

const SentIdSchema = z.object({ id: z.string() }).passthrough();

/** The `cc:` transport: the chat id is `coach:<clientId>`. */
export const ccChatTransport: ChatTransport = {
  async send(chatId: string, body: string, rowKey: string, parentMessageId: string | undefined, by: SpacePublisher) {
    const idempotencyKey = `${rowKey.slice(0, 8)}-0000-4000-8000-${String(Date.now() % 1e12).padStart(12, "0")}`.replace(/^[^-]+/, () => Math.random().toString(16).slice(2, 10).padEnd(8, "0"));
    const clientId = COACH_CHAT.exec(chatId)?.[1];
    if (!clientId) throw new Error('unknown coaching chat');
    const bound = boundRequestSignal(by.binding);
    try {
      const res = await api.post<unknown>(
        threadBase({ role: 'coach', clientId }),
        { body, client_message_id: idempotencyKey, ...(parentMessageId ? { reply_to_id: parentMessageId } : {}) },
        {
          timeout: MESSAGING_V2_TIMEOUT_MS,
          headers: { 'Idempotency-Key': idempotencyKey },
          accountBinding: by.binding,
          _sessionGeneration: by.session,
          signal: bound.signal,
        } as BoundRequestConfig,
      );
      // A 2xx is a message the server took; an answer this build cannot read settles by its key (the list carries it).
      const read = SentIdSchema.safeParse(res.data);
      return { id: read.success ? read.data.id : idempotencyKey };
    } catch (err) {
      // The outbox reads the status (403 / 404 closed), the network kind, and the cause (the account check).
      throw Object.assign(toMessagingError(err), { cause: err });
    } finally {
      bound.done();
    }
  },
};

let registered = false;
/** The coaching chat's sends go out from the first coaching chat of the session on (rows written offline included). */
export function registerCcChatTransport(): void {
  if (registered) return;
  registered = true;
  registerChatTransport('cc', ccChatTransport);
}

/** SafetyMenu's report and block in the coaching chat. */
export const ccSafetyTransport: SafetyMenuTransport = {
  report: ({ target_id, reason }) => api.post('/messages/report', { messageId: target_id, ...communityReportWire(reason) }),
  block: (userId) => messagesModerationApi.block(userId),
};
