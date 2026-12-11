/**
 * MemberCommunitySearchScreen (MEMBER-SEARCH-V2-M, #203-E145; OPERATOR RULING OR-1210-19 R1): a member's Community
 * search, opened by her Home's search button (the CommunityFind route). It draws the coach page's c10 body
 * (CoachCommunitySearchScreen's CommunitySearchBody) on search version 2: SPACES, PEOPLE and MESSAGES for her word as
 * the server sends them (view=groups; the server leaves out what she may not see, names as it shows her).
 *
 * How it differs from the coach page: a space opens through her Home's own opener (its chat, or its page with the
 * space chat off); a message opens its space chat at that message. A person is a button only while DMs are on by both
 * switches (the app's, and /community/me's community_dm: the DM list's one rule); it opens her plain text chat with
 * that person, named on the thread, or her own coach's thread with no label (matched by her coach's id, never by the
 * Coach mark, so the thread names the coach as the DM list does). With search off in the app or on the server the page
 * says so and reads nothing. Her results sit under their own key root, never under version 1's ['community', 'search'].
 * Version 1's page, hook and suites stay in the tree, unrouted (R1).
 */
import React from 'react';
import { useNavigation } from '@react-navigation/native';
import { useOpenSpaceTarget } from '../../components/community/SpaceTree';
import { featureFlags } from '../../config/featureFlags';
import { useCommunityMe } from '../../hooks/useCommunity';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useFeatureFlags } from '../../hooks/useFeatureFlags';
import type { CommunityGroupSearch } from '../../api/communitySearchApi';
import { dmOn } from './coach-dm/coachDm';
import { CommunitySearchBody } from './CoachCommunitySearchScreen';
import type { CommunityNav } from './communityNavTypes';

type Person = CommunityGroupSearch['people'][number];

const KEY_ROOT = ['community', 'memberSearch'] as const;

export default function MemberCommunitySearchScreen(): React.ReactElement {
  const navigation = useNavigation<CommunityNav>();
  const openTarget = useOpenSpaceTarget();
  const { flags } = useFeatureFlags();
  const me = useCommunityMe();
  const coachId = useCurrentUser()?.coach_id ?? null;
  const openSpace = (cohortId: string, _name: string, messageId?: string) => {
    if (messageId) navigation.navigate('CommunitySpaceChat', { cohortId, messageId });
    else navigation.navigate('CoachCommunityCohortDetail' as never, { cohortId, cohortName: _name } as never);
  };
  const openPerson = featureFlags.communityDm && dmOn(me.data)
    ? (person: Person) => navigation.navigate('CommunityDmThread',
      person.id === coachId ? { recipientId: person.id } : { recipientId: person.id, participantLabel: person.name })
    : null;
  return (
    <CommunitySearchBody idPrefix="member-search" keyRoot={KEY_ROOT} openSpace={openSpace} openPerson={openPerson}
      unavailable={!featureFlags.communitySearch || !flags.community_search} />
  );
}
