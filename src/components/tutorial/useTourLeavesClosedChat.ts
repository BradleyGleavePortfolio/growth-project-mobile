import { useEffect } from 'react';
import { featureFlags } from '../../config/featureFlags';
import { dispatchTutorial, useTutorialStore } from '../../tutorial/tutorialStore';
import { TUTORIAL_STEPS } from '../../tutorial/tutorialSteps';

/**
 * FR-880R4 (owner 10-23 "Dissapear"): while the coaching chat is closed the tour's coach-chat step leaves at once, as
 * Later, so it never points at a row that is not there or opens a closed chat. Each Home asks where it draws the way to
 * the coach: TutorialHomeSlot, and HomeHeaderActions on the rings Home.
 */
export function useTourLeavesClosedChat(closed: boolean): void {
  const needsChat = useTutorialStore((s) => s.tutorial.status === 'active' && !!TUTORIAL_STEPS[s.tutorial.stepIndex]?.needsOpenCoachChat);
  useEffect(() => {
    if (featureFlags.clientTutorial && needsChat && closed) dispatchTutorial({ type: 'DEFER' });
  }, [needsChat, closed]);
}
