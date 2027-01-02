/**
 * InviteCodeRedeemersScreen
 *
 * Drilldown from the Invite Codes list to see exactly who has signed up
 * with a specific invite code, when they redeemed it, and when they were
 * last active. This is part of the SaaS first-client onboarding loop —
 * the head coach can verify the redeemer is the right person before any
 * private data is exchanged.
 *
 * Backend contract: `coachApi.getInviteCodeRedeemers` →
 * GET /coach/invite-codes/:id/redeemers
 *
 * A missing code and a failed history request have separate states.
 * Style C (K1, COACH-INVITES-C-M): the green top, the people in one white card.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { RouteProp } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeProvider';
import { coachApi } from '../../services/api';
import { errorStatus } from '../../types/common';
import { Screen } from '../../ui';
import { StyleCEmpty } from '../../ui/layout/StyleCPage';
import { colors as palette, layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { initialsOf } from '../../utils/coach/clientLookup';
import type { RosterClient } from '../../utils/coach/clientRoster';
import { nameOrNull } from '../../utils/userName';
import { useComeBack } from '../../hooks/useComeBack';
import { PullGround } from './CoachCodesScreen';
import { Loading, Masthead, mealStyles } from './meals/mealUi';

interface Redeemer {
  user_id: string;
  name: string | null;
  email: string;
  redeemed_at: string;
  last_active_at: string | null;
}

interface Props {
  route: RouteProp<
    {
      InviteCodeRedeemers: { inviteCodeId: string; code: string };
    },
    'InviteCodeRedeemers'
  >;
  navigation: {
    goBack: () => void;
    navigate: (route: string, params?: Record<string, unknown>) => void;
  };
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ok'; redeemers: Redeemer[] }
  | { kind: 'missing' }
  | { kind: 'error' };

export default function InviteCodeRedeemersScreen({ route, navigation }: Props) {
  const { semanticColors: sc } = useTheme();
  const { inviteCodeId, code } = route.params;
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const res = await coachApi.getInviteCodeRedeemers(inviteCodeId);
      const redeemers = (res.data?.redeemers ?? []) as Redeemer[];
      setState({ kind: 'ok', redeemers });
    } catch (err) {
      setState({ kind: errorStatus(err) === 404 ? 'missing' : 'error' });
    }
  }, [inviteCodeId]);

  useEffect(() => {
    void load();
  }, [load]);

  // "No clients joined yet" is read again when the coach comes back, and is not said meanwhile.
  const people = state.kind === 'ok' ? state.redeemers : [];
  useComeBack(navigation, () => { if (state.kind === 'ok' && people.length === 0) void load(); });

  const card = { backgroundColor: sc.bgSurface, borderColor: sc.border };
  const row = ({ item, index }: { item: Redeemer; index: number }) => {
    const name = nameOrNull(item.name, item.email);
    return (
      <Pressable
        style={({ pressed }) => [styles.row, card, index === 0 && styles.first, index === people.length - 1 && styles.last, pressed && mealStyles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Open ${name ?? item.email}`}
        onPress={() => navigation.navigate('ClientDetail', { clientId: item.user_id, clientName: item.name })}
        testID={`joined-${item.user_id}`}
      >
        <View style={[styles.round, { backgroundColor: sc.surface.sage }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {name ? <Text maxFontSizeMultiplier={1.3} style={[styles.letters, { color: sc.accentText }]}>{initialsOf({ firstName: name } as RosterClient)}</Text>
            : <Ionicons name="person-outline" size={20} color={sc.accentText} />}
        </View>
        <View style={styles.words}>
          <View style={styles.who}>
            <View style={styles.words}>
              {name ? <Text style={[styles.name, { color: sc.textPrimary }]}>{name}</Text> : null}
              <Text style={styles.grey}>{item.email}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.graphite} />
          </View>
          <Text style={[styles.grey, styles.dates]}>
            Redeemed {new Date(item.redeemed_at).toLocaleDateString()}
            {item.last_active_at
              ? ` · Last active ${new Date(item.last_active_at).toLocaleDateString()}`
              : ' · Not yet active'}
          </Text>
        </View>
      </Pressable>
    );
  };

  const nobody = state.kind === 'loading' ? (
    <Loading label="Loading who joined" />
  ) : state.kind === 'error' ? (
    // In a View: the list gives the element it draws a style of its own.
    <View>
      <Pressable onPress={() => void load()} accessibilityRole="button" accessibilityLabel="Retry" style={({ pressed }) => [mealStyles.card, card, pressed && mealStyles.pressed]}>
        <Text style={[typography.body, { color: sc.textPrimary }]}>Could not load who joined. Check your connection, then tap to retry.</Text>
      </Pressable>
    </View>
  ) : state.kind === 'missing' ? (
    <StyleCEmpty icon="link-outline" title="Invite code unavailable" subtitle="This invite code could not be found. Go back to Invite codes and refresh the list." />
  ) : (
    <StyleCEmpty icon="people-outline" title="No clients joined yet" subtitle="Once a client signs up with this code they'll appear here." />
  );

  // The Masthead pads the clock; the tab bar owns the bottom. The people are one card: the first and the last row carry its corners.
  return (
    <View style={styles.fill}>
      <PullGround />
      <Screen edges={[]} scroll={false} style={styles.clear} contentStyle={styles.body} testID="invite-code-redeemers">
        <FlatList
          data={people}
          keyExtractor={(r) => r.user_id}
          contentContainerStyle={[styles.list, { backgroundColor: sc.bgPrimary }]}
          ListHeaderComponent={<Masthead title="Who joined" sub={code} onBack={() => navigation.goBack()} />}
          ListHeaderComponentStyle={styles.top}
          ListEmptyComponent={nobody}
          renderItem={row}
          showsVerticalScrollIndicator={false}
        />
      </Screen>
    </View>
  );
}

const line = StyleSheet.hairlineWidth;
const styles = StyleSheet.create({
  fill: { flex: 1 },
  clear: { backgroundColor: 'transparent' },
  body: { paddingHorizontal: 0, paddingBottom: 0 },
  list: { flexGrow: 1, paddingHorizontal: layout.gutter, paddingBottom: spacing['3xl'] },
  top: { marginBottom: spacing.lg },
  row: { minHeight: layout.rowMinHeight, flexDirection: 'row', gap: 10, paddingHorizontal: spacing.md, paddingVertical: 10, borderTopWidth: line, borderLeftWidth: line, borderRightWidth: line },
  first: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  last: { borderBottomWidth: line, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  round: { width: 40, height: 40, marginTop: 2, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  letters: { fontFamily: voiceFaces.semibold, fontSize: 14, lineHeight: 20 },
  words: { flex: 1 },
  who: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { fontFamily: voiceFaces.semibold, fontSize: 16, lineHeight: 22 },
  grey: { ...typography.bodySmall, lineHeight: 20, color: palette.graphite },
  dates: { fontSize: 12, lineHeight: 18, letterSpacing: -0.1 }, // both dates on one line at 390 wide
});
