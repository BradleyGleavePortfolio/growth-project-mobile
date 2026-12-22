/**
 * BLOCK-SPACE-M (owner decision ALM-D106 op 1, #ALM-E132; App Review 1.2): may this viewer block the person who wrote
 * this message in a space? One rule for the space chat's two doors, the row's three-dots menu and the hold sheet, as the
 * server has it (POST /community/blocks, community.block.workspace_coach):
 *   - another member: yes, as before;
 *   - the viewer's own coach: never, whatever the space;
 *   - the space's coach (sender.is_coach) when they are not the viewer's own (a former coach, or the coach of a public
 *     space): a client may. A coach, a sub-coach or the platform owner may not (the server refuses it).
 * While the phone does not know who the viewer's own coach is (the account not read yet, or kept without that field) no
 * coach is offered: null is the server's answer for "no coach"; a missing or empty one is not an answer.
 */
import type { SpaceMessage } from './spaceChatApi';

export interface SpaceBlockViewer { id?: string; role?: string; coach_id?: string | null }

export function canBlockInSpace(viewer: SpaceBlockViewer | null | undefined, m: Pick<SpaceMessage, 'sender_user_id' | 'sender'>): boolean {
  const author = m.sender_user_id;
  if (!author || author === viewer?.id || author === viewer?.coach_id) return false;
  if (!m.sender?.is_coach) return true;
  return viewer?.role === 'student' && (viewer.coach_id === null || !!viewer.coach_id);
}
