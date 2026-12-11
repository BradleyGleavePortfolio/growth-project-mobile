/**
 * CLIENT-DAY-FIXES-M (#ALM-E94, "#ALM-D91 - op 1"): the YOUR PLAN card comes off the new Train (clientTrainV2 on)
 * except while the tour shows its plan beat (tutorialSteps 'plan', whose second gate points at the card's
 * 'plan-card' target); then it draws as today. Its "Next:" draws a seeded "Week N · {Program} · {Session}" as
 * "{Session}" with either built screen on (clientHomeRings or clientTrainV2). Both off, as before.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { getTodayString } from '../../../utils/date';
import type { OnboardingCompletePayload, TutorialState } from '../../../tutorial/types';

let mockRings = false;
let mockTrain = false;
jest.mock('../../../config/featureFlags', () => {
  const flags = { ...jest.requireActual('../../../config/featureFlags').featureFlags };
  Object.defineProperty(flags, 'clientTutorial', { get: () => true });
  Object.defineProperty(flags, 'clientHomeRings', { get: () => mockRings });
  Object.defineProperty(flags, 'clientTrainV2', { get: () => mockTrain });
  return { featureFlags: flags };
});
const mockParentNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), getParent: () => ({ navigate: mockParentNavigate }) }),
}));
let mockRows: unknown[] = [];
jest.mock('../../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: mockRows, isLoading: false }) }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));

import PlanExplanationCard from '../PlanExplanationCard';
import { __resetTutorialStoreForTests, useTutorialStore } from '../../../tutorial/tutorialStore';
import { initialTutorialState } from '../../../tutorial/tutorialMachine';
import { TUTORIAL_STEPS } from '../../../tutorial/tutorialSteps';

const PAYLOAD: OnboardingCompletePayload = {
  macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50, floor_applied: true },
  program: { id: 'p1', name: 'Considered Strength', days_per_week: 3, weeks: 4, why: ['You are new to lifting.'] },
  spaces: [],
  coach: { id: 'c1', display_name: 'Sam' },
};
const LONG = 'Week 1 · Considered Strength · Full body A';
const today = getTodayString();
const row = (id: string, name: string) => ({
  id, scheduled_for: today, completed_at: null, skipped_at: null, snapshot: { plan_name: name }, workout_plan: { name, exercises: [] },
});
const stepIndex = (id: string) => TUTORIAL_STEPS.findIndex((s) => s.id === id);
const tour = (over: Partial<TutorialState>): TutorialState => ({ ...initialTutorialState(), ...over });
/** The plan beat as the overlay shows it on Train: step 'plan', gate 2 (target 'plan-card'). */
const PLAN_BEAT = tour({ status: 'active', stepIndex: stepIndex('plan'), gateIndex: 1 });

function draw(tutorial: TutorialState = tour({})) {
  useTutorialStore.setState({ payload: PAYLOAD, tutorial }); // before the card mounts
  return render(<PlanExplanationCard />);
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetTutorialStoreForTests();
  mockRings = false; mockTrain = false;
  mockRows = [row('a-today', LONG)];
});

describe('P-off (W5): no card on the new Train outside the tour\'s plan beat', () => {
  it.each([
    ['the tour not started', tour({})],
    ['the tour on its welcome', tour({ status: 'active', stepIndex: stepIndex('welcome') })],
    ['the tour past the plan beat', tour({ status: 'active', stepIndex: stepIndex('first_exercise') })],
    ['the tour paused on the plan beat', tour({ status: 'paused', stepIndex: stepIndex('plan'), gateIndex: 1 })],
    ['the tour done', tour({ status: 'completed', stepIndex: TUTORIAL_STEPS.length - 1 })],
  ] as const)('%s', async (_case, tutorial) => {
    mockTrain = true;
    const view = await draw(tutorial);
    expect(view.queryByTestId('plan-explanation-card')).toBeNull();
    expect(view.queryByText('ASSIGNED BY SAM')).toBeNull();
  });
});

describe('P-next (W6): Next names the session with a built screen on', () => {
  it.each([
    ['rings on, clientTrainV2 off', true, false, tour({})],
    ['clientTrainV2 on, in the plan beat', false, true, PLAN_BEAT],
  ] as const)('%s: "Next: Full body A"', async (_case, rings, train, tutorial) => {
    mockRings = rings; mockTrain = train;
    const view = await draw(tutorial);
    expect(view.getByText('Next: Full body A')).toBeTruthy();
    await fireEvent.press(view.getByTestId('plan-next-day'));
    expect(mockParentNavigate).toHaveBeenCalledWith('MoreTab', { screen: 'WorkoutAssignmentDetail', params: { assignmentId: 'a-today' }, initial: false });
  });
});

describe('P-base (U1): both switches off, the card as before', () => {
  it.each([
    ['the tour not started', tour({})],
    ['the tour done', tour({ status: 'completed', stepIndex: TUTORIAL_STEPS.length - 1 })],
  ] as const)('%s', async (_case, tutorial) => {
    const view = await draw(tutorial);
    expect(view.getByTestId('plan-explanation-card')).toBeTruthy();
    expect(view.getByText('ASSIGNED BY SAM')).toBeTruthy();
    expect(view.getByText(`Next: ${LONG}`)).toBeTruthy();
  });
});

describe("P-tour (U4): the tour's plan beat still finds the card", () => {
  it.each([
    ['clientTrainV2 off', false],
    ['clientTrainV2 on', true],
  ] as const)('%s', async (_case, train) => {
    mockTrain = train;
    expect(TUTORIAL_STEPS[stepIndex('plan')].gates[1].target).toBe('plan-card');
    const view = await draw(PLAN_BEAT);
    expect(view.getByTestId('plan-explanation-card')).toBeTruthy();
    expect(view.getByText('Considered Strength')).toBeTruthy();
    expect(view.getByTestId('plan-next-day')).toBeTruthy();
    // The card's own route out still ends the beat (WorkoutAssignmentDetail, tutorialSteps 'plan' gate 2).
    await fireEvent.press(view.getByTestId('plan-next-day'));
    expect(mockParentNavigate).toHaveBeenCalledWith('MoreTab', expect.objectContaining({ screen: 'WorkoutAssignmentDetail' }));
  });
});
