/**
 * DM-PARITY-DM-M (owner 203-D67, #ALM-E56: "DM's should be as close to spaces as possible"): the community DM thread's
 * two server calls for the shared 1:1 chat body, on the routes the thread uses today (communityApi.ts listDmMessages and
 * sendDm, backend community-dms.controller.ts), so a DM text goes through the space chat's persisted outbox under the
 * `dm:` transport (space-chat/one-to-one/chatTransports.ts) as a space text does:
 *   GET  community/workspaces/:ws/dms/:recipientId/messages   newest first, one page (the server's 30), as today
 *   POST community/workspaces/:ws/dms/:recipientId/messages { body }
 *        Idempotency-Key: the outbox row's key, the same on every retry and Try again (the server answers a resend with
 *        the first message); sent only as the account that queued it (its sign-in binding and session generation, as
 *        spaceChatApi.send does, FIX-938 B3); the answer's crisis_flag (CRISIS-TEXT-M) is read here and kept nowhere.
 * The answers are the shapes communityApi already reads (CommunityDmMessage), so the thread's cache entry
 * (communityKeys.dmMessages) is the one the DM list, the ping, the push and a block already refresh.
 */
import api, { type BoundRequestConfig } from '../services/api';
import { call } from './apiCall';
import { boundRequestSignal } from '../services/accountBinding';
import { crisisLineOwner, showCrisisLineFor } from '../lib/communityCrisisLine';
import {
  CommunityDmMessageListResponseSchema,
  CommunityDmMessageResponseSchema,
  type CommunityDmMessage,
} from './communityApi';
import type { SpacePublisher } from '../components/community/space-chat/spaceChatApi';

const thread = (workspaceId: string, recipientId: string) => `/community/workspaces/${workspaceId}/dms/${recipientId}/messages`;

export const dmChatApi = {
  /** The thread's newest page, newest first. */
  list(workspaceId: string, recipientId: string): Promise<CommunityDmMessage[]> {
    return call(CommunityDmMessageListResponseSchema, () => api.get<unknown>(thread(workspaceId, recipientId), { params: {} }))
      .then((r) => r.messages);
  },
  /** One queued text, as the publisher it was queued under, with its row's Idempotency-Key. */
  send(workspaceId: string, recipientId: string, body: string, idempotencyKey: string, by: SpacePublisher): Promise<CommunityDmMessage> {
    let owner: string | null = null; // CRISIS-TEXT-M: the answer's line reaches only the account that sent it
    try { owner = crisisLineOwner(); } catch { /* an unreadable user cache: no line, and the send goes as today */ }
    const bound = boundRequestSignal(by.binding);
    return call(
      CommunityDmMessageResponseSchema,
      () => api.post<unknown>(thread(workspaceId, recipientId), { body }, {
        headers: { 'Idempotency-Key': idempotencyKey },
        accountBinding: by.binding,
        _sessionGeneration: by.session,
        signal: bound.signal,
      } as BoundRequestConfig),
    ).then((r) => {
      showCrisisLineFor(r, owner);
      return r.message;
    }).finally(bound.done);
  },
};
