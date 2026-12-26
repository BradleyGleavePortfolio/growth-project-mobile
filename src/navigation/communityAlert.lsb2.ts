import { featureFlags } from '../config/featureFlags';
import type { ActionQueueItem } from '../services/commandCenterApi';
import { useCoachStore } from '../store/coachStore';

/**
 * COMMUNITY-ALERT-M: a tap on a community safety alert (isCommunityAlert) opens a page that loads and where the coach can
 * act. A person on the list of clients in memory: their file. Anyone else, whose file the server refuses: the space, or
 * the Community page for the Hall and a win. The list is taken as it is, never read again for a tap: empty, or holding
 * another status, it leads a client of the coach to the community too. Without Community or its space chat: `asBefore`.
 */
export function openCommunityAlert(
  tabs: { navigate(name: string, params?: object): void } | undefined,
  item: ActionQueueItem,
  openFile: () => void,
  asBefore: () => void = openFile,
): void {
  if (!featureFlags.coachCommunity || !featureFlags.communitySpaceChat) asBefore();
  else if (useCoachStore.getState().clients.some((c) => c.id === item.client_id)) openFile();
  else if (item.space_id && !item.alert_id) {
    // `initial: false` keeps the Community page under the space, for Back.
    tabs?.navigate('CommunityStack', { screen: 'CommunitySpaceChat', params: { cohortId: item.space_id }, initial: false });
  } else tabs?.navigate('CommunityStack', { screen: 'CoachCommunityHome', pop: true });
}
