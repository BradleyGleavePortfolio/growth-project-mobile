/** LO lens on #1251: the plan's day page, the meal's page and a failed part on a phone. Never merge. */
import React from 'react';
import { Dimensions } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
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
const mockStore: Record<string, any> = { queuedFoods: [], sentFoods: [], selectedDate: mockToday, refreshShownDay: jest.fn() };
jest.mock('../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true } };
});
jest.mock('@react-navigation/native', () => {
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => undefined, isFocused: () => true };
  return { ...jest.requireActual('@react-navigation/native'), useRoute: () => ({ params: mockParams }), useNavigation: () => navigation, useFocusEffect: jest.fn(),
    NavigationContext: jest.requireActual('react').createContext(navigation) };
});
jest.mock('react-native/Libraries/Components/RefreshControl/RefreshControl', () => ({ __esModule: true, default: (p: object) => jest.requireActual('react').createElement('View', p) }));
jest.mock('../../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../../../store/clientStore', () => ({ useClientStore: Object.assign((pick?: (s: object) => unknown) => (pick ? pick(mockStore) : mockStore), { getState: () => mockStore }) }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user', coach_id: 'coach' }) }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: null }) }));
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async (url: string) => ({ data: url.startsWith('/me/meal-plan') ? mockPlan : url === '/assignments/me' ? { items: [], nextCursor: null } : { name: 'Sam Reid' } })) },
  foodApi: {}, listsApi: {}, logApi: { getDaily: jest.fn(async () => ({ data: { entries: [] } })) },
  recipesApi: { getById: jest.fn(async () => ({ data: { id: 'r1', title: 'Bowl', ingredients: ['600 g chicken', '300 g rice'], instructions: ['Cook it.'], allergens: [], allergens_declared: true, servings: 4 } })) },
}));

jest.setTimeout(300000);
const PHONES = [[320, 568], [375, 667], [390, 844]] as const;
const SIZES = PHONES.flatMap(([width, height]) => [1, 1.3, 2].map((fontScale) => ({ width, height, fontScale })));
const LONG = [food('Strawberries and blueberries, frozen, unsweetened', '1 1/2 cup sliced (249 g)', 1248, 105, 112, 110), food('Peanut butter, smooth, without salt', '2 tbsp', 188, 7, 7, 16)];
const WORDS = [food('Strawberries', '150 g', 48, 1, 11, 0), food('Cauliflower, steamed', '1 cup', 29, 2, 5, 1), food('Mozzarella, part skim', '30 g', 76, 7, 1, 5)];
const TWENTY = Array.from({ length: 10 }, () => LONG).flat();
const ends = (p: Placed) => p.y + p.height;
const byId = (all: Placed[], testID: string) => all.filter((p) => p.part.props.testID === testID);
const inside = (all: Placed[], box: Placed) => { const has = (p: Part): Part[] => [p, ...(p.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : has(c)))]; const own = new Set(has(box.part)); return all.filter((p) => own.has(p.part)); };
const phone = (size: { width: number; height: number; fontScale: number }, less = 0) => {
  Dimensions.set({ window: { ...size, scale: 3 }, screen: { ...size, scale: 3 } });
  return () => onPhone([screen.toJSON() as unknown as Part], { ...size, height: size.height - less });
};
const draw = (Page: React.ComponentType) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Page /></QueryClientProvider>);

it.each(SIZES)('LO phone 1: the day page at $width by $height, text $fontScale: each name and amount inside the page', async (size) => {
  const place = phone(size);
  mockParams = undefined;
  mockPlan = planDay(mockToday, [planSlot(BOWL), planSlot(LONG, { id: 's-s', label: 'snack', name: 'Snack' }), planSlot(WORDS, { id: 's-d', label: 'dinner', name: 'Dinner' })]);
  await draw(ClientDailyMealPlanScreen);
  await screen.findByTestId('daily-meal-plan-next-card');
  const all = place();
  const out = all.filter((p) => p.part.type === 'Text' && (p.x < 0 || p.x + p.width > size.width - 23.5)).map((p) => `${JSON.stringify(p.part.children).slice(0, 40)} ${Math.round(p.x)}-${Math.round(p.x + p.width)}`);
  const rows = byId(all, 'plan-food').map((r) => { const [, name, amount] = inside(all, r); return [JSON.stringify(name.part.children), Math.round(name.width), Math.round(name.height), JSON.stringify(amount.part.children), Math.round(amount.width), Math.round(amount.height), amount.y > name.y ? 'under' : 'beside']; });
  console.log('LO-DAY', JSON.stringify(size), JSON.stringify(rows), 'OUT', JSON.stringify(out));
  expect(out).toEqual([]);
  const links = all.filter((p) => /Only part of it|Foods and grocery/.test(String(p.part.props.accessibilityLabel)));
  expect(links.length).toBeGreaterThan(3);
  expect(links.filter((p) => p.height < 43.9)).toEqual([]);
});

// The page stands between the back bar (20 to 47 of status bar and 44) and the tab bar (49 and the home bar): 113 less at the least.
it.each(SIZES)('LO phone 2: the meal\'s page at $width by $height, text $fontScale: room for the foods over the foot', async (size) => {
  const less = size.height === 844 ? 47 + 44 + 49 + 34 : 20 + 44 + 49;
  const place = phone(size, less);
  mockParams = { date: mockToday, slotId: 's-l' };
  const room: Record<string, number[]> = {};
  for (const [what, items, recipe] of [['foods', TWENTY, null], ['recipe alone, as today', null, 'r1'], ['both', TWENTY, 'r1']] as const) {
    mockPlan = planDay(mockToday, [planSlot(items, { recipe: recipe as never })]);
    const page = await draw(PlanMealScreen);
    await screen.findByText('Ate it as planned');
    await screen.findByTestId('plan-meal-ingredients');
    const all = place();
    const [log] = byId(all, 'plan-meal-log');
    const [grocery] = byId(all, 'plan-meal-grocery');
    room[what] = [Math.round(log.y - 12), Math.round(ends(grocery)), size.height - less];
    await page.unmount();
  }
  console.log('LO-MEAL-PAGE room over the foot, end of the last link, page height', JSON.stringify(size), JSON.stringify(room));
  expect(room.foods[1]).toBeLessThanOrEqual(room.foods[2]);
  expect(room.foods[0]).toBeGreaterThanOrEqual(96);
});

it.each(SIZES)('LO phone 3: a failed part at $width by $height, text $fontScale: the reason, the sum, the button and Cancel are on the glass, and a food too', async (size) => {
  const place = phone(size);
  const rows: number[] = [];
  for (const items of [BOWL, TWENTY]) {
    const page = await render(<PartOfMealSheet meal={{ name: 'Strawberries, blueberries and boiled eggs on toast', kcal: 1620, protein: 156, carbs: 162, fat: 117 }} foods={foodsOf(items)} saving={false}
      failure="This food was not added. Check the connection and try again." onLog={jest.fn()} onClose={jest.fn()} />);
    await fireEvent.press(screen.getAllByRole('checkbox')[0]);
    const all = place();
    const [foods] = byId(all, 'part-of-meal-foods');
    const [sum] = byId(all, 'part-of-meal-sum');
    const [button] = byId(all, 'part-of-meal-log');
    const cancel = all.find((p) => p.part.props.accessibilityLabel === 'Cancel')!;
    rows.push(Math.round(foods.height), Math.round(sum.y), Math.round(button.y), Math.round(ends(cancel)));
    await page.unmount();
  }
  console.log('LO-FAILED rows height, sum y, button y, cancel end', JSON.stringify(size), JSON.stringify(rows));
  expect(Math.max(rows[3], rows[7])).toBeLessThanOrEqual(size.height);
  expect(Math.min(rows[0], rows[4])).toBeGreaterThanOrEqual(44);
});
