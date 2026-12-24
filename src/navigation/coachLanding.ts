import { featureFlags } from '../config/featureFlags';
import { __USING_MOCK_DATA } from '../services/commandCenterApi';

/**
 * COACHLAND: the tab a coach opens the app on (CoachNavigator's initialRouteName).
 * C-S-PUSH-3: the coach's deferred push ask renders on this tab's screen only,
 * so it moves with the landing and is never asked a second time on another tab.
 */
export const coachLandingTab = (): 'CommandCenter' | 'ClientsStack' =>
  __USING_MOCK_DATA || featureFlags.coachTabsV2 ? 'CommandCenter' : 'ClientsStack';

let clientsNext = false;
/** COACH-FIRST-DAY-M: the setup's last button says "Go to my clients", so the coach app that opens after it starts on Clients. */
export const openOnClientsNext = (): void => { clientsNext = true; };
/** CoachNavigator's first tab, read once as it mounts: Clients right after the setup, else the landing. The push ask keeps its place. */
export const takeFirstTab = (): ReturnType<typeof coachLandingTab> => {
  const tab = clientsNext ? 'ClientsStack' : coachLandingTab();
  clientsNext = false;
  return tab;
};
