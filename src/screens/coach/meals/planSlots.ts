/**
 * MEAL-FOODS-PLAN-M: how the phone writes the meals of a day plan. The Add page, the Swap page and a new meal made from
 * either save through here, so every other meal of the plan goes back as it stands.
 */
import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { mealTemplatesApi, type CreateMealTemplateInput, type DailyMealPlan, type DailyMealPlanSlot, type SlotLabel } from '../../../api/mealTemplatesApi';
import { useCreateMealTemplate, useUpdateDailyMealPlan, useUpdateMealTemplate } from '../../../hooks/useMealTemplates';
import { httpStatus, planSaveFailed, sortedSlots } from './mealUi';

type SlotPick = Pick<DailyMealPlanSlot, 'meal_template_id' | 'slot_label' | 'order' | 'time_of_day'>;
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

/**
 * The plan's meals with this one in its place. A Swap keeps the meal's order, and its time while the kind stays; moved to a
 * kind that already holds that order, it takes a free one. A place that is gone from the plan meanwhile is a new one, unless
 * it stands where the last try put it (`tried`): the plan took it and only the answer was lost.
 */
function inPlace(slots: DailyMealPlanSlot[], meal_template_id: string, { kind, slotId }: PlanPlace, tried?: SlotPick): { mine: SlotPick; all: SlotPick[] } {
  const old = slots.find((x) => x.id === slotId)
    ?? slots.find((x) => tried && x.meal_template_id === tried.meal_template_id && x.slot_label === tried.slot_label && x.order === tried.order);
  const others = slots.filter((x) => x !== old);
  const order = old && !others.some((x) => x.slot_label === kind && x.order === old.order) ? old.order : freeOrder(kind, others);
  const mine = { meal_template_id, slot_label: kind, order, time_of_day: old?.slot_label === kind ? old.time_of_day : null };
  return { mine, all: old ? slots.map((x) => (x === old ? mine : x)) : [...slots, mine] };
}

/** 5: a meal was made and the plan did not take it. */
const notThereYet = (err: unknown) => `The meal is saved, but it is not in the day plan yet. ${httpStatus(err) === 404
  ? 'The plan may have been archived on another device.' : planSaveFailed(err).replace('That did not save. ', '')}`;

/**
 * The write. The server takes the whole list, so the plan is read again first and the change is made in what stands there
 * now: what the coach did on another phone meanwhile stays. It is asked once: the coach waits, and can tap again. `made` tells the words that the meal was just made for it.
 */
export function usePlanSlots(planId = '') {
  const qc = useQueryClient();
  const update = useUpdateDailyMealPlan();
  const tried = useRef<SlotPick>(undefined);
  const { mutateAsync, isPending, error, variables, reset } = useMutation({
    mutationFn: async ({ next }: { next: (slots: DailyMealPlanSlot[]) => SlotPick[]; made?: boolean }) => {
      const plan = await qc.fetchQuery<DailyMealPlan>({ queryKey: ['daily-meal-plans', planId], queryFn: () => mealTemplatesApi.getPlan(planId).then((r) => r.data), staleTime: 0, retry: false });
      await update.mutateAsync({ id: planId, input: { slots: next(sortedSlots(plan)).map(sent) } });
    },
  });
  return {
    isPending,
    reset,
    said: error ? (variables?.made ? notThereYet(error) : planSaveFailed(error)) : undefined,
    put: (mealId: string, place: PlanPlace, made?: boolean) => mutateAsync({ made, next: (slots) => {
      const { mine, all } = inPlace(slots, mealId, place, tried.current);
      tried.current = mine;
      return all;
    } }),
    remove: (slotId: string) => mutateAsync({ next: (slots) => slots.filter((x) => x.id !== slotId) }),
  };
}

/**
 * 5: a new meal that is made once. When the save after it fails, the next one goes on with that same meal, with what the
 * coach changed meanwhile. `of` is what it is made of: another food is another meal.
 */
export function useNewMeal() {
  const create = useCreateMealTemplate();
  const change = useUpdateMealTemplate();
  const made = useRef(new Map<string | undefined, { id: string; as: string }>());
  return useMutation({
    mutationFn: async ({ input, of }: { input: CreateMealTemplateInput; of?: string }) => {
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
