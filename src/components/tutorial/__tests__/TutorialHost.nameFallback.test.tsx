/**
 * NAME-FALLBACK-M (t4, t6): the client tutorial greets with the client's first name ("Welcome, Sam."), and with its
 * own no-name words ("Welcome.") when the saved name is the address a Google or Apple sign-up with no name leaves.
 * The host hands the first name to the tour store; this checks what it hands over.
 */
import React from 'react';
import { Text } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { clientTutorial: true, consultationOnboarding: false } }));
let mockUser: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(() => new Promise(() => undefined)) } }));
jest.mock('../../../macros/macroDisplayStore', () => ({ reportMacroDisplay: jest.fn() }));
jest.mock('../TutorialOverlay', () => ({ __esModule: true, default: () => null }));
const mockHydrate = jest.fn(async () => undefined);
jest.mock('../../../tutorial/tutorialStore', () => ({
  attachTutorialSignals: () => () => undefined,
  hydrateTutorial: (...args: unknown[]) => mockHydrate(...(args as [])),
  setTutorialLiveMacros: jest.fn(),
  setTutorialPayload: jest.fn(),
  startClientTutorial: jest.fn(),
  useTutorialStore: Object.assign(
    (pick: (s: unknown) => unknown) => pick({ hydrated: false, userId: null, tutorial: { status: 'not_started' }, payload: null }),
    { getState: () => ({}) },
  ),
}));

import TutorialHost from '../TutorialHost';
import { TUTORIAL_STEPS, type CopyContext } from '../../../tutorial/tutorialSteps';

/** The tour's first words (step 1, Welcome), up to Roman's name. */
const welcomeLine = (firstName: string | null) => {
  const gate = TUTORIAL_STEPS[0].gates[0] as unknown as { line: (c: CopyContext) => string };
  const c = { firstName, coachName: 'Coach', program: null, macros: null, spaces: [], platform: 'ios' } as CopyContext;
  return gate.line(c).split(' I am Roman')[0];
};

const ADDRESS = 'client.ana@example.org';
async function firstNameHandedOver(user: Record<string, unknown>) {
  mockUser = { id: 'u1', role: 'student', email: ADDRESS, ...user };
  mockHydrate.mockClear();
  await render(<TutorialHost tabs={['Home']} onNavigate={jest.fn()}><Text>tabs</Text></TutorialHost>);
  await waitFor(() => expect(mockHydrate).toHaveBeenCalled());
  return (mockHydrate.mock.calls[0] as unknown[])[1];
}

it.each([
  ['the address (Google or Apple sign-up with no name)', { name: ADDRESS }],
  ['an Apple private relay address', { name: 'x7k2q9@privaterelay.example.org', email: 'x7k2q9@privaterelay.example.org' }],
  ['the part before the @ the server saved from the address', { name: 'client.ana' }],
])('t4: a saved name that is %s hands over no first name, so the tour says "Welcome."', async (_l, user) => {
  const first = await firstNameHandedOver(user);
  expect(first).toBeNull();
  expect(welcomeLine(first as string | null)).toBe('Welcome.');
});

it.each([
  ['a saved name', { name: 'Ana Silva' }],
  ['a first name on the phone', { firstName: 'Ana', name: 'Ana Silva' }],
])('t6: %s hands over the first name', async (_l, user) => {
  const first = await firstNameHandedOver(user);
  expect(first).toBe('Ana');
  expect(welcomeLine(first as string | null)).toBe('Welcome, Ana.');
});
