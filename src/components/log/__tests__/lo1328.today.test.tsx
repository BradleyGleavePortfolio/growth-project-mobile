// The Food tab's day (UI-3, now drawn as C2 Style C): every tap on the coached plan day and the coachless usual day
// arrives somewhere real; the classic Food log stays when the flag is off or a read fails; a week with no usual
// meal is the first day (C_first).
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FoodDayGate } from '../FoodDayView';
import { FoodDayGate as MainGate } from '../LoMainFoodDayView';
jest.setTimeout(120000);
import { addDays, getTodayString } from '../../../utils/date';
import type { FoodLog } from '../../../types';

const mockGet = jest.fn();
const mockNavigate = jest.fn();
const mockDaily = jest.fn();
const mockMessageCoach = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) }, logApi: { getDaily: (...a: unknown[]) => mockDaily(...a) },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ messageCoach: mockMessageCoach }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));

// FIX-930R2 (LO-930R2 B1 class): a fixed clock, never the real date, set before today is read below. Only Date is
// faked (and keeps ticking); timers stay real.
jest.useFakeTimers({ now: new Date('2026-11-05T12:00:00'), advanceTimers: true, doNotFake: ['nextTick', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'hrtime',
  'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
afterAll(() => jest.useRealTimers());
const today = getTodayString();
const template = (name: string, kcal: number, items: unknown[] = []) => ({
  name, calories_kcal: kcal, protein_g: 30, carbs_g: 20, fats_g: 5, items,
});
const planDay = { date: today, assignments: [{ daily_meal_plan: { name: 'Lean week 2', notes: 'Protein first at lunch.', slots: [
  { id: 'b', slot_label: 'breakfast', order: 0, meal_template: template('Overnight oats', 390) },
  { id: 's', slot_label: 'snack', order: 0, meal_template: template('Greek yogurt and berries', 210, [{ name: 'Greek yogurt', grams: 250 }]) },
  { id: 'd', slot_label: 'dinner', order: 0, meal_template: template('Salmon and rice', 610) },
] } }] };
const log = (id: string, mealType: FoodLog['mealType'], foodName: string, calories: number, planSlotId?: string): FoodLog => ({
  id, userId: 'u', coachId: 'c', date: today, mealType, foodName, calories, protein: 20, carbs: 10, fat: 5,
  quantity: 1, unit: 'serving', createdAt: `${today}T08:00:00.000`, planSlotId,
});
const logs = [log('1', 'breakfast', 'Overnight oats', 390, 'b'), log('2', 'lunch', 'Coffee with milk', 30)];

function serve(plan: unknown, fail = false) {
  mockGet.mockImplementation(async (url: string) => {
    if (url.startsWith('/me/meal-plan/today')) {
      if (fail) throw Object.assign(new Error('Network Error'), { isAxiosError: true });
      return { data: plan };
    }
    if (url === '/v1/clients/me/coach') return { data: { name: 'Jordan Hale' } };
    if (url.startsWith('/assignments/me')) return { data: { items: [], nextCursor: null } };
    throw new Error(`unexpected GET ${url}`);
  });
}


const props = { onDateChange: jest.fn(), onLogPlanned: jest.fn(), onRepeat: jest.fn(), onSomethingElse: jest.fn(), onEditFood: jest.fn(), onPhotoOfMeal: jest.fn(), onPartOf: jest.fn(), onOpenPlanMeal: jest.fn() };
const smoothies = { id: 'smoothies', name: 'Morning smoothies', notes: 'Blend it.', slots: [{ id: 'm', slot_label: 'breakfast', order: 0, meal_template: template('Berry smoothie', 300) }] };
const two = { date: today, assignments: [{ daily_meal_plan: smoothies }, { daily_meal_plan: { ...planDay.assignments[0].daily_meal_plan, id: 'lean' } }] };
const none = { date: today, assignments: [] };
const wk = { data: { items: [{ id: 'w1', scheduled_date: today, scheduled_for: today, assigned_date: today, scheduled_time: '18:00', snapshot: { plan_name: 'Upper body' } }], nextCursor: null } };
const at = (l: FoodLog, hhmm: string, more: object = {}) => ({ ...l, createdAt: `${today}T${hhmm}:00.000`, ...more });
const many = [at(log('1', 'breakfast', 'Eggs', 200), '08:00'), at(log('2', 'breakfast', 'Toast', 90), '08:05'), at(log('3', 'snack', 'Almonds', 180), '10:30'),
  at(log('4', 'lunch', 'Soup', 300), '12:30', { offline: 'waiting' }), at(log('5', 'dinner', 'Fish', 500), '12:45', { offline: 'refused' })];
const week = () => mockDaily.mockImplementation(async () => ({ data: { entries: ['breakfast', 'lunch', 'dinner'].map((m, i) => ({ id: m, meal_type: m, quantity_multiplier: 1, logged_at: `2026-11-01T${['08', '12', '19'][i]}:00:00`, food_item_id: m, food_item: { id: m, name: `Usual ${m}`, calories: 400, protein_g: 20, carbs_g: 10, fat_g: 5 } })) } }));
const states: [string, unknown, object, (() => void)?][] = [
  ['first day, empty', none, { foodLogs: [], eaten: { calories: 0, protein: 0 } }], ['first day, two foods', none, { foodLogs: [log('1', 'breakfast', 'Oats', 390), log('2', 'lunch', 'Coffee', 30)] }],
  ['first day, many, waiting and refused', none, { foodLogs: many }], ['first day, no coach, no target', none, { coached: false, targets: null }], ['first day, over', none, { targets: { calories: 300, protein: 50 } }],
  ['first day, no photo (Android)', none, { onPhotoOfMeal: undefined }], ['plan', planDay, {}], ['plan, waiting and refused', planDay, { foodLogs: many }], ['plan, over', planDay, { targets: { calories: 300, protein: 50 } }],
  ['plan, no target', planDay, { targets: null }], ['two plans', two, {}], ['plan, saving', planDay, { saving: true }], ['usual', none, { coached: false, foodLogs: [] }, week], ['usual, coached', none, { foodLogs: [log('1', 'breakfast', 'Usual breakfast', 390)] }, week],
  ['loading', planDay, { dayLoading: true, ready: false }],
];
async function tree(Gate: typeof FoodDayGate, over: object, press?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={client}>
      <Gate on coached nowMin={13 * 60} selectedDate={today} foodLogs={logs} eaten={{ calories: 420, protein: 40 }} targets={{ calories: 1250, protein: 120 }} ready saving={false}
        notes={<Text>Notes</Text>} water={<Text>Water card</Text>} {...props} {...over}><Text>Classic food log</Text></Gate>
    </QueryClientProvider>);
  await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
  if (press && screen.queryByTestId(press)) await fireEvent.press(screen.getByTestId(press));
  const json = JSON.stringify(view.toJSON());
  await view.unmount();
  return json;
}
beforeEach(() => { jest.clearAllMocks(); mockDaily.mockResolvedValue({ data: { entries: [] } }); });
it.each(states.map((x) => [x[0], x] as const))('today is drawn as on main: %s', async (_name, [what, plan, over, set]) => {
  serve(plan);
  const real = mockGet.getMockImplementation() as (u: string) => Promise<unknown>;
  mockGet.mockImplementation(async (u: string) => (u.startsWith('/assignments/me') ? wk : real(u)));
  set?.();
  for (const press of [undefined, 'food-day-first-breakfast', 'food-day-slot-b']) {
    const main = await tree(MainGate as unknown as typeof FoodDayGate, over, press);
    const now = await tree(FoodDayGate, over, press);
    if (!press) console.log(what, main.length, main.includes('Upper body'), main.includes('food-day-now'), main.includes('Classic'), main === now);
    if (now !== main) { let i = 0; while (now[i] === main[i]) i += 1; console.log('DIFF', what, press, main.slice(Math.max(0, i - 200), i + 300), '\n---NOW---\n', now.slice(Math.max(0, i - 200), i + 300)); }
    expect(now === main).toBe(true);
  }
});
