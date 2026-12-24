/**
 * EmptyStateNoClients — Empty state for the coach's client roster screen.
 *
 * When the coach has no clients (prototype 86 K-LAND): Roman's neutral face,
 * "No clients yet.", and one forest "Share my link", with:
 * - Optimistic MMKV hydration from 'coach.wizard.step_2_invite_code'
 * - Background fetch from GET /coach/invite-codes
 * - Share + Copy actions (Copy shows the code)
 * - Skeleton while loading (no ActivityIndicator)
 * - Graceful fallback to Settings nudge on 404
 * Until Get paid is finished nothing is shared or copied here, and the kept code is not shown: FinishGetPaid stands in
 * its place, and "Open invite codes" steps back to the quiet second action (INVITE-STRIPE-STOP-M).
 *
 * @module src/ui/empty-states/EmptyStateNoClients
 */

import React, { useContext, useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Share,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { NavigationContext } from '@react-navigation/native';
import { useTheme, ThemeColors } from '../../theme/ThemeProvider';
import { radius, typography, type SemanticTokens } from '../../theme/tokens';
import { HapticService } from '../haptics/haptics.service';
import { prefsStorage } from '../../storage/mmkv';
import { coachApi } from '../../services/api';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import RomanAvatar from '../../components/roman/RomanAvatar';
import { TextLink } from '../buttons/PrimaryButton';
import FinishGetPaid from '../../components/coach/setup/FinishGetPaid';
import { useShareStop, useTeamMember } from '../../lib/coachSetup/shareStop';
import { buildInviteUniversalLink } from '../../utils/deepLink';

// ─── Types ────────────────────────────────────────────────────────────────────

interface InviteCode {
  id: string;
  code: string;
  deep_link_url?: string;
}

interface Props {
  /** Called when the "Open invite codes" CTA is pressed (no code yet) */
  onGoToSettings?: () => void;
  /**
   * Alias for the primary invite CTA. Equivalent to `onGoToSettings`
   * — both navigate the coach to the invite-management surface.
   * Kept so callers using the v1 EmptyState API (`onInvite`) continue
   * to compile and behave correctly.
   */
  onInvite?: () => void;
  /** How often the page around it was pulled down: each pull asks again whether the coach may share. */
  pulls?: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

// R15: scoped to the signed-in coach so a different coach signing in cannot
// inherit the previous coach's invite code.
const MMKV_CODE_KEY_BASE = 'coach.wizard.step_2_invite_code';

// ─── Component ────────────────────────────────────────────────────────────────

export function EmptyStateNoClients({ onGoToSettings, onInvite, pulls }: Props) {
  const { colors: legacy, semanticColors } = useTheme();
  const styles = useMemo(() => makeStyles(semanticColors, legacy), [semanticColors, legacy]);
  const handleInviteCta = onGoToSettings ?? onInvite;
  const currentUser = useCurrentUser();
  const navigation = useContext(NavigationContext);
  const { state: share } = useShareStop(navigation, pulls);
  const stopped = share === 'stop';
  const member = useTeamMember(false); // the block asks; for a member it leads to Codes itself
  const cacheKey = useMemo(
    () => (currentUser?.id ? `${MMKV_CODE_KEY_BASE}:${currentUser.id}` : null),
    [currentUser?.id],
  );

  const [code, setCode] = useState<string | null>(null);
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // 'notfound' means the API returned 404 — show Settings nudge
  const [state, setState] = useState<'loading' | 'loaded' | 'notfound'>('loading');

  // ── Hydrate from MMKV optimistically ──────────────────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const cached = cacheKey ? await prefsStorage.getStringAsync(cacheKey) : null;
        if (cached) {
          setCode(cached);
          setState('loaded');
        }
      } catch {
        // best-effort; background fetch will fill in
      }

      // Background refresh
      try {
        const res = await coachApi.listInviteCodes();
        const list = (res.data as InviteCode[] | undefined) ?? [];
        if (list.length === 0) {
          setState('notfound');
          return;
        }
        const first = list[0];
        setCode(first.code);
        setDeepLink(first.deep_link_url ?? null);
        setState('loaded');
        // Cache for next render
        if (cacheKey) {
          prefsStorage.set(cacheKey, first.code).catch(() => {});
        }
      } catch (err) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 404) {
          setState('notfound');
        } else {
          // Network error — if we have an optimistic code, stay 'loaded'
          if (!code) setState('notfound');
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [cacheKey]);

  const [shareProblem, setShareProblem] = useState(false);
  const handleShare = useCallback(() => {
    if (!code) return;
    // "Share my link" always carries a join link: the list row's deep link, or the app's universal invite link.
    const link = deepLink ?? buildInviteUniversalLink(code);
    const message = `Join me on TGP Fitness. Use code ${code} or tap: ${link}`;
    setShareProblem(false);
    Share.share({ message }).catch(() => setShareProblem(true));
  }, [code, deepLink]);

  const handleCopyCode = useCallback(async () => {
    if (!code) return;
    try {
      await Clipboard.setStringAsync(code);
    } catch {
      // best-effort copy; if expo-clipboard is unavailable we silently skip
      // rather than crash the empty-state render
    }
    // HapticService honours the Haptics switch and no-ops where unsupported.
    await HapticService.softImpact();
  }, [code]);

  // Prototype 86 (K-LAND): Roman's neutral face, "No clients yet.", one forest button.
  const intro = (
    <>
      <RomanAvatar crop="neutral" size={64} testID="empty-no-clients-roman" />
      <Text style={styles.headline}>No clients yet.</Text>
      {stopped
        ? <FinishGetPaid navigation={navigation} style={styles.stop} sentenceStyle={styles.body} />
        : <Text style={styles.body}>Share your link and your first client lands here.</Text>}
    </>
  );

  // ── Not found — nudge to invite codes ─────────────────────────────────────
  if (state === 'notfound') {
    return (
      <View style={styles.container} testID="empty-no-clients">
        {intro}
        {stopped && member ? null : handleInviteCta && stopped ? (
          <TextLink label="Open invite codes" onPress={handleInviteCta} testID="empty-no-clients-settings-btn" style={styles.second} />
        ) : handleInviteCta ? (
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleInviteCta}
            accessibilityRole="button"
            accessibilityLabel="Open invite codes"
            testID="empty-no-clients-settings-btn"
          >
            <Text style={styles.primaryBtnText}>Open invite codes</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  // ── Loading skeleton ───────────────────────────────────────────────────────
  if (state === 'loading') {
    return (
      <View style={styles.container} testID="empty-no-clients">
        {intro}
        {stopped ? null : <View style={styles.skeletonBtn} />}
      </View>
    );
  }

  // ── Loaded ─────────────────────────────────────────────────────────────────
  if (stopped) return <View style={styles.container} testID="empty-no-clients">{intro}</View>;
  // Before the first answer the two wait, and the kept code is not said yet.
  const waits = share === 'checking';
  const shown = waits ? '' : code ?? '';
  return (
    <View style={styles.container} testID="empty-no-clients">
      {intro}
      <TouchableOpacity
        style={[styles.primaryBtn, waits && styles.waits]}
        onPress={handleShare}
        disabled={waits}
        accessibilityRole="button"
        accessibilityLabel="Share my invite link"
        testID="share-code-btn"
      >
        <Text style={styles.primaryBtnText}>Share my link</Text>
      </TouchableOpacity>
      {shareProblem ? (
        <Text style={styles.note} testID="share-code-problem">The share sheet did not open. Copy the code instead.</Text>
      ) : null}
      <TouchableOpacity
        style={[styles.copyBtn, waits && styles.waits]}
        onPress={handleCopyCode}
        disabled={waits}
        accessibilityRole="button"
        accessibilityLabel={`Copy invite code ${shown}`.trim()}
        testID="copy-code-btn"
      >
        <Text style={styles.copyBtnText} testID="invite-code-text">{`Copy code ${shown}`.trim()}</Text>
      </TouchableOpacity>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const makeStyles = (colors: SemanticTokens, legacy: ThemeColors) =>
  StyleSheet.create({
    container: {
      alignItems: 'center',
      paddingTop: 72,
      paddingBottom: 48,
      paddingHorizontal: 24,
    },
    headline: {
      ...typography.h2,
      color: colors.textPrimary,
      textAlign: 'center',
      marginTop: 20,
    },
    body: {
      fontFamily: 'Inter_400Regular',
      fontSize: 15,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 22,
      marginTop: 8,
      marginBottom: 32,
    },
    // The sentence where the line stood, the button where Share my link stood.
    stop: { alignSelf: 'stretch', gap: 8 },
    second: { marginTop: 8 },
    waits: { opacity: 0.5 },
    note: {
      ...typography.bodySmall,
      color: colors.textMuted,
      textAlign: 'center',
      marginTop: 8,
    },
    primaryBtn: {
      width: '100%',
      backgroundColor: colors.accent,
      paddingVertical: 12,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.button,
      marginTop: 8,
    },
    primaryBtnText: {
      ...typography.bodyMd,
      color: colors.textOnAccent,
    },
    copyBtn: {
      paddingVertical: 12,
      minHeight: 44,
      justifyContent: 'center',
      marginTop: 4,
    },
    copyBtnText: {
      fontFamily: 'Inter_400Regular',
      fontSize: 13,
      color: colors.textMuted,
    },
    skeletonBtn: {
      width: '100%',
      height: 48,
      borderRadius: radius.button,
      backgroundColor: legacy.surface,
    },
  });

export default EmptyStateNoClients;
