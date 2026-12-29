import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { darkTokens, lightTokens } from '../../../theme/tokens';

const mockBack = jest.fn(), mockUpdate = jest.fn(), mockPatch = jest.fn(), mockInvalidate = jest.fn();
let mockColors = lightTokens;
let mockUser: import('../../../hooks/useCurrentUser').CurrentUser | null = { id: 'client', email: 'client@example.test', profile: {} };
jest.mock('../../../components/HapticPressable', () => {
  const React = require('react'), { View } = require('react-native');
  return { __esModule: true, default: ({ intent, ...props }: import('../../../components/HapticPressable').HapticPressableProps) =>
    React.createElement(View, { ...props, onPress: props.disabled ? undefined : props.onPress,
      accessibilityState: { ...props.accessibilityState, disabled: props.disabled } }) };
});
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: mockBack }) }));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ semanticColors: mockColors }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../services/api', () => ({ profileApi: { update: (...args: unknown[]) => mockUpdate(...args) } }));
const mockState = jest.fn();
jest.mock('../../../api/consultationApi', () => ({ consultationApi: { getState: () => mockState() } }));
jest.mock('../../../lib/userCache', () => ({
  patchUserCache: (...args: unknown[]) => mockPatch(...args),
  onUserCacheChange: () => () => undefined,
  readUserCacheSync: () => ({ id: 'client' }), readUserCache: async () => ({ id: 'client' }), // the same person is signed in throughout
}));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: (...args: unknown[]) => mockInvalidate(...args) } }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { warning: jest.fn(), success: jest.fn(), error: jest.fn() },
}));
import EditProfileScreen from '../EditProfileScreen';
import { ALL_THREE, NEVER_ASKED, NO_EQUIPMENT, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';

beforeEach(() => {
  jest.clearAllMocks(); mockColors = lightTokens; mockUpdate.mockResolvedValue({}); mockState.mockResolvedValue(null);
  mockUser = { id: 'client', email: 'client@example.test', profile: {} };
});

it.each([lightTokens, darkTokens])('uses semantic colors, readable units and one primary action', async (palette) => {
  mockColors = palette; await render(<EditProfileScreen />);
  for (const heading of ['About you', 'Body', 'Goal']) expect(screen.getByRole('header', { name: heading })).toBeTruthy();
  expect(screen.queryByText(/nothing leaves the app|Your coach sees|no caloric target/)).toBeNull();
  expect(screen.getByText('As many calories as you burn')).toBeTruthy();
  expect(StyleSheet.flatten(screen.getByLabelText('Save profile').props.style).backgroundColor).toBe(lightTokens.accent);
  expect(StyleSheet.flatten(screen.getByLabelText('Back').props.style).height).toBeGreaterThanOrEqual(44);
  for (const label of ['Date of birth', 'Current weight in pounds', 'Height, feet', 'Height, inches', 'Target weight in pounds']) {
    const style = StyleSheet.flatten(screen.getByLabelText(label).props.style);
    expect(style.color).toBe(palette.textPrimary);
    expect(style.backgroundColor).toBeUndefined();
  }
  expect(screen.getAllByText('lbs')).toHaveLength(2); expect(screen.queryByText('cm')).toBeNull();
});

it('keeps all eleven fields and every choice reachable, then saves the same payload and returns', async () => {
  await render(<EditProfileScreen />);
  const groups = [
    ['Female', 'Male'], ['Omnivore', 'Vegetarian', 'Vegan', 'Pescatarian', 'Keto', 'Paleo', 'Mediterranean', 'Other'],
    ['Sedentary', 'Lightly active', 'Moderately active', 'Active', 'Very active'],
    ['Lose weight', 'Maintain', 'Build muscle'],
    ['A gym', 'A gym, now and then', 'Home setup', 'Bodyweight only'],
    ['1', '2', '3', '4', '5', '6', '7'],
  ];
  for (const group of groups) for (const label of group) {
    const buttons = screen.getAllByLabelText(label), button = buttons[buttons.length - 1];
    await fireEvent.press(button); expect(button.props.accessibilityState.selected).toBe(true);
  }
  for (const label of ['None', 'Nut Allergy', 'Peanut Allergy', 'Shellfish Allergy', 'Egg Allergy', 'Dairy Allergy',
    'Soy', 'Sesame', 'Fish', 'Gluten-Free', 'Vegetarian', 'Vegan', 'Pescatarian', 'No Pork', 'No Beef', 'No Fish', 'No Spicy']) {
    const button = screen.getAllByLabelText(label)[0]; await fireEvent.press(button);
    expect(button.props.accessibilityState.selected).toBe(true);
  }
  await fireEvent.press(screen.getByLabelText('None')); await fireEvent.press(screen.getByLabelText('Female'));
  for (const [label, value] of [['Date of birth', '04/15/1992'], ['Current weight in pounds', '180'],
    ['Height, feet', '5'], ['Height, inches', '10'], ['Target weight in pounds', '165']]) await fireEvent.changeText(screen.getByLabelText(label), value);
  await act(async () => fireEvent.press(screen.getByLabelText('Save profile')));
  expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
    sex: 'female', dob: '1992-04-15', current_weight: 180, height_cm: 177.8, target_weight: 165,
    diet_type: 'other', activity_level: 'very_active', primary_goal: 'gain',
    gym_membership: 'no_gym', workout_days_per_week: 7, diet_restrictions: ['None'],
    calorie_target: expect.any(Number), protein_target: expect.any(Number),
  }));
  expect(mockPatch).toHaveBeenCalled(); expect(mockBack).toHaveBeenCalledTimes(1);
});

it.each([
  ['Height, feet', '2', 'Enter a height between 3 ft 0 in and 8 ft 2 in.'],
  ['Current weight in pounds', '40', 'Enter a current weight between 60 and 700 lbs.'],
  ['Target weight in pounds', '40', 'Enter a weight between 50 and 700 lbs.'],
  ['Date of birth', 'not-a-date', 'Enter a real date as month, day, year, for example 04/15/1992.'],
])('puts specific validation beside %s and does not save', async (label, value, message) => {
  await render(<EditProfileScreen />); await fireEvent.changeText(screen.getByLabelText(label), value);
  await act(async () => fireEvent.press(screen.getByLabelText('Save profile')));
  expect(screen.getByText(message)).toBeTruthy(); expect(mockUpdate).not.toHaveBeenCalled();
  const field = screen.getByText(message).parent; // the reason stands in the field of its own box
  expect(within(field as ReturnType<typeof screen.getByText>).getByLabelText(label)).toBeTruthy();
});

it('Back cancels without saving and a failed save remains on the form with recovery copy', async () => {
  await render(<EditProfileScreen />); await fireEvent.press(screen.getByLabelText('Back'));
  expect(mockBack).toHaveBeenCalledTimes(1); expect(mockUpdate).not.toHaveBeenCalled(); mockBack.mockClear();
  mockUpdate.mockRejectedValue({}); const alert = jest.spyOn(Alert, 'alert');
  await fireEvent.press(screen.getByLabelText('Female'));
  await act(async () => fireEvent.press(screen.getByLabelText('Save profile')));
  await waitFor(() => expect(alert).toHaveBeenCalledWith("Couldn't save", 'Profile changes were not saved. Check the connection and try again.'));
  expect(mockBack).not.toHaveBeenCalled(); expect(screen.getByLabelText('Save profile')).toBeEnabled();
  alert.mockRestore();
});

it.each([null, 'coach'])('never promises sharing or a plan with coach state %s', async (coach) => {
  mockUser = coach ? { id: 'client', email: 'client@example.test', coach_id: coach, profile: { height_cm: 178, current_weight: 180 } } : null;
  await render(<EditProfileScreen />);
  expect(screen.getByText('Update the details used for daily targets and training preferences.')).toBeTruthy();
  expect(screen.queryByText(/coach sees|Coaches will|nothing leaves|your plan can prescribe|hides anything/)).toBeNull();
  expect(['Height, feet', 'Height, inches'].map((label) => screen.getByLabelText(label).props.value)).toEqual(coach ? ['5', '10'] : ['', '']);
  expect(screen.getByLabelText('Current weight in pounds').props.value).toBe(coach ? '180' : '');
});

it('shows saving state, prevents another save tap, then returns after success', async () => {
  let finish: () => void = () => {};
  mockUpdate.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
  await render(<EditProfileScreen />); await fireEvent.press(screen.getByLabelText('Female'));
  await fireEvent.press(screen.getByLabelText('Save profile')); await act(async () => {});
  expect(screen.getByLabelText('Save profile')).toBeBusy();
  expect(screen.getByLabelText('Save profile')).toBeDisabled();
  await fireEvent.press(screen.getByLabelText('Save profile')); await act(async () => {});
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  await act(async () => finish()); expect(mockBack).toHaveBeenCalledTimes(1);
});

it('prefills saved details when the user cache finishes loading after mount', async () => {
  mockUser = null; const view = await render(<EditProfileScreen />);
  mockUser = { id: 'client', email: 'client@example.test', profile: {
    sex: 'female', dob: '1992-04-15', height_cm: 178, current_weight: 180, target_weight: 165,
    activity_level: 'moderate', primary_goal: 'maintain', diet_type: 'omnivore',
    diet_restrictions: ['None'], workout_days_per_week: 3, gym_membership: 'home_gym',
  } };
  await view.rerender(<EditProfileScreen />);
  expect(['Height, feet', 'Height, inches', 'Date of birth'].map((label) => screen.getByLabelText(label).props.value)).toEqual(['5', '10', '04/15/1992']);
  expect(screen.getByText('Save')).toBeTruthy();
});

it('reads the recipe lists again after saving allergies, so newly hidden recipes leave them (ALLERGY-M-130)', async () => {
  await render(<EditProfileScreen />);
  await fireEvent.press(screen.getByLabelText('Nut Allergy'));
  await act(async () => fireEvent.press(screen.getByLabelText('Save profile')));
  expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ diet_restrictions: ['Nut Allergy'] }));
  for (const queryKey of [['recipes'], ['recipe'], ['prep-guide']]) expect(mockInvalidate).toHaveBeenCalledWith({ queryKey });
  mockInvalidate.mockClear();
  mockUpdate.mockRejectedValueOnce(new Error('offline'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await act(async () => fireEvent.press(screen.getByLabelText('Save profile')));
  expect(mockInvalidate).not.toHaveBeenCalled();
  alert.mockRestore();
});

it('asks for the numbers of the day again once the profile is saved, and not before (growth-project-backend#1410)', async () => {
  let finish: () => void = () => {};
  mockUpdate.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
  await render(<EditProfileScreen />);
  await fireEvent.press(screen.getByLabelText('Build muscle'));
  await fireEvent.press(screen.getByLabelText('Save profile')); await act(async () => {});
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  expect(mockInvalidate).not.toHaveBeenCalled();
  await act(async () => finish());
  expect(mockInvalidate.mock.calls).toEqual([[{ queryKey: ['macros', 'me'] }]]);
});

it('offers Soy and Sesame and keeps every saved answer when one is added (ALLERGY-CHOICES-131)', async () => {
  // A chip answer, a consultation answer and the new Sesame chip, all saved earlier.
  mockUser = { id: 'client', email: 'client@example.test', profile: { diet_restrictions: ['Nut Allergy', 'nuts', 'Sesame'] } };
  await render(<EditProfileScreen />);
  expect(screen.getByLabelText('Sesame').props.accessibilityState.selected).toBe(true);
  expect(screen.getByLabelText('Nut Allergy').props.accessibilityState.selected).toBe(true);
  expect(screen.getByLabelText('Soy').props.accessibilityState.selected).toBe(false);
  await fireEvent.press(screen.getByLabelText('Soy'));
  await act(async () => fireEvent.press(screen.getByLabelText('Save profile')));
  expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ diet_restrictions: ['Nut Allergy', 'nuts', 'Sesame', 'Soy'] }));
  for (const queryKey of [['recipes'], ['recipe'], ['prep-guide']]) expect(mockInvalidate).toHaveBeenCalledWith({ queryKey });
});

it('shows a Fish answer saved from the Recipes sheet and lets the client remove it', async () => {
  mockUser = { id: 'client', email: 'client@example.test', profile: { diet_restrictions: ['Fish', 'No Fish'] } };
  await render(<EditProfileScreen />);
  expect(screen.getByLabelText('Fish').props.accessibilityState.selected).toBe(true);
  expect(screen.getByLabelText('No Fish').props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByLabelText('Fish'));
  await act(async () => fireEvent.press(screen.getByLabelText('Save profile')));
  expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ diet_restrictions: ['No Fish'] }));
});

describe('the answers of today\'s sign-up (PROFILE-NOTICE-M)', () => {
  const GOALS = ['Lose weight', 'Maintain', 'Build muscle'];
  const PLACES = ['A gym', 'A gym, now and then', 'Home setup', 'Bodyweight only'];
  const chosen = (labels: string[]) => labels.filter((l) => screen.getByLabelText(l).props.accessibilityState.selected);
  const open = async (row: object) => {
    mockUser = { id: 'client', email: 'client@example.test', profile: row };
    await render(<EditProfileScreen />);
  };
  const save = async () => {
    await act(async () => fireEvent.press(screen.getByLabelText('Save profile')));
    return mockUpdate.mock.calls[0][0] as Record<string, unknown>;
  };

  it('eats everything, trains at home, trains for an event: None and Home setup picked, no goal, nothing left to fill in', async () => {
    await open({ ...SIGNED_UP, ...ALL_THREE });
    expect(chosen(['None', 'Nut Allergy', 'Dairy Allergy'])).toEqual(['None']);
    expect(chosen(PLACES)).toEqual(['Home setup']);
    expect(chosen(GOALS)).toEqual([]);
    expect(screen.getByText('Save')).toBeTruthy();
    expect(screen.queryByText('Save progress')).toBeNull();
  });

  it('saved without a change: no goal, no targets and no empty allergy list go out', async () => {
    await open({ ...SIGNED_UP, ...ALL_THREE });
    // The server has "Nothing" already. Sending the empty list back could empty one filled on another phone since.
    expect(await save()).toEqual({
      sex: 'female', dob: '1992-04-15', target_weight: 165, current_weight: 172, height_cm: 178, activity_level: 'moderate',
      diet_type: 'omnivore', workout_days_per_week: 3, gym_membership: 'home_gym',
    });
  });

  it('an allergy added to "Nothing" takes its place, and only the allergy is sent', async () => {
    await open({ ...SIGNED_UP, ...ALL_THREE });
    await fireEvent.press(screen.getByLabelText('Nut Allergy'));
    expect(chosen(['None', 'Nut Allergy'])).toEqual(['Nut Allergy']);
    expect(await save()).toMatchObject({ diet_restrictions: ['Nut Allergy'] });
  });

  it('restrictions edited and cleared here are sent as an empty list', async () => {
    await open(SIGNED_UP);
    await fireEvent.press(screen.getByLabelText('None'));
    await fireEvent.press(screen.getByLabelText('None'));
    expect(await save()).toMatchObject({ diet_restrictions: [] });
  });

  it('"none" answered here earlier, on any account, stays an answer, and a save that leaves it alone does not send it', async () => {
    await open({ ...NEVER_ASKED, diet_restrictions: [] });
    expect(chosen(['None', 'Nut Allergy'])).toEqual(['None']);
    expect(screen.getByText('Save')).toBeTruthy();
    expect(await save()).not.toHaveProperty('diet_restrictions');
  });

  it('a goal picked here is sent', async () => {
    await open({ ...SIGNED_UP, ...ALL_THREE });
    await fireEvent.press(screen.getByLabelText('Build muscle'));
    expect(await save()).toMatchObject({ primary_goal: 'gain', calorie_target: expect.any(Number) });
  });

  it('no equipment shows Bodyweight only', async () => {
    await open({ ...SIGNED_UP, ...NO_EQUIPMENT });
    expect(chosen(PLACES)).toEqual(['Bodyweight only']);
  });

  it('a client who took the gym back: nothing left to fill in, no place made up, none sent', async () => {
    await open({ ...SIGNED_UP, has_gym_membership: false });
    expect(chosen(PLACES)).toEqual([]);
    expect(screen.getByText('Save')).toBeTruthy();
    expect(await save()).not.toHaveProperty('gym_membership');
  });

  it('an old account nobody asked about allergies: still open here, and a save never answers for the client', async () => {
    await open(NEVER_ASKED);
    expect(chosen(['None'])).toEqual([]);
    expect(screen.getByText('Save progress')).toBeTruthy();
    expect(await save()).not.toHaveProperty('diet_restrictions');
  });
});

/**
 * SMALL-TRUTHS-M, 1. Only the server makes a client's number, and it knows three goals: growth-project-backend
 * src/profile/profile.service.ts:312-326 (GOAL_FROM_LEGACY), src/macros/macro-calculator.ts:50-55 (-500, +300, 0).
 */
describe('Primary goal says what the server does with it (SMALL-TRUTHS-M)', () => {
  const LESS = 500, MORE = 300;
  const ROWS = [
    ['Lose weight', `Up to ${LESS} calories a day less than you burn`, 'lose_moderate'],
    ['Maintain', 'As many calories as you burn', 'maintain'],
    ['Build muscle', `Up to ${MORE} calories a day more than you burn`, 'gain'],
  ] as const;
  const picked = () => ROWS.map(([label]) => label).filter((label) => screen.getByLabelText(label).props.accessibilityState.selected);
  const open = async (goal: object) => {
    mockUser = { id: 'client', email: 'client@example.test', profile: { ...SIGNED_UP, ...goal } };
    await render(<EditProfileScreen />);
  };
  const saved = async () => {
    await act(async () => fireEvent.press(screen.getByLabelText('Save profile')));
    return mockUpdate.mock.calls[0][0] as Record<string, unknown>;
  };

  it('three rows, each with the number of the server and no other', async () => {
    await open({});
    for (const [label, words] of ROWS) expect([screen.getByLabelText(label), screen.getByText(words)]).toHaveLength(2);
    expect(screen.queryByText(/kcal|Aggressive|Lose weight fast|Lose weight steady|Gain mass|Mobility/)).toBeNull();
  });
  /** SMALL-TRUTHS-3-M, 1. The server takes nothing off and adds nothing for a client whose calories it holds (engine.ts, caloriesHeld). */
  it.each<[string, object, () => unknown, readonly boolean[]]>([
    ['a yes on the safety page', {}, async () => ({ answers: { P7: 'yes' } }), [false, true, false]],
    ['a client under 18', { dob: `${new Date().getUTCFullYear() - 16}-01-01` }, async () => ({ answers: {} }), [false, true, true]],
    ['the safety answers cannot be read', {}, async () => { throw new Error('offline'); }, [false, true, false]],
    ['no yes on the safety page', {}, async () => ({ answers: { P7: 'no' } }), [true, true, true]],
  ])('%s: the goals stand there, and a number only where it is true', async (_name, more, state, there) => {
    mockState.mockImplementation(state);
    await open(more);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(ROWS.map(([label, words]) => [!!screen.getByLabelText(label), screen.queryByText(words) !== null])).toEqual(there.map((has) => [true, has]));
  });
  it.each(ROWS)('%s is picked and sent as before', async (label, _words, value) => {
    await open({ goal_type: 'performance' });
    expect(picked()).toEqual([]);
    await fireEvent.press(screen.getByLabelText(label));
    expect(picked()).toEqual([label]);
    expect(await saved()).toMatchObject({ primary_goal: value, calorie_target: expect.any(Number) });
  });
  it.each([
    ['lose_fast', ['Lose weight'], 'lose_moderate'], ['lose_moderate', ['Lose weight'], 'lose_moderate'], ['mobility', ['Maintain'], 'maintain'],
    ['maintain', ['Maintain'], 'maintain'], ['gain_fast', ['Build muscle'], 'gain'], ['gain', ['Build muscle'], 'gain'], ['performance', [], undefined],
  ])('a phone that still holds %s marks the row the server keeps for it, and a save without a touch sends that row', async (goal, rows, value) => {
    await open({ primary_goal: goal });
    expect(picked()).toEqual(rows);
    expect((await saved()).primary_goal).toBe(value);
  });
});
