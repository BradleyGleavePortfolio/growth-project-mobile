/**
 * Pending invite-code reader / claimer.
 *
 * Sprint B5 / B6: a signed-in user landing on an invite link (cold-start
 * deep link, deferred install, or in-app foreground event) used to have
 * the code stored in AsyncStorage and then dropped — no surface ever read
 * it back. This module is the single source of truth for:
 *
 *   - reading the pending code (`readPendingInviteCode`)
 *   - clearing it after a successful claim (`clearPendingInviteCode`)
 *   - the claim itself (`claimPendingInviteCode`) — POSTs to
 *     /auth/attach-invite-code via authApi.
 *
 * It deliberately does not auto-claim without user consent: claiming
 * silently re-pairs a client to a different coach, which is destructive.
 * Callers (currently HomeScreen via PendingInviteBanner) show a banner
 * with a real consent flow and then call `claimPendingInviteCode`.
 *
 * Note on deferred-install attribution: native install referrers / Branch
 * are NOT wired up in this build. Until they are, the user must open the
 * invite link a second time post-install for the code to be captured.
 * That gap is called out in the README "Placeholders / TODO" table.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { authApi } from '../services/api';
import { patchUserCache, readUserCacheSync } from './userCache';
import { presentJoinFrom } from './joinPackage';
import { isCoachNotAcceptingRefusal } from './coachNotAccepting';
import { inviteAttachErrorMessage } from './inviteAttachOutcome';
import { logger } from '../utils/logger';
import { nameOrNull } from '../utils/userName';

const KEY = 'pending_invite_code';

// Audit B2: change notification so an already-mounted PendingInviteBanner
// repaints when a foreground invite link writes a code (no auth reboot).
type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribePendingInviteCode(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const l of Array.from(listeners)) {
    try {
      l();
    } catch {
      // a listener must not break the writer
    }
  }
}

function clean(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim();
  return trimmed ? trimmed : null;
}

/**
 * Legacy scoped keys (`pending_invite_code:<userId|anonymous>`, written by
 * older internal-tester builds) are NEVER read into canonical state. The
 * app has no public installs, so there is nothing to migrate, and reading
 * them raced sign-out and account switches (re-audit R1/R2). They are
 * removed best-effort at sign-out by the `pending_invite_code:` prefix
 * sweep in services/authActions.
 */

/**
 * Code from a signed-in invite URL: `https://<host>/join/<code>` or
 * `tgp://join/<code>`. Returns the raw path segment (the server validates).
 */
export function extractJoinPathCode(url: string): string | null {
  const match = url.match(/\/join\/([^/?#]+)/i);
  return match?.[1] ?? null;
}

export async function readPendingInviteCode(): Promise<string | null> {
  try {
    const canonical = clean(await AsyncStorage.getItem(KEY));
    return canonical;
  } catch {
    return null;
  }
}

/** Optional, read-only coach name. Preview failure never blocks explicit Attach. */
export async function previewPendingInviteCoachName(code: string): Promise<string | null> {
  try {
    const { data } = await authApi.getInvitePreview(code);
    return data?.valid === true ? nameOrNull(data.coach_name) : null;
  } catch {
    return null;
  }
}

export async function writePendingInviteCode(code: string): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, code);
  } catch {
    // best-effort; the deep-link handler logs its own errors.
    return;
  }
  notify();
}

export async function clearPendingInviteCode(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // best-effort
    return;
  }
  notify();
}

export interface ClaimResult {
  ok: boolean;
  /** B-PACKAGE-135: the code's package is paid first; not attached until it is paid. */
  paidJoin?: boolean;
  /** Server-provided reason on failure (e.g. "expired", "max_uses_reached"). */
  reason?: string;
  /** Surface-friendly message when the server provides nothing usable. */
  message?: string;
}

export async function claimPendingInviteCode(
  code?: string | null,
  // B-SHARE-127: the coach-sharing sentence version, when the banner showed it.
  coachSharingNotice?: string | null,
): Promise<ClaimResult> {
  const c = (code ?? (await readPendingInviteCode()))?.trim();
  if (!c) {
    return { ok: false, reason: 'missing', message: 'No invite code to claim.' };
  }
  const asker = readUserCacheSync()?.id;
  try {
    const response = await authApi.attachInviteCode(c, coachSharingNotice);
    const coachId = response?.data?.coach_id;
    if (typeof coachId === 'string') {
      await patchUserCache({ coach_id: coachId }, asker).catch((err: unknown) =>
        logger.warn('PendingInviteCode', 'user cache patch after attach failed', err),
      );
    }
    const joined = presentJoinFrom(response?.data);
    await clearPendingInviteCode();
    return { ok: true, ...(joined && typeof coachId !== 'string' ? { paidJoin: true } : {}) };
  } catch (err: unknown) {
    const r = err as { response?: { status?: number; data?: { reason?: string; message?: string } } };
    const status = r?.response?.status ?? 0;
    const reason = r?.response?.data?.reason;
    const message = r?.response?.data?.message;
    // 4xx → the code is permanently bad; clear so the banner stops nagging.
    if (status >= 400 && status < 500) {
      await clearPendingInviteCode();
    }
    // 1TO1-FU-M: a coach who cannot take you says so with the invite-code words, never the server text.
    if (isCoachNotAcceptingRefusal(err)) {
      return { ok: false, reason: 'coach_not_accepting_clients', message: inviteAttachErrorMessage('coach_not_accepting_clients') };
    }
    return {
      ok: false,
      reason: reason ?? (status ? `http_${status}` : 'network'),
      message: message ?? (
        status >= 400 && status < 500
          ? 'This invite is not available. Ask the coach for a new code.'
          : 'The invite could not be attached right now. Try Attach again.'
      ),
    };
  }
}
