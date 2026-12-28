/**
 * CoachSearchButton (COACH-COMMUNITY-SEARCH-M; C6CHAT-S-V2 k01): the search button on the coach's Community masthead,
 * a 44 pt forest tile with the line search icon on the deep band (goal picture coach_1_home). It opens Search (CoachCommunitySearch). Drawn only
 * while the app's switch (featureFlags.communitySearch, which also registers the page) and the server's
 * (community_search) are both on, so it is never a dead tap.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import SpaceGlyph from '../../components/community/SpaceGlyph';
import { featureFlags } from '../../config/featureFlags';
import { useFeatureFlags } from '../../hooks/useFeatureFlags';
import { forestPop as fp } from '../../theme/tokens';
import type { CoachCommunityNav } from './coachCommunityNavTypes';

/** Whether the button is drawn: the name beside it reads its room from this. */
export function useCanSearch(): boolean {
  const { flags } = useFeatureFlags();
  return featureFlags.communitySearch && !!flags.community_search;
}

export default function CoachSearchButton(): React.ReactElement | null {
  const navigation = useNavigation<CoachCommunityNav>();
  if (!useCanSearch()) return null;
  return (
    <HapticPressable intent="light" onPress={() => navigation.navigate('CoachCommunitySearch')} accessibilityRole="button"
      accessibilityLabel="Search" containerStyle={s.hold} style={s.button} testID="coach-home-search">
      <SpaceGlyph name="search" size={22} color={fp.onDeep} />
    </HapticPressable>
  );
}

const s = StyleSheet.create({
  // LO N2: the masthead row puts it after the name; marginLeft 'auto' holds it on the right while Home loads (the
  // loading name bar is 55% wide and only gives way when the row is full). On the outer view, the row's flex child
  // (HapticPressable wraps the Pressable).
  hold: { marginLeft: 'auto' },
  button: { width: 44, height: 44, borderRadius: 12, backgroundColor: fp.forest, alignItems: 'center', justifyContent: 'center' },
});
