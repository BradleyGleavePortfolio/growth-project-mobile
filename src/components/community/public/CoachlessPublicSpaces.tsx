/**
 * PUBLIC-SPACE-JOIN-M: a client with no coach in Community. b#1271 (CONTRACT 7359887564): she reads only the public
 * spaces she joined, and GET /community/cohorts lists them (GET /community/me skips public rows, so the tree on Home
 * shows none: SpaceTree is m#1067's). Her Community is those spaces, or a public space's preview she was sent to; with
 * neither, the coach lock as before (CommunityNavigator's CoachOnlyGate).
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCommunityCohorts } from '../../../hooks/useCommunity';
import type { CommunityCohortSummary } from '../../../api/communityApi';
import JoinCoachState, { COMMUNITY_LOCK_BODY, COMMUNITY_LOCK_TITLE, useClientNeedsCoach } from '../../coachless/JoinCoachState';
import { isLeft } from '../space-chat/leaveMute';
import { membersLine } from './PublicSpaceParts';
import { Screen, ScreenTopBar } from '../../../ui';
import { colors, forestPop } from '../../../theme/tokens';

/** The spaces she is in: not left, not a section heading. With no coach, every one is a public space she joined. */
export function joinedPublicSpaces(cohorts: readonly CommunityCohortSummary[] | undefined): CommunityCohortSummary[] {
  return (cohorts ?? []).filter((c) => !isLeft(c) && c.kind !== 'section');
}

/** True when a client with no coach gets Community's stack: she joined a public space, or a link opens one's preview. */
export function useCoachlessPublicSpaces(tabParams: unknown): boolean {
  const needsCoach = useClientNeedsCoach();
  const cohorts = useCommunityCohorts(needsCoach);
  if (!needsCoach) return false;
  if ((tabParams as { screen?: unknown } | undefined)?.screen === 'PublicSpacePreview') return true;
  return joinedPublicSpaces(cohorts.data?.cohorts).length > 0;
}

/** Her Community's root: the public spaces she joined, each opening its space; none left, the coach lock. */
export function CoachlessSpacesScreen({ navigation }: { navigation: { navigate(name: string, params?: object): void } }): React.ReactElement {
  const cohorts = useCommunityCohorts(true);
  const spaces = joinedPublicSpaces(cohorts.data?.cohorts);
  if (spaces.length === 0) {
    return <JoinCoachState title={COMMUNITY_LOCK_TITLE} body={COMMUNITY_LOCK_BODY} testID="community-coach-lock" edges={['top']} />;
  }
  return (
    <Screen edges={['top']} header={<ScreenTopBar title={<Text style={styles.top} accessibilityRole="header">Community</Text>} />} testID="community-public-spaces">
      <View style={styles.list}>
        {spaces.map((space) => (
          <Pressable
            key={space.id}
            onPress={() => navigation.navigate('CommunitySpaceChat', { cohortId: space.id })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            testID={`community-public-space-${space.id}`}
          >
            <Ionicons name="globe-outline" size={20} color={forestPop.forest} />
            <View style={styles.rowText}>
              <Text style={styles.name} numberOfLines={2}>{space.name}</Text>
              <Text style={styles.meta}>{membersLine(space.member_count)}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={forestPop.n700} />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { color: colors.ink, fontFamily: 'Inter_600SemiBold', fontSize: 17 },
  list: { paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.stone },
  pressed: { opacity: 0.8 },
  rowText: { flex: 1 },
  name: { color: colors.ink, fontFamily: 'Inter_600SemiBold', fontSize: 17 },
  meta: { color: forestPop.n700, fontFamily: 'Inter_400Regular', fontSize: 14, marginTop: 2 },
});
