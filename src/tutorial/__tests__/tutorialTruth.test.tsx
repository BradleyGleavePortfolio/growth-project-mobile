/**
 * FW-ONB-128 B2 (ONB-TOUR-131): Roman's tour says only what is true for the
 * client in front of it.
 *  - No coach linked: Roman names no coach, and beat six is the Roman beat
 *    instead of "message your coach" (TOUR-133, decision 28).
 *  - The closing line repeats only what this tour really did.
 *  - Settings says one thing in every state: "Show the tips again" (#203-E165).
 *  - TutorialHost hands the store `user.coach_id`, the same signal Home uses
 *    for its Message your coach row.
 */
import React from 'react';
import { View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return {
    ...actual,
    featureFlags: {
      ...actual.featureFlags,
      clientTutorial: true,
      communityTab: true,
      clientCalendar: true,
      romanChat: true,
      consultationOnboarding: false,
    },
  };
});
let mockUser: { id: string; firstName?: string; coach_id?: string } | null = null;
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
jest.mock('../../hooks/useWearableConnections', () => ({
  useWearableConnections: () => ({ data: undefined }),
}));
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: null })) },
}));
jest.mock('../../components/tutorial/TutorialOverlay', () => () => null);
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ getParent: () => ({ navigate: mockNavigate }) }),
}));
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: {
    success: () => Promise.resolve(),
    selection: () => Promise.resolve(),
    warning: () => Promise.resolve(),
  },
}));

import { messageCoachLabel } from '../../components/home/HomeHeaderActions';
import TutorialHost from '../../components/tutorial/TutorialHost';
import ClientTutorialSetting from '../../screens/client/settings/ClientTutorialSetting';
import {
  currentStep,
  initialTutorialState,
  tutorialReducer,
  type MachineEnv,
  type TutorialAction,
} from '../tutorialMachine';
import { ROMAN_BEAT_COACHLESS_LINE, TUTORIAL_STEPS, type CopyContext } from '../tutorialSteps';
import {
  __resetTutorialStoreForTests,
  buildCopyContext,
  dispatchTutorial,
  hydrateTutorial,
  setTutorialRoute,
  startClientTutorial,
  useTutorialStore,
} from '../tutorialStore';
import type { TutorialState, TutorialStepId } from '../types';

type Move = TutorialAction | { route: string[] };

const env = (over: Partial<MachineEnv> = {}): MachineEnv => ({
  hasProgram: false,
  hasMacros: true,
  romanAvailable: true,
  currentPath: ['Home', 'HomeMain'],
  now: '2026-10-08T16:00:00.000Z',
  ...over,
});

function run(moves: Move[], over: Partial<MachineEnv> = {}): TutorialState {
  let e = env(over);
  let s = initialTutorialState();
  for (const m of moves) {
    if ('route' in m) {
      e = { ...e, currentPath: m.route };
      s = tutorialReducer(s, { type: 'ROUTE' }, e);
    } else {
      s = tutorialReducer(s, m, e);
    }
  }
  return s;
}

/** A client with numbers but no plan, standing on Home, takes the tour (66). */
const TO_BEAT_SIX: Move[] = [
  { type: 'START' },
  { type: 'ACK' }, // welcome; plan and first exercise are pending
  { route: ['Log'] },
  { type: 'SIGNAL', signal: 'meal_logged' },
  { route: ['Home', 'HomeMain'] },
  { type: 'SIGNAL', signal: 'macro_card_opened' },
];
const TO_COMPLETE: Move[] = [...TO_BEAT_SIX, { type: 'ACK' }];

const BASE: CopyContext = {
  firstName: 'Maya',
  coachName: 'Bradley',
  program: { id: 'p1', name: 'Foundations', days_per_week: 3, weeks: 4, why: [] },
  macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 },
  spaces: [],
  platform: 'ios',
};
const COACHLESS: CopyContext = { ...BASE, coachName: 'your coach', program: null, coachLinked: false };
const lineOf = (id: TutorialStepId, c: CopyContext): string =>
  TUTORIAL_STEPS.find((s) => s.id === id)!.gates[0].line(c);

describe('no coach linked: beat six is Roman, never a lock', () => {
  it('records the coach beat as unavailable, shows the Roman beat, and reaches the completion', () => {
    const six = run(TO_BEAT_SIX, { coachLinked: false });
    expect(currentStep(six)?.id).toBe('roman');
    expect(six.outcomes.first_message).toBe('unavailable');
    const s = run(TO_COMPLETE, { coachLinked: false });
    expect(currentStep(s)?.id).toBe('complete');
    expect(s.outcomes).toMatchObject({ plan: 'pending', first_exercise: 'pending', macros: 'done', first_meal: 'done', roman: 'done' });
  });

  it('m#651: a client with no coach is told Roman opens once they join a coach; a coached client keeps today\'s beat six', () => {
    expect(lineOf('roman', COACHLESS)).toBe(ROMAN_BEAT_COACHLESS_LINE);
    expect(ROMAN_BEAT_COACHLESS_LINE).toMatch(/open once you join a coach/);
    expect(ROMAN_BEAT_COACHLESS_LINE).not.toMatch(/ask me|at any time|your coach|!/i);
    const coached = run(TO_BEAT_SIX, { coachLinked: true });
    expect(currentStep(coached)?.id).toBe('first_message');
    expect(lineOf('first_message', { ...BASE, coachLinked: true })).toBe(
      'This is where you talk with Bradley directly. A real person, not me. Tap Message Bradley.',
    );
  });

  // WALK-MENDS-M, 6: the word is the one on Home's button (HomeHeaderActions), whatever the phone knows of the coach.
  it.each([
    ['Sam Carter', 'Message Sam'],
    ['sam.carter@example.com', 'Message your coach'],
    [null, 'Message your coach'],
  ])('a coach saved as %s: the tour names the button as Home does, "%s"', (saved, button) => {
    __resetTutorialStoreForTests();
    if (saved) useTutorialStore.setState({ payload: { coach: { id: 'c1', display_name: saved } } as never });
    expect(messageCoachLabel(saved)).toBe(button);
    expect(lineOf('first_message', buildCopyContext(useTutorialStore.getState()))).toMatch(new RegExp(` A real person, not me\\. Tap ${button}\\.$`));
  });

  it('treats an env without coachLinked as no coach', () => {
    expect(currentStep(run(TO_BEAT_SIX))?.id).toBe('roman');
  });

  it('with a coach linked the same client is shown the coach beat, and Roman is skipped', () => {
    const s = run(TO_BEAT_SIX, { coachLinked: true });
    expect(currentStep(s)?.id).toBe('first_message');
    const after = run([...TO_BEAT_SIX, { type: 'DEFER' }], { coachLinked: true });
    expect(after.outcomes.roman).toBe('unavailable');
    expect(currentStep(after)?.id).toBe('complete');
  });
});

describe('the welcome line', () => {
  it('names the coach only when one is linked', () => {
    expect(lineOf('welcome', { ...BASE, coachLinked: true })).toBe(
      'Welcome, Maya. I am Roman. I work with Bradley to help you get the most from your plan. This takes about two minutes. I will show you where everything lives.',
    );
    expect(lineOf('welcome', COACHLESS)).toBe(
      'Welcome, Maya. I am Roman. I am here to help you get the most from your training. This takes about two minutes. I will show you where everything lives.',
    );
    expect(lineOf('welcome', { ...COACHLESS, firstName: null })).toMatch(/^Welcome\. I am Roman\. /);
    expect(lineOf('welcome', COACHLESS)).not.toMatch(/coach|work with/i);
  });

  it('speaks of a plan only when there is one', () => {
    const line = lineOf('welcome', { ...BASE, coachLinked: true, program: null });
    expect(line).toContain('I work with Bradley to help you get the most from your training.');
    expect(line).not.toContain('your plan');
  });
});

type CloseCase = [name: string, outcomes: CopyContext['outcomes'], firstName: string | null, expected: string];
const CLOSE_CASES: CloseCase[] = [
  [
    'plan, numbers and message',
    { plan: 'done', macros: 'done', first_message: 'done' },
    'Maya',
    `That is everything, Maya. Your plan is set, your numbers are set, and Bradley has your message.`,
  ],
  [
    'no coach to message',
    { plan: 'done', macros: 'done', first_message: 'unavailable' },
    'Maya',
    `That is everything, Maya. Your plan is set and your numbers are set.`,
  ],
  [
    'no plan yet',
    { plan: 'pending', macros: 'done', first_message: 'done' },
    'Maya',
    `That is everything, Maya. Your numbers are set and Bradley has your message.`,
  ],
  [
    'nothing set and nothing sent',
    { plan: 'pending', macros: 'pending', first_message: 'unavailable' },
    null,
    `That is everything.`,
  ],
];

describe('the closing line repeats only what this tour did', () => {
  it.each(CLOSE_CASES)('%s', (_name, outcomes, firstName, expected) => {
    expect(lineOf('complete', { ...BASE, coachLinked: true, firstName, outcomes })).toBe(expected);
  });

  it('a coachless client with numbers hears only that the numbers are set', () => {
    const outcomes = run(TO_COMPLETE, { coachLinked: false }).outcomes;
    expect(lineOf('complete', { ...COACHLESS, outcomes })).toBe(
      `That is everything, Maya. Your numbers are set.`,
    );
  });

  it('every variant keeps the voice rules', () => {
    const variants = [
      lineOf('welcome', COACHLESS),
      lineOf('welcome', { ...BASE, coachLinked: true, program: null }),
      lineOf('roman', COACHLESS),
      lineOf('complete', { ...COACHLESS, outcomes: { macros: 'done' } }),
      lineOf('complete', { ...COACHLESS, firstName: null, outcomes: {} }),
      lineOf('complete', { ...BASE, coachName: 'your coach', outcomes: { first_message: 'done' } }),
    ];
    for (const l of variants) {
      expect(l).not.toMatch(/!|\u2014|undefined|null|\$\{/);
      expect(l).not.toMatch(/\b\w+'(t|ll|re|ve|d|m)\b/i);
      expect(l).toMatch(/\.$/);
    }
    expect(variants[5]).toContain('Your coach has your message.');
  });
});

describe('the store and TutorialHost carry the coach link', () => {
  beforeEach(async () => {
    __resetTutorialStoreForTests();
    await AsyncStorage.clear();
    mockUser = null;
    mockNavigate.mockClear();
  });

  it('a client without a coach meets Roman at beat six and no coach done line', async () => {
    await hydrateTutorial('u1', 'Maya');
    setTutorialRoute(['Home', 'HomeMain']);
    startClientTutorial({ macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 } });
    expect(buildCopyContext(useTutorialStore.getState(), 'full').coachLinked).toBe(false);
    dispatchTutorial({ type: 'ACK' });
    setTutorialRoute(['Log']);
    dispatchTutorial({ type: 'SIGNAL', signal: 'meal_logged' });
    setTutorialRoute(['Home', 'HomeMain']);
    dispatchTutorial({ type: 'SIGNAL', signal: 'macro_card_opened' });
    expect(currentStep(useTutorialStore.getState().tutorial)?.id).toBe('roman');
    dispatchTutorial({ type: 'ACK' });
    const s = useTutorialStore.getState();
    expect(currentStep(s.tutorial)?.id).toBe('complete');
    expect(lineOf('complete', buildCopyContext(s, 'full'))).toBe('That is everything, Maya. Your numbers are set.');
  });

  it('TutorialHost passes user.coach_id to the store, and a later link updates it', async () => {
    mockUser = { id: 'u1', firstName: 'Maya' };
    const host = () => (
      <TutorialHost tabs={[]} onNavigate={jest.fn()}>
        <View />
      </TutorialHost>
    );
    const view = await render(host());
    await waitFor(() => expect(useTutorialStore.getState().hydrated).toBe(true));
    expect(useTutorialStore.getState().coachLinked).toBe(false);
    mockUser = { id: 'u1', firstName: 'Maya', coach_id: 'coach-1' };
    await view.rerender(host());
    await waitFor(() => expect(useTutorialStore.getState().coachLinked).toBe(true));
    expect(buildCopyContext(useTutorialStore.getState(), 'full').coachLinked).toBe(true);
  });
});

describe('Settings > Tutorial', () => {
  beforeEach(async () => {
    __resetTutorialStoreForTests();
    await AsyncStorage.clear();
    mockNavigate.mockClear();
  });

  it('says "Show the tips again" before, during and after the tour, and a tap always starts it from the first card', async () => {
    await hydrateTutorial('u1', 'Maya');
    await render(<ClientTutorialSetting />);
    const row = () => screen.getByLabelText('Show the tips again');
    expect(row().props.accessibilityHint).toBe('Roman shows you what each page is for');
    await fireEvent.press(row());
    expect(mockNavigate).toHaveBeenCalledWith('Home', { screen: 'HomeMain', pop: true });
    expect(useTutorialStore.getState().tutorial.status).toBe('active');
    await act(async () => dispatchTutorial({ type: 'ACK' }));
    expect(currentStep(useTutorialStore.getState().tutorial)?.id).not.toBe('welcome');
    expect(useTutorialStore.getState().notice).not.toBeNull(); // "no plan yet" is on the card
    await fireEvent.press(row()); // never dead
    expect(currentStep(useTutorialStore.getState().tutorial)?.id).toBe('welcome');
    expect(useTutorialStore.getState().notice).toBeNull();
    await act(async () => {
      dispatchTutorial({ type: 'ACK' });
      setTutorialRoute(['Log']);
      dispatchTutorial({ type: 'SIGNAL', signal: 'meal_logged' }); // no numbers yet: targets pending
      dispatchTutorial({ type: 'ACK' }); // Roman beat (no coach)
      dispatchTutorial({ type: 'ACK' }); // completion
    });
    expect(useTutorialStore.getState().tutorial.status).toBe('completed');
    expect(row()).toBeTruthy();
  });
});
