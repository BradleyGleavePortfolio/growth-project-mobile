/**
 * ROMAN-LOGS-M: the box in Roman's chat that logs a meal after Confirm. The server fills it (growth-project-backend
 * src/copilot/log-box.ts, LogBoxView): the foods come from the food list and every number from the food; Roman logs nothing.
 * Read leniently: a box this build cannot draw whole reads as no box, and the message's own words show.
 */
import { z } from 'zod';
import api from '../services/api';
import type { RawFoodItem } from '../utils/log/mapFoodItem';

/** The chat's number in the list of `x-roman-copilot`; Path Copilot keeps its own `1`. An older server knows only `1`. */
export const ROMAN_LOG_BOX_HEADER = { 'x-roman-copilot': '5' } as const;

const num = z.number().finite();
const SaveSchema = z.object({
  food_item_id: z.string().min(1), quantity_multiplier: num.positive(), original_quantity: num.positive(), original_unit: z.string().min(1),
});
/** So much of a food: its words, its numbers, and what POST /log/food gets for it. */
const PortionSchema = z.object({
  label: z.string(), quantity: num, unit: z.string(), grams: num.nullable(), kcal: num, protein_g: num, carbs_g: num, fat_g: num, save: SaveSchema.nullable(),
});
const SOURCES = ['usda', 'label', 'open_food_facts', 'restaurant', 'own'] as const;
const FoodSchema = PortionSchema.extend({
  name: z.string().min(1),
  brand: z.string().nullable().catch(null),
  source: z.enum(SOURCES).nullable().catch(null),
  /** The food as GET /foods/search gives it; null on a logged line. */
  item: z.record(z.string(), z.unknown()).nullable().catch(null).transform((v) => v as unknown as RawFoodItem | null),
});
const LineSchema = z.object({
  /** `{message id}:{line}`: the entry's one-time key (client_uuid). */
  key: z.string().min(1).max(100),
  entry_id: z.string().nullable(),
  removed: z.boolean(),
  /** The client's word for the food. */
  asked: z.string().min(1),
  status: z.enum(['ready', 'choose', 'ask_amount', 'not_found']),
  amount_said: z.boolean(),
  vague: z.string().nullable(),
  food: FoodSchema.nullable(),
  options: z.array(FoodSchema),
  measures: z.array(PortionSchema),
});
const BoxSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.literal('log'),
  state: z.enum(['waiting', 'part', 'done', 'dismissed', 'expired']),
  replaces_text: z.boolean(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  meal: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  lines: z.array(LineSchema).min(1).max(8),
});

export type LogPortion = z.infer<typeof PortionSchema>;
export type LogFood = z.infer<typeof FoodSchema>;
export type LogSource = (typeof SOURCES)[number];
export type LogBoxLine = z.infer<typeof LineSchema>;
/** `readAt`: when the phone asked for it. What the phone itself saved or undid after that moment is newer than the box. */
export type RomanLogBox = z.infer<typeof BoxSchema> & { readAt: number };

/** The box of a done frame's or a message's `copilot`, or undefined. */
export function logBoxOf(copilot: unknown, readAt: number): RomanLogBox | undefined {
  const box = BoxSchema.safeParse((copilot as { box?: unknown } | null | undefined)?.box);
  // A line that is ready has a food with what a save sends: without it Confirm would leave that food out in silence.
  return box.success && box.data.lines.every((l) => l.status !== 'ready' || !!l.entry_id || !!l.food?.save) ? { ...box.data, readAt } : undefined;
}

/** "Not now" for the whole box, or "Remove" with the numbers of the lines. Nothing was logged, so a failure changes nothing. */
export const dismissLogBox = (id: string, lines?: number[]) =>
  api.post(`/client/copilot/boxes/${encodeURIComponent(id)}/dismiss`, lines ? { lines } : {});
