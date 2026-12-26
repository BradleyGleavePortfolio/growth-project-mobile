/**
 * MEAL-FOODS-PLAN-M: how the phone writes the meals of a day plan. The Add page, the Swap page and a new meal made from
 * either save through here, so every other meal of the plan goes back as it stands.
 * MEAL-PLAN-SAFE-M: a meal whose save got no answer is not put in twice, and a meal that is gone is not replaced by one more.
 */
import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { mealTemplatesApi, type CreateMealTemplateInput, type DailyMealPlan, type DailyMealPlanSlot, type MealTemplate, type SlotLabel } from '../../../api/mealTemplatesApi';
import { useCreateMealTemplate, useUpdateDailyMealPlan, useUpdateMealTemplate } from '../../../hooks/useMealTemplates';
import { httpStatus, planSaveFailed, sortedSlots } from './mealUi';

type SlotPick = Pick<DailyMealPlanSlot, 'meal_template_id' | 'slot_label' | 'order' | 'time_of_day'>;
/** Where a save put a meal, and the row that was tapped for it. */
type Try = SlotPick & { slotId?: string };
/** The meal to be replaced in this plan alone stands there no more: another phone swapped it or took it out. */
class NoLongerThere extends Error {}
/** A place in a day plan: its kind, and the row that stands there; without a row it is a new place. */
export interface PlanPlace { kind: SlotLabel; slotId?: string }

/**
 * MEALPLAN-SLOT-KEEP-M: the server keeps a meal's row, and so the foods a client logged for it, only while its kind
 * and order are sent again (updatePlan, FOODLINK), so every save keeps each meal's own order. A new meal goes after
 * every meal; past the DTO's cap (20) it takes the lowest order no meal uses, then the lowest no meal of its kind uses.
 */
const freeOrder = (kind: SlotLabel, taken: SlotPick[]) => {
  const free = (n: number, same?: boolean) => !taken.some((x) => x.order === n && (!same || x.slot_label === kind));
  const top = Math.max(-1, ...taken.map((x) => x.order)) + 1;
  const tries = [top, ...Array.from({ length: 21 }, (_, n) => n)].filter((n) => n <= 20);
  return tries.find((n) => free(n)) ?? tries.find((n) => free(n, true)) ?? top;
};

/** 7: a meal goes with its time when it has one: the server clears a time that is not sent. */
const sent = ({ meal_template_id, slot_label, order, time_of_day }: SlotPick) => ({ meal_template_id, slot_label, order, ...(time_of_day ? { time_of_day } : null) });

/** The row where a try put its meal. */
const isAt = (x: DailyMealPlanSlot, at?: SlotPick) =>
  !!at && x.meal_template_id === at.meal_template_id && x.slot_label === at.slot_label && x.order === at.order;

/**
 * The plan's meals with this one in its place. A Swap keeps the meal's order, and its time while the kind stays; moved to a
 * kind that already holds that order, it takes a free one. A place that is gone from the plan meanwhile is a new one, unless
 * it stands where the last try put it (`tried`): the plan took it and only the answer was lost. In place of a certain meal
 * (`was`, 4) it goes where that meal stands now, and keeps the kind it has there; a meal that is gone is not replaced.
 */
function inPlace(slots: DailyMealPlanSlot[], meal_template_id: string, place: PlanPlace, tried?: SlotPick, was?: string): { mine: SlotPick; all: SlotPick[] } {
  const old = slots.find((x) => x.id === place.slotId && (!was || x.meal_template_id === was))
    ?? slots.find((x) => isAt(x, tried))
    ?? slots.find((x) => x.meal_template_id === was);
  if (was && !old) throw new NoLongerThere();
  const kind = (was && old?.slot_label) || place.kind;
  const others = slots.filter((x) => x !== old);
  const order = old && !others.some((x) => x.slot_label === kind && x.order === old.order) ? old.order : freeOrder(kind, others);
  const mine = { meal_template_id, slot_label: kind, order, time_of_day: old?.slot_label === kind ? old.time_of_day : null };
  return { mine, all: old ? slots.map((x) => (x === old ? mine : x)) : [...slots, mine] };
}

/** 5: a meal was made and the plan did not take it. */
const notThereYet = (err: unknown) => {
  const why = err instanceof NoLongerThere ? '' : httpStatus(err) === 404 ? 'The plan may have been archived on another device.' : planSaveFailed(err).replace('That did not save. ', '');
  return `The meal is saved, but it is not in the day plan yet. ${why}`.trim();
};

/**
 * The write. The server takes the whole list, so the plan is read again first and the change is made in what stands there
 * now: what the coach did on another phone meanwhile stays. It is asked once: the coach waits, and can tap again. `made` tells the words that the meal was just made for it.
 */
export function usePlanSlots(planId = '') {
  const qc = useQueryClient();
  const update = useUpdateDailyMealPlan();
  const tried = useRef<SlotPick>(undefined);
  const lastTry = ['meal-plan-try', planId]; // for the pages opened after this one, until a save lands or the cache drops it (ten minutes)
  const read = () => qc.fetchQuery<DailyMealPlan>({ queryKey: ['daily-meal-plans', planId], queryFn: () => mealTemplatesApi.getPlan(planId).then((r) => r.data), staleTime: 0, retry: false });
  const { mutateAsync, isPending, error, variables, reset } = useMutation({
    mutationFn: async ({ next }: { next: (slots: DailyMealPlanSlot[]) => SlotPick[]; made?: boolean }) => {
      await update.mutateAsync({ id: planId, input: { slots: next(sortedSlots(await read())).map(sent) } });
      qc.removeQueries({ queryKey: lastTry });
    },
  });
  const look = useMutation({
    mutationFn: async (was: string) => {
      const plan = await read().catch(() => undefined); // not read: the write reads it again, and says why when it cannot
      if (!plan || plan.slots.some((x) => x.meal_template_id === was)) return;
      void qc.invalidateQueries({ queryKey: ['daily-meal-plans'], exact: true }); // the next question (4) knows it
      throw new NoLongerThere(`This meal is no longer in ${plan.name}. Nothing was changed.`);
    },
  });
  /** Where the last try put a meal: one of this page, or of an earlier page for the same row or for the same meal at the same kind. */
  const lastPlace = ({ slotId, kind }: Partial<PlanPlace>, mealId?: string) => {
    const before = qc.getQueryData<Try>(lastTry);
    const same = before && ((slotId && before.slotId === slotId) || (before.meal_template_id === mealId && before.slot_label === kind));
    return tried.current ?? (same ? before : undefined);
  };
  return {
    isPending: isPending || look.isPending,
    reset: () => { reset(); look.reset(); },
    said: look.error ? look.error.message : error ? (variables?.made ? notThereYet(error) : planSaveFailed(error)) : undefined,
    /** Before a new meal is made for the place of `was` alone: is `was` still in the plan? Refused when it is not. */
    look: look.mutateAsync,
    put: (mealId: string, place: PlanPlace, made?: boolean, was?: string) => mutateAsync({ made, next: (slots) => {
      const { mine, all } = inPlace(slots, mealId, place, lastPlace(place, mealId), was);
      tried.current = mine;
      qc.setQueryData<Try>(lastTry, { ...mine, slotId: place.slotId });
      return all;
    } }),
    remove: (slotId: string) => mutateAsync({ next: (slots) => slots.filter((x) => x.id !== slotId && !isAt(x, lastPlace({ slotId }))) }),
  };
}

/** 8: the coach's day plans for the question of point 4: read first when they are not read yet or old (as useDailyMealPlans). */
export function useReadPlans() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => qc.fetchQuery<DailyMealPlan[]>({ queryKey: ['daily-meal-plans'], queryFn: () => mealTemplatesApi.listPlans().then((r) => r.data), staleTime: 5 * 60 * 1000, retry: false }) });
}

/**
 * 5: a new meal that is made once. When the save after it fails, the next one goes on with that same meal, with what the
 * coach changed meanwhile. `of` is what it is made of: another food is another meal. `like` (4) is the meal it is a copy of:
 * an option that was archived and a recipe that is gone stay behind, as no client sees them and a new meal may not have them.
 */
export function useNewMeal() {
  const qc = useQueryClient();
  const create = useCreateMealTemplate();
  const change = useUpdateMealTemplate();
  const made = useRef(new Map<string | undefined, { id: string; as: string }>());
  return useMutation({
    mutationFn: async ({ input: asked, of, like }: { input: CreateMealTemplateInput; of?: string; like?: MealTemplate }) => {
      const live = like && await qc.fetchQuery<MealTemplate[]>({ queryKey: ['meal-templates'], queryFn: () => mealTemplatesApi.listTemplates().then((r) => r.data), staleTime: 0, retry: false });
      const gone = live?.some((m) => m.id === like?.id && !m.recipe_id) && asked.recipe_id === like?.recipe_id;
      const input = live ? { ...asked, swap_template_ids: asked.swap_template_ids?.filter((id) => live.some((m) => m.id === id)), ...(gone ? { recipe_id: null } : null) } : asked;
      const as = JSON.stringify(input);
      const before = made.current.get(of);
      const id = before?.id ?? (await create.mutateAsync(input)).id;
      // Without foods the request names none; the ones it was made with go.
      if (before && before.as !== as) await change.mutateAsync({ id, input: { items: [], ...input } });
      made.current.set(of, { id, as });
      return id;
    },
  });
}
