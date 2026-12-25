/**
 * MEAL-FOODS-EAT-M on a phone, laid out by the installed React Native's own engine (testSupport/phoneScreen.ts): the foods in the
 * next meal's card, the links, and the sheet of a part, at three widths with text at 100, 130 and 200 percent. Nothing passes the
 * edge, nothing is cut, touch areas are 44 or more, and the sum and the button stay in sight however many foods there are.
 */
import React from 'react';
import { Dimensions, Text, View } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FoodDayGate } from '../../../../components/log/FoodDayView';
import LogPlannedMealButton from '../../../../components/mealplan/LogPlannedMealButton';
import { foodsOf } from '../../../../utils/log/foodDay';
import { getTodayString } from '../../../../utils/date';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { BOWL, food, planDay, planSlot } from '../../../../testSupport/planFoods';
import { layout } from '../../../../theme/tokens';

let mockPlan: unknown;
jest.mock('../../../../services/api', () => ({ __esModule: true, foodApi: {}, logApi: { getDaily: jest.fn() },
  default: { get: jest.fn(async (url: string) => ({ data: url.startsWith('/me/meal-plan') ? mockPlan : url === '/assignments/me' ? { items: [], nextCursor: null } : { name: 'Sam Reid' } })) } }));
jest.mock('../../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: jest.fn() }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));

jest.setTimeout(300000);
const PHONES = [[320, 568], [375, 667], [390, 844]] as const;
const SIZES = PHONES.flatMap(([width, height]) => [1, 1.3, 2].map((fontScale) => ({ width, height, fontScale })));
const LONG = [food('Strawberries and blueberries, frozen, unsweetened', '1 1/2 cup sliced (249 g)', 1248, 105, 112, 110), food('Peanut butter, smooth, without salt', '2 tbsp', 188, 7, 7, 16)];
const TWENTY = Array.from({ length: 10 }, () => LONG).flat();
const ends = (p: Placed) => p.y + p.height;
const say = (p: Placed) => JSON.stringify(p.part.children).slice(0, 40);
const phone = (size: { width: number; height: number; fontScale: number }) => {
  Dimensions.set({ window: { ...size, scale: 3 }, screen: { ...size, scale: 3 } });
  return () => onPhone([screen.toJSON() as unknown as Part], size);
};
/** What stands in `box`, itself too: its parts follow it in the list until one lies outside its branch. */
const inside = (all: Placed[], box: Placed) => { const has = (p: Part): Part[] => [p, ...(p.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : has(c)))]; const own = new Set(has(box.part)); return all.filter((p) => own.has(p.part)); };
const byId = (all: Placed[], testID: string) => all.filter((p) => p.part.props.testID === testID);
/** Every text and every button that leaves its box, and every button that is too low for a finger. */
const wrong = (parts: Placed[], left: number, right: number) => parts.flatMap((p) => [
  ...(p.part.type === 'Text' && (p.x < left - 0.5 || p.x + p.width > right + 0.5) ? [`${say(p)} from ${Math.round(p.x)} to ${Math.round(p.x + p.width)}`] : []),
  ...(['button', 'checkbox'].includes(p.part.props.accessibilityRole as string) && p.height < 43.9 ? [`${String(p.part.props.accessibilityLabel)} is ${p.height} high`] : []),
]);

it.each(SIZES)('point 1: the card at $width by $height, text $fontScale: names left, amounts right, nothing cut, links side by side or one under the other', async (size) => {
  const place = phone(size);
  for (const items of [BOWL, LONG]) {
    mockPlan = planDay(getTodayString(), [planSlot(items)]);
    const page = await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><View style={{ paddingHorizontal: layout.gutter }}>
      <FoodDayGate on coached selectedDate={getTodayString()} foodLogs={[]} eaten={{ calories: 0, protein: 0 }} targets={null} ready saving={false} notes={null} water={null}
        onDateChange={jest.fn()} onLogPlanned={jest.fn()} onRepeat={jest.fn()} onSomethingElse={jest.fn()} onEditFood={jest.fn()} onOpenPlanMeal={jest.fn()} onPartOf={jest.fn()}><Text>Log</Text></FoodDayGate>
    </View></QueryClientProvider>);
    await screen.findByTestId('food-day-next');
    const all = place();
    const [card] = byId(all, 'food-day-card');
    const [left, right] = [card.x + 14, card.x + card.width - 14];
    const rows = byId(all, 'plan-food');
    expect(rows).toHaveLength(items.length);
    expect(wrong(inside(all, card), left, right)).toEqual([]);
    rows.forEach((row, i) => {
      const [, name, amount] = inside(all, row);
      expect([Math.round(name.x), Math.round(amount.x + amount.width)]).toEqual([Math.round(left), Math.round(right)]);
      // Beside the name or under it, never over it; and the next food starts under both.
      expect(amount.x >= name.x + name.width || amount.y >= ends(name) - 1).toBe(true); // a line may round by a pixel
      // With ordinary text an amount never breaks, and a short one stands beside a name that does.
      if (size.fontScale === 1) process.stdout.write(`ROW ${size.width} ${say(name)} n ${name.x},${name.y} ${name.width}x${name.height} a ${amount.x},${amount.y} ${amount.width}x${amount.height}\n`);
      if (size.fontScale === 1) expect([amount.height < 25, items !== LONG || i === 0 || amount.y === name.y]).toEqual([true, true]);
      if (rows[i + 1]) expect(rows[i + 1].y).toBeGreaterThanOrEqual(Math.max(ends(name), ends(amount)) - 1);
    });
    const [part, other] = ['Only part of it', 'Something else'].map((label) => all.find((p) => p.part.props.accessibilityLabel === label)!);
    // On one line while they fit with 12 between them, as at 390 with ordinary text; else each in the middle of its own.
    expect(other.y === part.y).toBe(part.width + 12 + other.width <= right - left);
    if (size.width !== 375 && size.fontScale === 1) expect(other.y).toBe(part.y);
    if (other.y === part.y) expect(other.x).toBeGreaterThanOrEqual(part.x + part.width + 12);
    else for (const link of [part, other]) expect(Math.abs(link.x + link.width / 2 - (left + right) / 2)).toBeLessThan(1);
    await page.unmount();
  }
});

it.each(SIZES)('point 6: the sheet at $width by $height, text $fontScale: the foods scroll, the sum and the button stay in sight', async (size) => {
  const place = phone(size);
  for (const items of [BOWL, TWENTY]) {
    const page = await render(<LogPlannedMealButton meal={{ name: 'Strawberries, blueberries and boiled eggs on toast', calories: 620, protein: 56, carbs: 62, fat: 17 }} slot="lunch" planned foods={foodsOf(items)} />);
    await fireEvent.press(screen.getByText('Only part of it'));
    const all = place();
    const [sheet] = byId(all, 'part-of-meal-sheet');
    const [rows] = byId(all, 'part-of-meal-foods');
    const [sum] = byId(all, 'part-of-meal-sum');
    const [button] = byId(all, 'part-of-meal-log');
    expect(sheet.y).toBeGreaterThanOrEqual(size.height * 0.08 - 1);
    expect(wrong(inside(all, sheet), 24, size.width - 24)).toEqual([]);
    expect(all.filter((p) => p.part.props.accessibilityRole === 'checkbox')).toHaveLength(items.length);
    // At least one whole food can be seen between the top and the sum, which stands over the button; both are on the glass.
    expect(rows.height).toBeGreaterThanOrEqual(58);
    expect(sum.y).toBeGreaterThanOrEqual(ends(rows) - 0.5);
    expect(button.y).toBeGreaterThanOrEqual(ends(sum));
    expect(ends(all.find((p) => p.part.props.accessibilityLabel === 'Cancel')!)).toBeLessThanOrEqual(size.height);
    await page.unmount();
  }
});
