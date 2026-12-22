/**
 * FOODEDIT-C-M: the food screens a person types in wear the food area's Style C: the add sheet's type, boxes and button
 * for Quick add (C2 C_add), and the portion sheet's frame (C2 C_portion) for the planned meal and the allergy question.
 * Words, labels, roles and what each tap does stay with the suites that already hold them.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AllergySafetyPrompt from '../../AllergySafetyPrompt';
import LogPlannedMealButton from '../../mealplan/LogPlannedMealButton';
import { FoodDayGate } from '../FoodDayView';
import ManualFoodEntryForm from '../ManualFoodEntryForm';
import { colors, lightTokens as sc, radius } from '../../../theme/tokens';
import { foodApi } from '../../../services/api';
import { getTodayString } from '../../../utils/date';

const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) },
  foodApi: { create: jest.fn() }, logApi: { logFood: jest.fn(), deleteEntry: jest.fn(), getDaily: jest.fn(async () => ({ data: { entries: [] } })) },
}));
jest.mock('../../../services/foodLogQueue', () => ({ enqueue: jest.fn() }));
jest.mock('../../../services/foodLogSync', () => ({ notifyPendingFoodLogs: jest.fn() }));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));

type Flat = TextStyle & ViewStyle;
const flat = (node: { props: { style?: unknown } } | null): Flat => StyleSheet.flatten(node?.props.style as StyleProp<Flat>) ?? {};
/** Words drawn with no family of their own or around them: a phone draws those in its own face, never the app's Inter. */
type Drawn = { type?: string; props?: { style?: unknown }; children?: (Drawn | string)[] | null };
const faceless = (node: Drawn | Drawn[] | string | null, face?: string): string[] => {
  if (!node) return [];
  if (typeof node === 'string') return face || !node.trim() ? [] : [node];
  if (Array.isArray(node)) return node.flatMap((n) => faceless(n, face));
  const own = node.type === 'Text' ? (flat(node as { props: { style?: unknown } }).fontFamily ?? face) : undefined;
  return (node.children ?? []).flatMap((n) => faceless(n, own));
};
const sheetTop = { backgroundColor: sc.bgPrimary, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet };

describe('Quick add', () => {
  const fields = { foodName: 'Lentil soup', calories: '310', protein: '18', carbs: '44', fat: '7', quantity: '1', unit: 'bowl' };
  const show = (over = {}) => render(<ManualFoodEntryForm fields={{ ...fields, ...over }} onFieldChange={jest.fn()} onBack={jest.fn()} onSubmit={jest.fn()} />);

  it('has its title one step under the add sheet\'s, the name on the search field\'s ink line, and each number in a forest tile', async () => {
    await show();
    expect(flat(screen.getByRole('header', { name: 'Food details' }))).toMatchObject({ fontFamily: 'CormorantGaramond_500Medium', fontSize: 20 });
    expect(flat(screen.getByPlaceholderText('Food name'))).toMatchObject({ borderBottomWidth: 1.5, borderBottomColor: sc.textPrimary, fontSize: 17, minHeight: 44 });
    for (const label of ['Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)', 'Portion quantity', 'Unit']) {
      const words = screen.getByText(label);
      expect(flat(words)).toMatchObject({ fontFamily: 'Inter_500Medium', color: colors.graphite });
      expect(flat(words.parent)).toMatchObject({ borderWidth: 1, borderColor: sc.accent, borderRadius: radius.card, minHeight: 72 });
    }
    expect(flat(screen.getByDisplayValue('310'))).toMatchObject({ fontSize: 17, minHeight: 44 });
    expect(flat(screen.getByTestId('manual-log-food'))).toMatchObject({ backgroundColor: sc.accent, borderRadius: radius.button, minHeight: 54 });
  });

  it('says what is missing in graphite, over a button that waits', async () => {
    await show({ protein: '' });
    expect(flat(screen.getByText('Enter protein, carbs and fat. Use 0 if there is none.'))).toMatchObject({ color: colors.graphite, fontSize: 14 });
    expect(flat(screen.getByTestId('manual-log-food')).backgroundColor).toBe(sc.disabledBg);
    expect(faceless(screen.toJSON() as Drawn)).toEqual([]);
  });
});

describe('The planned meal sheet', () => {
  it('is the food area\'s sheet: grip, small line, serif name, the one meal choice, one forest button, one link', async () => {
    await render(<LogPlannedMealButton meal={{ name: 'Turkey wrap', calories: 540, protein: 38 }} slot="09:30" />);
    await fireEvent.press(screen.getByText('Log this meal'));
    const sheet = within(screen.getByTestId('planned-meal-sheet'));
    expect(flat(screen.getByTestId('planned-meal-sheet'))).toMatchObject(sheetTop);
    expect(sheet.getByTestId('sheet-grip', { includeHiddenElements: true })).toBeTruthy();
    expect(faceless(screen.toJSON() as Drawn)).toEqual([]);
    expect(flat(sheet.getByText('Log this meal'))).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: colors.graphite });
    expect(flat(sheet.getByRole('header', { name: 'Turkey wrap' }))).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 24 });
    // No meal named by the slot: none is chosen for the client.
    expect(sheet.getAllByRole('radio').map((m) => m.props.accessibilityState.checked)).toEqual([false, false, false, false]);
    expect(flat(sheet.getByText('Dinner')).color).toBe(colors.graphite);
    // The four numbers in Quick add's tiles, so an empty one shows where to type.
    for (const label of ['Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)']) {
      expect(flat(sheet.getByLabelText(label)).minHeight).toBe(44);
      expect(flat(sheet.getByText(label).parent)).toMatchObject({ borderWidth: 1, borderColor: sc.accent, borderRadius: radius.card, minHeight: 72 });
    }
    expect(flat(sheet.getByText('Cancel'))).toMatchObject({ color: sc.accentText, textDecorationLine: 'underline' });
    await fireEvent.press(sheet.getByText('Lunch'));
    expect(sheet.getByRole('radio', { name: 'Lunch' }).props.accessibilityState.checked).toBe(true);
    await fireEvent.changeText(sheet.getByLabelText('Carbs (g)'), '46');
    await fireEvent.changeText(sheet.getByLabelText('Fat (g)'), '21');
    expect(flat(sheet.getByRole('button', { name: 'Log to lunch' }))).toMatchObject({ backgroundColor: sc.accent, borderRadius: radius.button, minHeight: 54 });
  });

  it('says why a meal was not logged right over its button, which can be pressed again', async () => {
    jest.mocked(foodApi.create).mockRejectedValue(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
    await render(<LogPlannedMealButton meal={{ name: 'Turkey wrap', calories: 540, protein: 38 }} slot="lunch" />);
    await fireEvent.press(screen.getByText('Log this meal'));
    const sheet = within(screen.getByTestId('planned-meal-sheet'));
    await fireEvent.changeText(sheet.getByLabelText('Carbs (g)'), '46');
    await fireEvent.changeText(sheet.getByLabelText('Fat (g)'), '21');
    expect(sheet.queryByRole('alert')).toBeNull();
    await fireEvent.press(sheet.getByRole('button', { name: 'Log to lunch' }));
    expect(await sheet.findByRole('alert')).toHaveTextContent('The service could not be reached. Check your connection and try again.');
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn.indexOf('Fat (g)')).toBeLessThan(drawn.indexOf('The service could not be reached.'));
    expect(drawn.indexOf('The service could not be reached.')).toBeLessThan(drawn.indexOf('Log to lunch'));
    expect(sheet.getByRole('button', { name: 'Log to lunch' }).props.accessibilityState).toMatchObject({ disabled: false });
    expect(sheet.getByLabelText('Carbs (g)').props.value).toBe('46');
  });
});

describe('The allergy question', () => {
  it('is the food area\'s sheet, its choices 44 pt pills and Save the one forest button', async () => {
    await render(<AllergySafetyPrompt visible onDismiss={jest.fn()} onSubmit={jest.fn()} onLater={jest.fn()} />);
    expect(flat(screen.getByTestId('allergy-sheet'))).toMatchObject(sheetTop);
    expect(screen.getByTestId('sheet-grip', { includeHiddenElements: true })).toBeTruthy();
    expect(flat(screen.getByRole('header', { name: 'Anything to avoid?' }))).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 24 });
    const save = () => flat(screen.getByLabelText('Save restrictions'));
    expect(save()).toMatchObject({ backgroundColor: sc.disabledBg, borderRadius: radius.button, minHeight: 54 });
    await fireEvent.press(screen.getByLabelText('Sesame'));
    expect(flat(screen.getByLabelText('Sesame'))).toMatchObject({ backgroundColor: sc.accent, borderRadius: radius.chip, minHeight: 44 });
    expect(flat(screen.getByText('Sesame')).color).toBe(sc.textOnAccent);
    expect(flat(screen.getByLabelText('Soy'))).toMatchObject({ backgroundColor: sc.bgSurface, minHeight: 44 });
    expect(save().backgroundColor).toBe(sc.accent);
    expect(flat(screen.getByText('SAVE'))).toMatchObject({ fontFamily: 'Inter_600SemiBold', color: sc.textOnAccent });
    expect(flat(screen.getByText('Set this up later'))).toMatchObject({ color: colors.graphite, textDecorationLine: 'underline' });
    expect(faceless(screen.toJSON() as Drawn)).toEqual([]);
  });

  it('scrolls its title, its words and its choices together, and gives way to the two buttons under them', async () => {
    await render(<AllergySafetyPrompt visible rule="on" onDismiss={jest.fn()} onSubmit={jest.fn()} onLater={jest.fn()} />);
    const scroll = screen.getByTestId('allergy-scroll');
    for (const words of ['BEFORE YOU BROWSE', 'Anything to avoid?', /^This is saved to your profile\./, 'None', 'Pescatarian']) {
      expect(within(scroll).getByText(words)).toBeTruthy();
    }
    // Large text or a small phone: the sheet stops at 88 percent of the height and the scroll takes what the buttons leave.
    expect(flat(screen.getByTestId('allergy-sheet')).maxHeight).toBe('88%');
    expect(flat(scroll)).toMatchObject({ flexGrow: 0, flexShrink: 1 });
    for (const button of ['Save restrictions', 'Set this up later']) {
      expect(within(scroll).queryByLabelText(button)).toBeNull();
      expect(flat(screen.getByLabelText(button)).flexShrink ?? 0).toBe(0);
    }
  });

  it('shows its scroll bar as it comes up, so choices under large words are not missed', async () => {
    await render(<AllergySafetyPrompt visible rule="on" onDismiss={jest.fn()} onSubmit={jest.fn()} onLater={jest.fn()} />);
    expect(screen.getByTestId('allergy-scroll').props.showsVerticalScrollIndicator).not.toBe(false);
    const flash = jest.spyOn(ScrollView.prototype as unknown as { flashScrollIndicators: () => void }, 'flashScrollIndicators');
    flash.mockClear();
    await fireEvent(screen.getByTestId('allergy-sheet'), 'show');
    expect(flash).toHaveBeenCalledTimes(1);
  });
});

describe('A plan that could not load, over the older log', () => {
  const gate = (children: React.ComponentProps<typeof FoodDayGate>['children']) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FoodDayGate on coached selectedDate={getTodayString()} foodLogs={[]} eaten={{ calories: 0, protein: 0 }} targets={null} ready saving={false}
        notes={null} water={null} onDateChange={jest.fn()} onLogPlanned={jest.fn()} onRepeat={jest.fn()} onSomethingElse={jest.fn()} onEditFood={jest.fn()}>
        {children}
      </FoodDayGate>
    </QueryClientProvider>
  );
  beforeEach(() => mockGet.mockImplementation(async (url: string) => {
    if (url.startsWith('/me/meal-plan/today')) throw Object.assign(new Error('Network Error'), { isAxiosError: true });
    return { data: { items: [], nextCursor: null } };
  }));

  it('is handed to the log, which draws it on its page and not above its masthead', async () => {
    await render(gate((notice) => <><Text testID="masthead">Food log</Text><Text testID="page">Page</Text>{notice}</>));
    await waitFor(() => expect(screen.getByTestId('food-day-plan-error')).toBeTruthy());
    expect(screen.getByTestId('masthead')).toBeTruthy();
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn.indexOf('"masthead"')).toBeLessThan(drawn.indexOf('food-day-plan-error'));
    expect(screen.getByTestId('food-day-plan-error-retry')).toBeTruthy();
    expect(faceless(screen.getByTestId('food-day-plan-error') as unknown as Drawn)).toEqual([]);
  });

  it('still stands above a log that takes no notice', async () => {
    await render(gate(<Text testID="page">Page</Text>));
    await waitFor(() => expect(screen.getByTestId('food-day-plan-error')).toBeTruthy());
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn.indexOf('food-day-plan-error')).toBeLessThan(drawn.indexOf('"page"'));
  });
});
