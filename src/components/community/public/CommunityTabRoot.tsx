/**
 * PUBLIC-SPACE-JOIN-M: the Community tab's root (ClientNavigator). A client with a coach, and a client with no coach who
 * has no public space, get CommunityNavigator as before: its coach lock, its terms, its stack. A client with no coach who
 * joined a public space, or whose link opens one's preview, gets her own Community stack, her public spaces at its root
 * (b#1271), still behind the terms (CoachlessCommunityNavigator). Each check mounts the next, so an account with a coach
 * never runs the client check, and only a client with no coach mounts the public-space read.
 */
import React from 'react';
import CommunityNavigator from '../../../navigation/CommunityNavigator';
import CoachlessCommunityNavigator from './CoachlessCommunityNavigator';
import { useCoachlessClient } from '../../../hooks/useCoachlessClient';
import { useClientNeedsCoach } from '../../coachless/JoinCoachState';
import { useCoachlessPublicSpaces } from './CoachlessPublicSpaces';

type TabParams = { tabParams: unknown };

export default function CommunityTabRoot({ route }: { route?: { params?: unknown } }): React.ReactElement {
  return useCoachlessClient() ? <CoachlessTab tabParams={route?.params} /> : <CommunityNavigator />;
}

/** No coach_id: a client (role student) checks her public spaces; any other account gets Community as before. */
function CoachlessTab({ tabParams }: TabParams): React.ReactElement {
  return useClientNeedsCoach() ? <PublicSpacesTab tabParams={tabParams} /> : <CommunityNavigator />;
}

function PublicSpacesTab({ tabParams }: TabParams): React.ReactElement {
  return useCoachlessPublicSpaces(tabParams) ? <CoachlessCommunityNavigator /> : <CommunityNavigator />;
}
