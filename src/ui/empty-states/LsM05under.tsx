/**
 * EmptyStateNoClients — Empty state for the coach's client roster screen.
 *
 * When the coach has no clients (prototype 86 K-LAND): Roman's neutral face, "No clients yet.", one forest "Share my
 * link" and a quiet Copy that shows the code. Both hand on the coach's own link (GET /coaches/me/invite-link), which
 * useShareStop reads; it is the page's one read, and nothing is kept on the phone (FIRST-LINK-M). While the first read
 * runs both wait, without a code. No link, because the read failed or was refused: "Open invite codes".
 * Until Get paid is finished FinishGetPaid stands in place of all that (INVITE-STRIPE-STOP-M).
 *
 * @module src/ui/empty-states/EmptyStateNoClients
 */

import React, { useContext, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Share,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { NavigationContext } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, typography, type SemanticTokens } from '../../theme/tokens';
import { HapticService } from '../haptics/haptics.service';
import { prefsStorage } from '../../storage/mmkv';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import RomanAvatar from '../../components/roman/RomanAvatar';
import FinishGetPaid from '../../components/coach/setup/FinishGetPaid';
import { inviteSharedKey } from '../../lib/coachSetup/setupStatus';
import { useShareStop } from '../../lib/coachSetup/shareStop';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Props {
  /** Called when the "Open invite codes" CTA is pressed (the link did not load) */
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

// ─── Component ────────────────────────────────────────────────────────────────

export function EmptyStateNoClients({ onGoToSettings, onInvite, pulls }: Props) {
  const { semanticColors } = useTheme();
  const styles = useMemo(() => makeStyles(semanticColors), [semanticColors]);
  const handleInviteCta = onGoToSettings ?? onInvite;
  const coachId = useCurrentUser()?.id;
  const navigation = useContext(NavigationContext);
  const { state: share, link } = useShareStop(navigation, pulls);
  const stopped = share === 'stop';

  // The coach's setup list on Home says it, as after a share from the invite card.
  const markShared = useCallback(() => {
    if (coachId) void prefsStorage.set(inviteSharedKey(coachId), 'true').catch(() => undefined);
  }, [coachId]);

  const [shareProblem, setShareProblem] = useState(false);
  const handleShare = useCallback(async () => {
    if (!link) return;
    setShareProblem(false);
    try {
      const result = await Share.share({ message: `Join me on TGP Fitness. Use code ${link.code} or tap: ${link.url}` });
      if (result.action === Share.sharedAction) markShared();
    } catch {
      setShareProblem(true);
    }
  }, [link, markShared]);

  const handleCopyCode = useCallback(async () => {
    if (!link) return;
    try {
      await Clipboard.setStringAsync(link.code);
      markShared();
    } catch {
      // best-effort copy; if expo-clipboard is unavailable we silently skip
      // rather than crash the empty-state render
    }
    // HapticService honours the Haptics switch and no-ops where unsupported.
    await HapticService.softImpact();
  }, [link, markShared]);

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

  if (stopped) return <View style={styles.container} testID="empty-no-clients">{intro}<TouchableOpacity onPress={handleInviteCta} accessibilityRole="button" testID="empty-no-clients-settings-btn"><Text>Open invite codes</Text></TouchableOpacity></View>;

  // ── No link: the read failed or was refused ───────────────────────────────
  const waits = share === 'checking';
  if (!waits && !link) {
    return (
      <View style={styles.container} testID="empty-no-clients">
        {intro}
        {handleInviteCta ? (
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

  // ── The link, or the first read: then the two wait, and no code is said ────
  const shown = link?.code ?? '';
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

const makeStyles = (colors: SemanticTokens) =>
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
  });

export default EmptyStateNoClients;
