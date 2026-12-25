/**
 * LS lens, growth-project-mobile#1251 round 1: what the builder's phone suite does not lay out: the sheet with a reason in it,
 * the plan's day page and the meal's own page with foods, at three widths with text at 100, 130 and 200 percent.
 */
import React from 'react';
import { Dimensions, View } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ClientDailyMealPlanScreen from '../../ClientDailyMealPlanScreen';
import PlanMealScreen from '../PlanMealScreen';
import PartOfMealSheet from '../../../../components/mealplan/PartOfMealSheet';
import { foodsOf } from '../../../../utils/log/foodDay';
import { getTodayString } from '../../../../utils/date';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { BOWL, food, planDay, planSlot } from '../../../../testSupport/planFoods';

const mockToday = getTodayString();
let mockPlan: unknown;
let mockParams: object | undefined;
jest.mock('../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true } };
});
jest.mock('@react-navigation/native', () => {
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => undefined, isFocused: () => true };
  return { ...jest.requireActual('@react-navigation/native'), useRoute: () => ({ params: mockParams }), useNavigation: () => navigation, useFocusEffect: jest.fn(),
    NavigationContext: jest.requireActual('react').createContext(navigation) };
});
jest.mock('../../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: null }) }));
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async (url: string) => ({ data: url.startsWith('/me/meal-plan') ? mockPlan : { name: 'Sam Reid' } })) },
  foodApi: { create: jest.fn() }, logApi: { getDaily: jest.fn(async () => ({ data: { entries: [] } })) }, listsApi: { bulkAdd: jest.fn() },
  recipesApi: { getById: jest.fn(async () => ({ data: { id: 'r1', title: 'Bowl', ingredients: ['600 g chicken', '300 g rice'], instructions: ['Cook it.'], allergens: [], allergens_declared: true, servings: 4 } })) },
}));

jest.setTimeout(300000);
const PHONES = [[320, 568], [375, 667], [390, 844]] as const;
const SIZES = PHONES.flatMap(([width, height]) => [1, 1.3, 2].map((fontScale) => ({ width, height, fontScale })));
const LONG = [food('Strawberries and blueberries, frozen, unsweetened', '1 1/2 cup sliced (249 g)', 1248, 105, 112, 110), food('Peanut butter, smooth, without salt', '2 tbsp', 188, 7, 7, 16)];
const TWENTY = Array.from({ length: 10 }, () => LONG).flat();
type Size = { width: number; height: number; fontScale: number };
const ends = (p: Placed) => p.y + p.height;
const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
const hold = (size: Size) => { Dimensions.set({ window: { ...size, scale: 3 }, screen: { ...size, scale: 3 } }); };
const lay = (size: Size) => onPhone([screen.toJSON() as unknown as Part], size);
const byId = (all: Placed[], testID: string) => all.filter((p) => p.part.props.testID === testID);
const inside = (all: Placed[], box: Placed) => { const has = (p: Part): Part[] => [p, ...(p.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : has(c)))]; const own = new Set(has(box.part)); return all.filter((p) => own.has(p.part)); };
/** The widest word of a text laid out alone: a text narrower than that breaks inside a word. */
const broken = (all: Placed[], size: Size) => all.filter((p) => p.part.type === 'Text' && p.width > 0).flatMap((p) => {
  const long = words(p.part).split(/\s+/).sort((a, b) => b.length - a.length)[0] ?? '';
  if (long.length < 5) return [];
  const own = (typeof p.part.children?.[0] === 'string' ? p.part : null);
  if (!own) return [];
  const [, , alone] = onPhone([{ type: 'View', props: { style: { alignItems: 'flex-start', width: 5000 } }, children: [{ type: 'Text', props: { style: p.part.props.style }, children: [long] }] }], { ...size, width: 5000 });
  return alone.width > p.width + 1 ? [`${long} needs ${Math.round(alone.width)}, has ${Math.round(p.width)}`] : [];
});
const wrong = (parts: Placed[], left: number, right: number) => parts.flatMap((p) => [
  ...(p.part.type === 'Text' && (p.x < left - 0.5 || p.x + p.width > right + 0.5) ? [`"${words(p.part).slice(0, 40)}" from ${Math.round(p.x)} to ${Math.round(p.x + p.width)}`] : []),
  ...(['button', 'checkbox'].includes(p.part.props.accessibilityRole as string) && p.height < 43.9 ? [`${String(p.part.props.accessibilityLabel)} is ${p.height} high`] : []),
]);
/** The page as it stands between the clock and header (64) and the tab bar (64). */
const draw = async (Page: React.ComponentType, size: Size, meals: ReturnType<typeof planSlot>[]) => {
  hold(size);
  mockPlan = planDay(mockToday, meals);
  mockParams = Page === PlanMealScreen ? { date: mockToday, slotId: meals[0].id } : undefined;
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><View style={{ height: size.height - 128 }}><Page /></View></QueryClientProvider>);
};

it.each(SIZES)('the sheet that says why, at $width by $height, text $fontScale: the reason, the button, Cancel and a food are in sight', async (size) => {
  hold(size);
  const meal = { name: 'Chicken rice bowl', kcal: 620, protein: 56, carbs: 62, fat: 17 };
  await render(<PartOfMealSheet meal={meal} foods={foodsOf(BOWL)} saving={false} failure="The service could not be reached. Check your connection and try again." onLog={jest.fn()} onClose={jest.fn()} />);
  const all = lay(size);
  const [sheet] = byId(all, 'part-of-meal-sheet');
  const [foods] = byId(all, 'part-of-meal-foods');
  const [button] = byId(all, 'part-of-meal-log');
  const cancel = all.find((p) => p.part.props.accessibilityLabel === 'Cancel')!;
  const reason = all.find((p) => p.part.props.accessibilityRole === 'alert')!;
  expect({ top: sheet.y >= 0, reason: ends(reason) <= button.y, button: ends(button) <= size.height, cancel: ends(cancel) <= size.height, foods: foods.height >= 58 || Math.round(foods.height) }).toEqual({ top: true, reason: true, button: true, cancel: true, foods: true });
});

it.each(SIZES)('the day page at $width by $height, text $fontScale: nothing passes the edge, touch 44, no word is broken', async (size) => {
  await draw(ClientDailyMealPlanScreen, size, [planSlot(LONG, { id: 's-b', label: 'breakfast', name: 'Big breakfast' }), planSlot(BOWL), planSlot(LONG, { id: 's-d', label: 'dinner', name: 'Dinner', recipe: 'r1' })]);
  await screen.findByText('Big breakfast');
  await screen.findByTestId('daily-meal-plan-next-card');
  const all = lay(size);
  const rows = byId(all, 'plan-food');
  expect(rows).toHaveLength(8);
  const doors = all.filter((p) => /^daily-meal-plan-(foods|recipe)-/.test(String(p.part.props.testID)));
  expect(doors).toHaveLength(3);
  const parts = [...rows, ...doors].flatMap((r) => inside(all, r)).concat(all.filter((p) => /Only part of it|Log this meal/.test(String(p.part.props.accessibilityLabel))).flatMap((r) => inside(all, r)));
  expect({ wrong: wrong(parts, 0, size.width), broken: broken(parts, size) }).toEqual({ wrong: [], broken: [] });
});

it.each(SIZES)('the meal\'s page at $width by $height, text $fontScale: the foot stands on the page with room for foods, no word is broken', async (size) => {
  for (const [items, recipe] of [[LONG, null], [TWENTY, null], [LONG, 'r1']] as const) {
    const one = await draw(PlanMealScreen, size, [planSlot(items, { recipe })]);
    await screen.findByText('Only part of it');
    const all = lay(size);
    const [grocery] = byId(all, 'plan-meal-grocery');
    const [log] = byId(all, 'plan-meal-log');
    const lines = byId(all, recipe ? 'plan-meal-portion' : 'plan-meal-ingredients').flatMap((r) => inside(all, r));
    expect({ foot: ends(grocery) <= size.height - 128, room: log.y >= 100 || Math.round(log.y), wrong: wrong([...inside(all, log), ...lines], 0, size.width), broken: broken(lines, size) }).toEqual({ foot: true, room: true, wrong: [], broken: [] });
    await one.unmount();
  }
});
