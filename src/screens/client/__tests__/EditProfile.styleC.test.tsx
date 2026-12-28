/**
 * @jest-environment ./src/__tests__/helpers/profileDateZones.cjs
 *
 * PROFILE-EDIT-C-M: Edit profile in the green "You" family, with feet and inches and a date typed as month, day, year.
 * Each case carries the number of its point in the order. The page, the copy on the phone and the shared parts are the
 * real ones. Where things stand on a phone is in EditProfile.refusedOnPhone.test.tsx.
 */
import React from 'react';
import { AccessibilityInfo, Platform, StyleSheet, TextInput } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

const mockBack = jest.fn(), mockUpdate = jest.fn();
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext({}),
  useNavigation: () => ({ goBack: mockBack }),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) => require('react').createElement(require('react-native').Text, { testID: `icon-${name}` }),
}));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ authApi: { me: jest.fn() }, profileApi: { update: (body: unknown) => mockUpdate(body) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

import EditProfileScreen from '../EditProfileScreen';
import { STATUS_BAR_BONE, StatusBarBand } from '../../../components/StatusBarBand';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { colors, gold, lightTokens, radius } from '../../../theme/tokens';
import { calcBMR, calcMacros, calcTDEE, calculateAge } from '../../../utils/nutrition';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

const setZone = (globalThis as unknown as { setZone: (zone: string) => void }).setZone;
const DAY = 'Date of birth', WEIGHT = 'Current weight in pounds', FEET = 'Height, feet', INCHES = 'Height, inches', TARGET = 'Target weight in pounds';
const NOT_A_DAY = 'Enter a real date as month, day, year, for example 04/15/1992.', NOT_AN_AGE = 'Enter a date of birth for an age between 16 and 110.';
const NOT_A_HEIGHT = 'Enter a height between 3 ft 0 in and 8 ft 2 in.', NOT_INCHES = 'Enter feet, and inches from 0 to 11.';
/** Every answer has a choice or a number of its own on the page. */
const FULL = { ...SIGNED_UP };

type Host = ReturnType<typeof screen.getByText>;
type Drawn = { type: string; props: Record<string, unknown>; children: (Drawn | string)[] | null };
const flat = (node: Host | null) => (StyleSheet.flatten(node?.props.style as never) ?? {}) as Record<string, unknown>;
const hosts = (node: Host): Host[] => (node.children as (Host | string)[]).filter((c): c is Host => typeof c !== 'string');
const above = (node: Host, is: (style: Record<string, unknown>, type: string) => boolean): Host | null => {
  for (let n = node.parent as Host | null; n; n = n.parent as Host | null) if (is(flat(n), String((n as unknown as Drawn).type))) return n;
  return null;
};
const cardOf = (label: string) => above(screen.getByText(label), (s) => s.borderRadius === radius.card && s.backgroundColor === lightTokens.bgSurface);
/** Every text on the page, from the top down. */
const words = (): string[] => {
  const said = (part: Drawn | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
  const walk = (part: Drawn | string): string[] => (typeof part === 'string' ? [] : part.type === 'Text' ? [said(part)] : (part.children ?? []).flatMap(walk));
  const tree = screen.toJSON() as unknown as Drawn | Drawn[];
  return (Array.isArray(tree) ? tree : [tree]).flatMap(walk).filter(Boolean);
};

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const keep = (over: object) => setUserCache({ id: 'client-1', email: 'client@example.test', profile: { ...FULL, ...over } as unknown as CurrentUser['profile'] });
async function open(over: object = {}) {
  await keep(over);
  await render(<EditProfileScreen />);
  await settle();
}
const box = (label: string) => screen.getByLabelText(label).props.value;
const types = (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);
const save = async () => { await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); };
const sent = () => mockUpdate.mock.calls.map(([body]) => body as Record<string, unknown>);
/** The color of the edge at the left of a field, 3 points wide; undefined while it has none. */
const edge = (field: string) => hosts(screen.getByTestId(`edit-${field}`)).map(flat).find((s) => s.position === 'absolute' && s.left === 0 && s.width === 3)?.backgroundColor;
const reasons = () => words().filter((w) => /^Enter /.test(w));

const realOS = Platform.OS;
const answerAs = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
beforeEach(async () => {
  jest.clearAllMocks();
  mockUpdate.mockResolvedValue({});
  await clearUserCache();
  await AsyncStorage.clear();
});
afterEach(() => { answerAs(realOS); setZone('UTC'); });

describe('the page', () => {
  it('1: the green of You from the first frame, also before the saved answers are read, with Back over the page', async () => {
    const phone = (page: React.ReactNode) => <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>{page}<StatusBarBand /></SafeAreaInsetsContext.Provider>;
    const ui = await render(phone(<EditProfileScreen />));
    const deep = lightTokens.surface.masthead;
    expect(flat(screen.getByTestId('you-bar-inset', { includeHiddenElements: true })).backgroundColor).toBe(deep);
    expect(flat(screen.getByTestId('status-bar-band')).backgroundColor).toBe(deep);
    const title = screen.getByRole('header', { name: 'Edit profile' });
    expect([flat(title).color, flat(title.parent as Host).backgroundColor]).toEqual([lightTokens.textOnAccent, deep]);
    expect(flat(screen.getByText('Update the details used for daily targets and training preferences.')).color).toBe(lightTokens.textOnMastheadMuted);
    const back = screen.getByRole('button', { name: 'Back' });
    expect(above(back, (_s, type) => /ScrollView/.test(type))).toBeNull();
    expect(above(title, (_s, type) => /ScrollView/.test(type))).toBeTruthy();
    await fireEvent.press(back);
    expect(mockBack).toHaveBeenCalledTimes(1);
    await ui.rerender(phone(null));
    expect(flat(screen.getByTestId('status-bar-band')).backgroundColor).toBe(STATUS_BAR_BONE);
  });

  it('2: the order and the words stay, under three titles, on white cards: two shared, seven of their own', async () => {
    await open();
    const ORDER = ['Edit profile', 'Update the details used for daily targets and training preferences.', 'About you', 'Sex', 'Date of birth', 'Body',
      'Current weight', 'Height', 'Goal', 'Target weight', 'Activity level', 'Primary goal', 'Allergies and restrictions', 'Diet preference',
      'Workout days per week', 'Equipment access', 'You can revise these any time.', 'Save'];
    expect(words().filter((w) => ORDER.includes(w))).toEqual(ORDER);
    expect(cardOf('Sex')).toBeTruthy();
    expect([cardOf('Date of birth') === cardOf('Sex'), cardOf('Height') === cardOf('Current weight')]).toEqual([true, true]);
    const own = ['Target weight', 'Activity level', 'Primary goal', 'Allergies and restrictions', 'Diet preference', 'Workout days per week', 'Equipment access'];
    expect(new Set(['Sex', 'Height', ...own].map(cardOf)).size).toBe(9);
    for (const label of own.slice(1)) expect([label, flat(screen.getByText(label)).color]).toEqual([label, colors.ink]);
    for (const hint of ['Used with body details to calculate daily calorie targets.', 'Choose a goal for daily calorie targets.',
      'Record allergies and dietary restrictions. Pick None if you have none.', 'Record the equipment available for training.']) {
      expect([hint, flat(screen.getByText(hint)).color]).toEqual([hint, colors.graphite]);
    }
  });

  it('3: a field has a small label, its value and the unit under it; the whole row opens the box, and a forest edge marks it while in use', async () => {
    await open();
    const focused = jest.mocked(TextInput.prototype.focus);
    for (const [field, label, boxes] of [['dob', DAY, [DAY]], ['currentWeight', 'Current weight', [WEIGHT]], ['height', 'Height', [FEET, INCHES]], ['targetWeight', 'Target weight', [TARGET]]] as const) {
      expect([field, flat(screen.getByText(label)).fontSize, Number(flat(screen.getByTestId(`edit-${field}`)).minHeight) >= 60, edge(field)]).toEqual([field, 14, true, undefined]);
      focused.mockClear();
      await fireEvent.press(screen.getByText(label));
      expect(focused.mock.contexts.map((b) => (b as unknown as { props: { accessibilityLabel: string } }).props.accessibilityLabel)).toEqual([boxes[0]]);
      for (const name of boxes) {
        await fireEvent(screen.getByLabelText(name), 'focus');
        expect([name, edge(field)]).toEqual([name, lightTokens.accent]);
      }
      // From one box to its neighbor the new one can be in use before the old one has let go.
      if (boxes.length > 1) { await fireEvent(screen.getByLabelText(boxes[0]), 'blur'); expect(edge(field)).toBe(lightTokens.accent); }
      await fireEvent(screen.getByLabelText(boxes[boxes.length - 1]), 'blur');
      expect(edge(field)).toBeUndefined();
    }
    focused.mockClear();
    await fireEvent.press(screen.getByText('in'));
    expect(focused.mock.contexts.map((b) => (b as unknown as { props: { accessibilityLabel: string } }).props.accessibilityLabel)).toEqual([INCHES]);
    expect(screen.getAllByText('lbs')).toHaveLength(2);
  });

  const WRONG = [
    ['dob', DAY, '02/30/1990', NOT_A_DAY, ['Date of birth', NOT_A_DAY, 'Month, day, year']],
    ['currentWeight', WEIGHT, '40', 'Enter a current weight between 60 and 700 lbs.', ['Current weight', 'lbs', 'Enter a current weight between 60 and 700 lbs.']],
    ['height', INCHES, '14', NOT_INCHES, ['Height', 'ft', 'in', NOT_INCHES]],
    ['targetWeight', TARGET, '40', 'Enter a weight between 50 and 700 lbs.', ['Target weight', 'lbs', 'Enter a weight between 50 and 700 lbs.']],
  ] as const;
  it.each(WRONG)('4: %s refused: a gold edge, the reason in ink right under the value, and it is read out, on both phones', async (field, name, value, reason, inField) => {
    const say = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
    for (const os of ['ios', 'android'] as const) {
      answerAs(os);
      say.mockClear();
      await open();
      await types(name, value); await save();
      expect([edge(field), flat(screen.getByText(reason)).color, screen.getByText(reason).props.accessibilityLiveRegion]).toEqual([gold[500], colors.ink, 'polite']);
      expect(within(screen.getByTestId(`edit-${field}`)).getAllByText(/./).map((t) => t.children.join(''))).toEqual(inField);
      // An iPhone has no live words of its own; Android reads those, and would say it twice.
      expect(say.mock.calls).toEqual(os === 'ios' ? [[reason, { queue: true }]] : []);
      await save(); // the same reason a second time
      expect(say).toHaveBeenCalledTimes(os === 'ios' ? 2 : 0);
      await types(name, '1');
      expect([edge(field), reasons(), mockUpdate.mock.calls.length]).toEqual([undefined, [], 0]);
      await screen.unmount();
    }
  });

  /** The drawn ring in a row: its color, and whether the dot stands in it. */
  const ring = (label: string) => {
    const find = (node: Host): Host | undefined => (flat(node).width === 22 && flat(node).height === 22 ? node : hosts(node).map(find).find(Boolean));
    const found = find(screen.getByLabelText(label));
    return found ? [flat(found).borderColor, hosts(found).length] : null;
  };
  it('5: Sex, Activity level, Primary goal and Equipment access are rows with the drawn ring', async () => {
    await open();
    const ROWS: Record<string, string[]> = {
      Female: ['Male'], 'Moderately active': ['Sedentary', 'Lightly active', 'Active', 'Very active'], 'Lose weight': ['Maintain', 'Build muscle'],
      'A gym': ['A gym, now and then', 'Home setup', 'Bodyweight only'],
    };
    for (const [chosen, others] of Object.entries(ROWS)) {
      expect([chosen, ring(chosen)]).toEqual([chosen, [lightTokens.accent, 1]]);
      for (const other of others) expect([other, ring(other)]).toEqual([other, [lightTokens.textMuted, 0]]);
    }
    await fireEvent.press(screen.getByLabelText('Male'));
    expect([ring('Male'), ring('Female')]).toEqual([[lightTokens.accent, 1], [lightTokens.textMuted, 0]]);
  });

  it('6: allergies, diet and workout days are pills: white with a hairline, and forest with cream words and a check once chosen', async () => {
    await open();
    const look = (name: string, at: number) => {
      const pill = screen.getAllByLabelText(name).at(at) as Host, s = flat(pill);
      return [s.backgroundColor, flat(within(pill).getByText(name)).color, within(pill).queryAllByTestId('icon-checkmark').length, Number(s.minHeight) >= 44, s.borderWidth];
    };
    const ON = [lightTokens.accent, lightTokens.textOnAccent, 1, true, StyleSheet.hairlineWidth], OFF = [lightTokens.bgSurface, colors.ink, 0, true, StyleSheet.hairlineWidth];
    for (const [name, at] of [['Soy', 0], ['Keto', 0], ['5', 0], ['Vegan', 0], ['Vegan', -1]] as const) {
      expect([name, look(name, at)]).toEqual([name, OFF]);
      await fireEvent.press(screen.getAllByLabelText(name).at(at) as Host);
      expect([name, look(name, at)]).toEqual([name, ON]);
    }
    expect([look('3', 0), look('Dairy Allergy', 0), look('Omnivore', 0)]).toEqual([OFF, ON, OFF]);
  });

  it('7: a screen reader hears each choice by its label alone, as a button, chosen or not; each box by its label; three titles', async () => {
    await open();
    const DIETS = ['Vegetarian', 'Vegan', 'Pescatarian'];
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.props.accessibilityLabel)).toEqual(['Back', 'Female', 'Male', 'Sedentary', 'Lightly active', 'Moderately active', 'Active', 'Very active',
      'Lose weight', 'Maintain', 'Build muscle', 'None', 'Nut Allergy', 'Peanut Allergy', 'Shellfish Allergy', 'Egg Allergy', 'Dairy Allergy', 'Soy', 'Sesame', 'Fish',
      'Gluten-Free', ...DIETS, 'No Pork', 'No Beef', 'No Fish', 'No Spicy', 'Omnivore', ...DIETS, 'Keto', 'Paleo', 'Mediterranean', 'Other', '1', '2', '3', '4', '5', '6', '7',
      'A gym', 'A gym, now and then', 'Home setup', 'Bodyweight only', 'Save profile']);
    expect(buttons.filter((b) => b.props.accessibilityState?.selected === true).map((b) => b.props.accessibilityLabel))
      .toEqual(['Female', 'Moderately active', 'Lose weight', 'Dairy Allergy', 'Omnivore', '3', 'A gym']);
    expect(buttons.slice(1, -1).every((b) => typeof b.props.accessibilityState?.selected === 'boolean')).toBe(true);
    expect(screen.getAllByLabelText(/^(Date of birth|Current weight in|Target weight in|Height,)/).map((b) => b.props.accessibilityLabel)).toEqual([DAY, WEIGHT, FEET, INCHES, TARGET]);
    for (const field of ['dob', 'currentWeight', 'height', 'targetWeight']) expect(screen.getByTestId(`edit-${field}`).props.accessible).toBe(false); // it would hide the box in it
    expect(screen.getAllByRole('header').map((h) => h.children.join(''))).toEqual(['Edit profile', 'About you', 'Body', 'Goal']);
  });

  it('8: Save stands in the pinned foot, by the same rule as before; while it saves it turns and takes no second tap', async () => {
    await open({ target_weight_lbs: null });
    const button = () => screen.getByRole('button', { name: 'Save profile' });
    expect(above(button(), (_s, type) => /ScrollView/.test(type))).toBeNull();
    expect(within(button()).getByText('Save progress')).toBeTruthy();
    await types(TARGET, '160');
    expect(within(button()).getByText('Save')).toBeTruthy();
    const last = words().slice(-2);
    expect(last).toEqual(['You can revise these any time.', 'Save']);
    expect(flat(screen.getByText(last[0])).color).toBe(colors.graphite);
    let done: () => void = () => undefined;
    mockUpdate.mockReturnValue(new Promise<void>((resolve) => { done = resolve; }));
    await save();
    expect([button().props.accessibilityState, within(button()).queryByText('Save'), within(button()).getByTestId('edit-save-spinner')]).toEqual([{ disabled: true, busy: true }, null, expect.anything()]);
    await save();
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    await act(async () => done());
    await settle();
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});

describe('height', () => {
  it('9 and 10: two boxes in one row, "Height, feet" and "Height, inches": digits only, one and two of them', async () => {
    await open({ height_cm: null });
    const [feet, inches] = [FEET, INCHES].map((name) => screen.getByLabelText(name));
    expect([feet, inches].map(({ props: p }) => [p.value, p.placeholder, p.maxLength, p.keyboardType])).toEqual([['', '5', 1, 'number-pad'], ['', '10', 2, 'number-pad']]);
    expect(within(screen.getByTestId('edit-height')).getAllByText(/./).map((t) => t.children.join(''))).toEqual(['Height', 'ft', 'in']);
    await types(FEET, "5'"); await types(INCHES, '1 1');
    expect([box(FEET), box(INCHES)]).toEqual(['5', '11']);
  });

  it('12: feet without inches: the example in the inches box is 0, the number that is saved', async () => {
    await open({ height_cm: null });
    const example = () => screen.getByLabelText(INCHES).props.placeholder;
    expect(example()).toBe('10');
    await types(FEET, '5');
    expect([box(INCHES), example()]).toEqual(['', '0']);
    await save();
    expect(sent().map((body) => body.height_cm)).toEqual([152.4]);
    await types(FEET, '');
    expect(example()).toBe('10'); // two empty boxes show one whole example
  });

  it('9 and 10: a tap on a height box picks its number, so the next figure takes its place', async () => {
    await open();
    expect([FEET, INCHES].map((name) => [box(name), screen.getByLabelText(name).props.selectTextOnFocus])).toEqual([['5', true], ['10', true]]);
  });

  it.each([[178, '5', '10'], [167.6, '5', '6'], [182.5, '6', '0'], [152, '5', '0'], [90, '2', '11'], [250, '8', '2']])('11: %s cm shows %s ft %s in, and untouched, or typed away and back, the same number is sent', async (cm, feet, inches) => {
    await open({ height_cm: cm });
    expect([box(FEET), box(INCHES)]).toEqual([feet, inches]);
    await types(WEIGHT, '171'); await save();
    await types(FEET, '4'); await types(INCHES, ''); await types(FEET, feet); await types(INCHES, inches); await save();
    expect(sent().map((body) => body.height_cm)).toEqual([cm, cm]);
  });

  it('11: every whole inch from 36 to 98 comes back the same, and is stored as the sign-up stores it', async () => {
    const all = Array.from({ length: 63 }, (_, i) => i + 36), stored = (inches: number) => Math.round(inches * 2.54 * 10) / 10;
    await open({ height_cm: null });
    for (const inches of all) { await types(FEET, String(Math.floor(inches / 12))); await types(INCHES, String(inches % 12)); await save(); }
    expect(sent().map((body) => body.height_cm)).toEqual(all.map(stored));
    await screen.unmount(); await open();
    const shown: string[][] = [];
    for (const inches of all) { await act(async () => { await keep({ height_cm: stored(inches) }); }); shown.push([box(FEET), box(INCHES)]); }
    expect(shown).toEqual(all.map((inches) => [String(Math.floor(inches / 12)), String(inches % 12)]));
  });

  it.each([
    ['2', '11', NOT_A_HEIGHT], ['8', '3', NOT_A_HEIGHT], ['0', '0', NOT_A_HEIGHT], ['9', '', NOT_A_HEIGHT], ['5', '12', NOT_INCHES], ['9', '99', NOT_INCHES], ['', '7', NOT_INCHES],
    ['3', '0', 91.4], ['8', '2', 248.9], ['6', '', 182.9], ['5', '07', 170.2],
  ])('12: "%s" ft "%s" in: %s', async (feet, inches, end) => {
    await open();
    await types(FEET, feet); await types(INCHES, inches); await save();
    expect([reasons(), sent().map((body) => body.height_cm)]).toEqual(typeof end === 'string' ? [[end], []] : [[], [end]]);
  });

  it('12: both boxes emptied are an empty box: no height is sent, no targets are worked out, and Save is Save progress', async () => {
    await open();
    await types(FEET, ''); await types(INCHES, '');
    expect(screen.getByText('Save progress')).toBeTruthy();
    await save();
    expect([sent().length, 'height_cm' in sent()[0], 'calorie_target' in sent()[0]]).toEqual([1, false, false]);
  });
});

describe('date of birth', () => {
  it.each(['America/Los_Angeles', 'America/New_York', 'Europe/London', 'Asia/Tokyo'])('13: %s: shown and typed as month, day, year, sent as the day it is', async (zone) => {
    setZone(zone);
    await open();
    expect([box(DAY), screen.getByLabelText(DAY).props.placeholder]).toEqual(['04/15/1992', 'MM/DD/YYYY']);
    expect(within(screen.getByTestId('edit-dob')).getByText('Month, day, year')).toBeTruthy();
    await types(WEIGHT, '171'); await save();
    await types(DAY, '');
    for (const key of '12311999') await types(DAY, `${box(DAY)}${key}`);
    expect(box(DAY)).toBe('12/31/1999'); // the slashes come by themselves
    await save();
    expect(sent().map((body) => body.dob)).toEqual(['1992-04-15', '1999-12-31']);
    await types(DAY, '4/15/1992'); await save();
    expect(sent()[2].dob).toBe('1992-04-15');
  });

  const year = new Date().getUTCFullYear();
  it.each([
    ['02/30/1990', NOT_A_DAY], ['13/01/1990', NOT_A_DAY], ['04/15', NOT_A_DAY], ['04/15/92', NOT_A_DAY], ['soon', NOT_A_DAY],
    [`01/01/${year - 15}`, NOT_AN_AGE], ['04/15/1890', NOT_AN_AGE], [`01/01/${year + 1}`, NOT_AN_AGE],
  ])('14: %s: nothing is sent, and the reason says what is wrong with it', async (typed, reason) => {
    await open();
    await types(DAY, typed); await save();
    expect([reasons(), box(DAY), mockUpdate.mock.calls.length]).toEqual([[reason], typed, 0]);
  });
  it('14: the copy on the phone holds a day that does not exist: it is not sent back as another day', async () => {
    await open({ dob: '1990-02-30', date_of_birth: '1990-02-30' });
    await save();
    expect([reasons(), box(DAY), mockUpdate.mock.calls.length]).toEqual([[NOT_A_DAY], '02/30/1990', 0]);
  });
});

describe('what stays', () => {
  it.each([178, 167.6])('15: a full page saved untouched, %s cm: the request is the same as before this change, field by field', async (cm) => {
    await open({ height_cm: cm });
    await save();
    const macros = calcMacros(172, calcTDEE(calcBMR(172, cm, calculateAge('1992-04-15'), 'female'), 'moderate'), 'lose_moderate');
    expect(sent()).toEqual([{
      sex: 'female', dob: '1992-04-15', target_weight: 165, current_weight: 172, height_cm: cm, activity_level: 'moderate', primary_goal: 'lose_moderate',
      diet_type: 'omnivore', workout_days_per_week: 3, gym_membership: 'yes_regular',
      tdee: macros.tdee, calorie_target: macros.calories, protein_target: macros.protein, carbs_target: macros.carbs, fat_target: macros.fat,
    }]);
  });
});
