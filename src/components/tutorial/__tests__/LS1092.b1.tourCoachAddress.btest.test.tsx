/**
 * LS-1092-1 B1 (m#1092 NAME-FALLBACK-M, AUDIT LS round 1). Failing at head 6a7fcae1.
 *
 * The client tutorial is a screen this PR fixes ("tutorial: Welcome." for a client whose saved name is an address).
 * The same first line of the tour also names the client's coach: "I work with <coach> to help you ...", from the
 * server's /me/onboarding result (coach.display_name, which is the coach's saved name, backend
 * onboarding.service.ts). When that saved name is an address (a Google or Apple sign-up with no name), the tour
 * still draws the address as the coach's name, on the line this PR changed. The tour already has its own no-name
 * words for the coach, "your coach" (tutorialStore buildCopyContext), so no new words are needed.
 *
 * This runs the real TutorialHost and the real tour store; only the network, the user cache and the overlay are
 * stubbed.
 */
import React from 'react';
import { Text } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest'),
);
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientTutorial: true, consultationOnboarding: true } };
});
let mockUser: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) } }));
jest.mock('../TutorialOverlay', () => ({ __esModule: true, default: () => null }));

import TutorialHost from '../TutorialHost';
import { buildCopyContext, useTutorialStore } from '../../../tutorial/tutorialStore';
import { TUTORIAL_STEPS, type CopyContext } from '../../../tutorial/tutorialSteps';

const welcomeLine = () => {
  const gate = TUTORIAL_STEPS[0].gates[0] as unknown as { line: (c: CopyContext) => string };
  return gate.line(buildCopyContext(useTutorialStore.getState()));
};

let run = 0;
async function tourFor(coachSavedName: string) {
  run += 1;
  mockUser = { id: `u-ls1092-${run}`, role: 'student', coach_id: 'k1', email: 'ana.client@example.org', name: 'Ana Silva' };
  mockGet.mockImplementation(async (url: string) =>
    url === '/me/onboarding'
      ? { data: { completed: true, result: { program: { id: 'p1', name: 'Strength Base' }, coach: { id: 'k1', display_name: coachSavedName } } } }
      : { data: null },
  );
  await render(<TutorialHost tabs={['Home']} onNavigate={jest.fn()}><Text>tabs</Text></TutorialHost>);
  await waitFor(() => expect(useTutorialStore.getState().payload?.coach?.display_name).toBeTruthy());
  return welcomeLine();
}

it.each([
  ['the address (Google sign-up with no name)', 'coach.sam@example.org'],
  ['an Apple private relay address', 'x7k2q9@privaterelay.example.org'],
])("B1: a coach saved as %s: the tour's first line names no address", async (_l, saved) => {
  const line = await tourFor(saved);
  expect(line.startsWith('Welcome, Ana. I am Roman.')).toBe(true);
  expect(line).not.toMatch(/@/);
  expect(line).toContain('I work with your coach to help you');
});

it("control: a coach with a real saved name keeps the coach's name in the tour's first line", async () => {
  const line = await tourFor('Sam Carter');
  expect(line).toContain('I work with Sam Carter to help you');
});
