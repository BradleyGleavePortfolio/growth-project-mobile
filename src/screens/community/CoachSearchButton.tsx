/**
 * CoachSearchButton (COACH-COMMUNITY-SEARCH-M; C6CHAT-S-V2 k01): the search button on the coach's Community masthead,
 * a 48 pt forest tile with the line search icon on the deep band. It opens Search (CoachCommunitySearch). Drawn only
 * while the app's switch (featureFlags.communitySearch, which also registers the page) and the server's
 * (community_search) are both on, so it is never a dead tap.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import { featureFlags } from '../../config/featureFlags';
import { useFeatureFlags } from '../../hooks/useFeatureFlags';
import { forestPop as fp } from '../../theme/tokens';
import type { CoachCommunityNav } from './coachCommunityNavTypes';

export default function CoachSearchButton(): React.ReactElement | null {
  const navigation = useNavigation<CoachCommunityNav>();
  const { flags } = useFeatureFlags();
  if (!featureFlags.communitySearch || !flags.community_search) return null;
  return (
    <HapticPressable intent="light" onPress={() => navigation.navigate('CoachCommunitySearch')} accessibilityRole="button"
      accessibilityLabel="Search" containerStyle={s.hold} style={s.button} testID="coach-home-search">
      <Ionicons name="search-outline" size={24} color={fp.onDeep} />
    </HapticPressable>
  );
}

const s = StyleSheet.create({
  // LO N2: the masthead row puts it after the name; marginLeft 'auto' holds it on the right while Home loads (the
  // loading name bar is 55% wide and only gives way when the row is full). On the outer view, the row's flex child
  // (HapticPressable wraps the Pressable).
  hold: { marginLeft: 'auto' },
  button: { width: 48, height: 48, borderRadius: 12, backgroundColor: fp.forest, alignItems: 'center', justifyContent: 'center' },
});
