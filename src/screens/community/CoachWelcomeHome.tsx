/**
 * CoachWelcomeHome (COACH-COMMUNITY-WELCOME-M; C6CHAT-S-V2 S2_d1_first; 203-D62, #203-E124): the body of the coach's
 * Community Home on his first open. CoachSpacesHomeScreen draws it in place of its own list while GET /community/me
 * says `first_run: true` (COACH-SPACE-SETTINGS-BE's CONTRACT: only for the coach, only while his community holds its
 * two default spaces and he has written nothing); absent, false or any other value draws the Home's own list.
 *
 * Top to bottom: `top`, the Home's row "Client messages" (CLIENT-MESSAGES-ROW-M: first here too, over the drawing);
 * the deep card ("Your community is ready" and its line); each space with its icon, the Default space tag where the server marks it (spaceSettings.ts DEFAULT_SPACE_FIELD), its posting line and Rename (Space settings);
 * then the Home's own rows (R1); pinned below the scroll, "Write a welcome announcement" (the announcement space's
 * chat, only with communitySpaceChat on, R3) and "+ New space".
 * Rulings (two-way, PR body): R1 the Home's rows stay, below the spaces; R2 a return to the Home re-reads
 * /community/me, so the card ends once the server says so; R3 the welcome button needs the space chat; R4 the line
 * follows the chat's own posting rule; R5 a space's name opens it as on the Home; R6 no Spaces fold and no Clients tag.
 */
import React, { useCallback, useRef } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import HapticPressable from '../../components/HapticPressable';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { featureFlags } from '../../config/featureFlags';
import { communityKeys } from '../../hooks/useCommunity';
import type { CoachCohort } from '../../api/coachCommunityApi';
import { forestPop as fp, layout, radius } from '../../theme/tokens';
import type { CoachCommunityNav } from './coachCommunityNavTypes';
import { DEFAULT_SPACE_FIELD, REPLIES_FIELD, onlyYouLine } from './spaceSettings';

/** The server's first-run flag, read strictly: only the boolean true shows the card. */
export const isFirstRun = (me: unknown): boolean => (me as { first_run?: unknown } | null | undefined)?.first_run === true;

/** R4: who posts, as the space chat reads it (CommunitySpaceChatScreen.tsx, 203-D71 op 1): Who can post; none sent: the kind's rule. */
const coachOnly = (c: CoachCohort): boolean => {
  const policy = (c as { posting_policy?: unknown }).posting_policy;
  return policy === 'coach' || (policy !== 'all' && c.kind === 'announcement');
};
/** Replies in threads as Posting reads it (spaceSettings.ts readSpaceSettings): a boolean, else null (no switch). */
const repliesOf = (c: CoachCohort): boolean | null => {
  const replies = (c as Record<string, unknown>)[REPLIES_FIELD];
  return typeof replies === 'boolean' ? replies : null;
};
// B1: a coach-only line follows Replies in threads (onlyYouLine, 203-D72 op 1).
const lineOf = (c: CoachCohort): string => (coachOnly(c) ? onlyYouLine(repliesOf(c)) : 'Everyone in the space can post.');
const provisional = (c: CoachCohort): boolean => c.id.startsWith('optimistic:');

export default function CoachWelcomeHome({ spaces, top, rows, onOpen, onRefresh, refreshing }: {
  spaces: CoachCohort[]; top: React.ReactNode; rows: React.ReactNode; onOpen: (c: CoachCohort) => void; onRefresh: () => void; refreshing: boolean;
}): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const qc = useQueryClient();
  // R2: the first focus is the open that read /me; each return re-reads it.
  const returned = useRef(false);
  useFocusEffect(useCallback(() => {
    if (returned.current) void qc.refetchQueries({ queryKey: communityKeys.me(), exact: true });
    returned.current = true;
  }, [qc]));
  const list = spaces.filter((c) => c.kind !== 'section');
  const announcements = list.find((c) => c.kind === 'announcement' && !provisional(c));

  return (
    <View style={s.fill}>
      <ScrollView style={s.fill} contentContainerStyle={s.list} testID="coach-welcome-list"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={fp.forest} />}>
        <View style={s.top}>{top}</View>
        <View style={s.card} testID="coach-welcome-card">
          <Text accessibilityRole="header" style={s.eyebrow}>Your community is ready</Text>
          <Text style={s.cardText}>Two spaces are made for you. Every client starts in both. Rename them any time.</Text>
        </View>
        {list.map((c) => {
          const isDefault = (c as Record<string, unknown>)[DEFAULT_SPACE_FIELD] === true;
          const line = lineOf(c);
          return (
            <View key={c.id} style={s.space} testID={`coach-welcome-space-${c.id}`}>
              <HapticPressable intent="light" onPress={() => onOpen(c)} accessibilityRole="button"
                accessibilityLabel={[c.name, isDefault ? 'Default space' : null, line].filter(Boolean).join(', ')}
                containerStyle={s.openWrap} style={s.open} testID={`coach-welcome-open-${c.id}`}>
                <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  {c.visibility === 'public' ? <Ionicons name="globe-outline" size={22} color={fp.forest} />
                    : c.kind === 'announcement' ? <Ionicons name="megaphone-outline" size={22} color={fp.forest} />
                      : <Text style={s.hash}>#</Text>}
                </View>
                <View style={s.text}>
                  <Text style={s.name}>{c.name}</Text>
                  {isDefault ? (
                    <View style={s.tag} testID="coach-welcome-tag">
                      <Text style={s.tagText}>Default space</Text>
                    </View>
                  ) : null}
                  <Text style={s.line}>{line}</Text>
                </View>
              </HapticPressable>
              {provisional(c) ? null : (
                <HapticPressable intent="light" accessibilityRole="button" accessibilityLabel={`Rename ${c.name}`} style={s.rename}
                  onPress={() => navigation.navigate('CoachCommunityCohortDetail', { cohortId: c.id, cohortName: c.name })}
                  testID={`coach-welcome-rename-${c.id}`}>
                  <Text style={s.renameText}>Rename</Text>
                </HapticPressable>
              )}
            </View>
          );
        })}
        <View style={s.rows}>{rows}</View>
      </ScrollView>
      <View style={s.footer} testID="coach-welcome-footer">
        {featureFlags.communitySpaceChat && announcements ? (
          <PrimaryButton label="Write a welcome announcement" wrap testID="coach-welcome-write"
            onPress={() => navigation.navigate('CommunitySpaceChat', { cohortId: announcements.id })} />
        ) : null}
        <HapticPressable intent="light" onPress={() => navigation.navigate('CoachCommunityNewSpace')} accessibilityRole="button"
          accessibilityLabel="New space" style={s.newSpace} testID="coach-welcome-new-space">
          <Ionicons name="add" size={24} color={fp.forest} />
          <Text style={s.newSpaceText}>New space</Text>
        </HapticPressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  list: { paddingBottom: 16 },
  top: { paddingBottom: 12 },
  card: { marginHorizontal: 16, marginBottom: 8, backgroundColor: fp.deep, borderRadius: radius.card, padding: 18, gap: 8 },
  eyebrow: { fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, textTransform: 'uppercase', color: fp.gold },
  cardText: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 23, color: fp.onDeep },
  space: { flexDirection: 'row', alignItems: 'flex-start', paddingRight: 4 },
  // HapticPressable lays out its animated wrapper only through containerStyle: the wrapper takes the row's room beside Rename.
  openWrap: { flex: 1 },
  open: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, paddingLeft: 16 },
  icon: { width: 24, minHeight: 24, alignItems: 'center', justifyContent: 'center' },
  hash: { fontFamily: 'Inter_400Regular', fontSize: 22, lineHeight: 24, color: fp.forest },
  text: { flex: 1, alignItems: 'flex-start', gap: 6 },
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 24, color: fp.ink },
  tag: { borderRadius: 12, backgroundColor: fp.sage, paddingHorizontal: 10, paddingVertical: 3 },
  tagText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, color: fp.forest },
  line: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 21, color: fp.n700 },
  rename: { minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 12, marginTop: 12 },
  renameText: { fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.forest },
  rows: { marginTop: 8 },
  footer: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 8, backgroundColor: fp.surface },
  newSpace: { minHeight: layout.buttonHeight, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.button, borderWidth: 1.5, borderColor: fp.forest, backgroundColor: fp.surface },
  newSpaceText: { fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.forest },
});
