/**
 * FIX-1092-1 item (b) (m#1092 NAME-FALLBACK-M, AUDIT LS round 1 B1 = AUDIT LO round 1 C1): the coach's name the
 * client's tour cards read from the onboarding payload (coach.display_name, the coach's saved name). When that saved
 * name is an address, neither card may draw it:
 *   - the plan card's eyebrow keeps its existing no-name words, "YOUR PLAN" (PlanExplanationCard);
 *   - the Home "Message your coach" row keeps "Message your coach" with no second line and the "C" monogram
 *     (TutorialHomeSlot).
 * A real saved name is unchanged. The tour's own lines (tutorialStore buildCopyContext) are LS1092.b1's B-TEST.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, screen } from '@testing-library/react-native';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { clientTutorial: true, communityTab: true } }));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { success: () => Promise.resolve(), selection: () => Promise.resolve(), warning: () => Promise.resolve() },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: 'k1' }) }));
jest.mock('../../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: [], isLoading: false }) }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (u: string) => mockGet(u) } }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
}));

import PlanExplanationCard from '../PlanExplanationCard';
import TutorialHomeSlot from '../TutorialHomeSlot';
import { __resetTutorialStoreForTests, hydrateTutorial, startClientTutorial } from '../../../tutorial/tutorialStore';
import { __resetMacroDisplayStoreForTests } from '../../../macros/macroDisplayStore';
import type { OnboardingCompletePayload } from '../../../tutorial/types';

const ADDRESS = 'coach.sam@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';

const payload = (displayName: string): OnboardingCompletePayload => ({
  macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50, floor_applied: true },
  program: { id: 'p1', name: 'Foundations', days_per_week: 3, weeks: 4, why: ['You are new to lifting.'] },
  spaces: [],
  coach: { id: 'k1', display_name: displayName },
});

async function tourWithCoach(displayName: string) {
  await hydrateTutorial('u1', 'Maya');
  startClientTutorial(payload(displayName));
}

beforeEach(async () => {
  await AsyncStorage.clear();
  __resetTutorialStoreForTests();
  __resetMacroDisplayStoreForTests();
  mockGet.mockReset();
  mockGet.mockResolvedValue({ data: [], headers: {} }); // the coaching chat is open
});

describe('FIX-1092-1 (b): the plan card never names a coach saved as an address', () => {
  it.each([ADDRESS, RELAY])('a coach saved as "%s": the eyebrow says "YOUR PLAN"', async (saved) => {
    await tourWithCoach(saved);
    await render(<PlanExplanationCard />);
    expect(screen.getByText('YOUR PLAN')).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
    expect(screen.queryByText(/ASSIGNED BY/)).toBeNull();
  });

  it('control: a real saved name keeps "ASSIGNED BY" and the name', async () => {
    await tourWithCoach('Sam Carter');
    await render(<PlanExplanationCard />);
    expect(screen.getByText('ASSIGNED BY SAM CARTER')).toBeTruthy();
  });
});

describe('FIX-1092-1 (b): the Home "Message your coach" row never names a coach saved as an address', () => {
  it.each([ADDRESS, RELAY])('a coach saved as "%s": "Message your coach", no second line, the C monogram', async (saved) => {
    await tourWithCoach(saved);
    await render(<TutorialHomeSlot />);
    const row = await screen.findByTestId('home-message-coach');
    expect(row.props.accessibilityLabel).toBe('Message your coach');
    expect(screen.getByText('Message your coach')).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
    expect(screen.getByText('C')).toBeTruthy(); // the no-name monogram
    expect(screen.queryByText('X')).toBeNull(); // never the relay address's first letter
  });

  it('control: a real saved name keeps the name on the row', async () => {
    await tourWithCoach('Sam Carter');
    await render(<TutorialHomeSlot />);
    const row = await screen.findByTestId('home-message-coach');
    expect(row.props.accessibilityLabel).toBe('Message your coach, Sam Carter');
    expect(screen.getByText('Sam Carter')).toBeTruthy();
    expect(screen.getByText('S')).toBeTruthy();
  });
});
