/**
 * BOWL-PAGES: which picture stands for a part, and where it lies in the meal. Only the look: the rules and the numbers come from
 * the menu (lib/builtMeal). A part without its own picture gets the plain one of its kind, a start without one a bowl.
 */
import type { ImageSourcePropType } from 'react-native';
import { amountOf, startOf, stepsOf } from '../../lib/builtMeal/rules';
import type { BuiltMeal, Menu, MenuPart, MenuStart, PartKind } from '../../lib/builtMeal/types';
import { BASE, HEAP, SHORT_STRIP, STRIP, TRAY } from './pictures';

/** Two names for one picture. */
const SAME: Record<string, string | undefined> = {
  grilled_chicken: 'chicken', avocado_smashed: 'guacamole', oil_and_vinegar: 'olive_oil', tomato: 'tomatoes', pepper_jack: 'pepperjack',
  barbeque: 'bbq', ranch: 'herb_ranch', bun_unbuttered: 'bun_white', grilled_filet: 'filet_grilled', grilled_filet_cold: 'filet_grilled', spicy_filet_cold: 'filet_spicy',
};
const PLAIN: Record<PartKind, { tray: string; heap: string; strip: string }> = {
  meat: { tray: 'steak', heap: 'steak', strip: 'roast_beef' },
  cheese: { tray: 'cheese', heap: 'cheese', strip: 'provolone' },
  vegetable: { tray: 'romaine', heap: 'romaine', strip: 'lettuce' },
  sauce: { tray: 'plain_sauce', heap: 'honey_vinaigrette', strip: 'mayonnaise' },
  grain: { tray: 'white_rice', heap: 'white_rice', strip: 'lettuce' },
  bean: { tray: 'pinto_beans', heap: 'pinto_beans', strip: 'lettuce' },
  bread: { tray: 'plain_sauce', heap: 'tortilla_strips', strip: 'lettuce' },
  bowl: { tray: 'romaine', heap: 'romaine', strip: 'lettuce' },
  none: { tray: 'plain_sauce', heap: 'romaine', strip: 'lettuce' },
};

const under = (key: string): string => key.replace(/-/g, '_');
const kindOf = (kind: PartKind) => PLAIN[kind] ?? PLAIN.vegetable;
/** The part's own picture in one family, under its art or its key. */
function own<T>(family: Record<string, T | undefined>, key: string, part: MenuPart): T | undefined {
  const art = under(part.art ?? key);
  return family[art] ?? family[SAME[art] ?? ''];
}

/** How a part looks in a tray; on a dark ground when it is one whole thing (a bread). Null: something taken away. */
export function trayOf(menu: Menu, key: string): { at: ImageSourcePropType; whole?: true } | null {
  const part = menu.parts[key];
  if (!part || part.kind === 'none') return null;
  const at = TRAY[`${under(menu.key)}_${under(key)}`] ?? own(TRAY, key, part);
  if (at) return { at };
  if (part.kind !== 'bread') return { at: TRAY[kindOf(part.kind).tray]! };
  return { at: BASE[`loaf_${under(part.art ?? key)}`] ?? own(BASE, key, part) ?? BASE.loaf_italian!, whole: true };
}

// ─── The meal ─────────────────────────────────────────────────────────────

/** One picture, in the units of the drawing (its middle and its size). `inside`: it does not hang over the edge of the bowl. */
export interface Layer { key: string; at: ImageSourcePropType; x: number; y: number; w: number; h: number; inside?: true; flip?: true }
/** `top`: the room above that a taller meal will need. */
export interface Layers { w: number; h: number; top: number; layers: Layer[] }

type Shape = 'bowl' | 'tortilla' | 'tacos' | 'quesadilla' | 'long' | 'short';
const SHAPE: Record<string, Shape | undefined> = { burrito: 'tortilla', '6-inch': 'short', 'cool-wrap': 'short', tacos: 'tacos', quesadilla: 'quesadilla', sub: 'long', wrap: 'long', sandwich: 'short' };
const shapeOf = (start: MenuStart): Shape => SHAPE[start.key] ?? SHAPE[start.noun] ?? 'bowl';

/** What a start already has in it, from the bottom up. Only for the picture. */
const HAS: Record<string, string[] | undefined> = {
  'chicken-sandwich': ['pickles', 'filet'],
  deluxe: ['pickles', 'filet', 'american', 'tomatoes', 'lettuce'],
  'spicy-sandwich': ['pickles', 'filet_spicy'],
  'spicy-deluxe': ['pickles', 'filet_spicy', 'pepperjack', 'tomatoes', 'lettuce'],
  'grilled-sandwich': ['filet_grilled', 'tomatoes', 'lettuce'],
  'grilled-club': ['filet_grilled', 'colby_jack', 'bacon', 'tomatoes', 'lettuce'],
  'cool-wrap': ['filet_grilled', 'colby_jack', 'lettuce'],
  cobb: ['corn_mix', 'tomatoes', 'egg_slices', 'bacon_bits', 'nuggets', 'cheese'],
  southwest: ['corn_mix', 'tomatoes', 'spicy_filet_cold', 'cheese', 'tortilla_strips'],
  market: ['berries', 'blue_cheese', 'grilled_filet_cold'],
};
/** What of HAS a step swaps or takes away. */
const SWAPS: Record<string, RegExp | undefined> = { cheese: /american|jack|^cheese/, chicken: /filet|nuggets/ };
const TAKES: Record<string, string | undefined> = { 'no-tortilla-strips': 'tortilla_strips', 'no-blue-cheese': 'blue_cheese' };

/** Where a heap lies in the bowl, as shares of its food; what has no place of its own takes the next free one. */
const SPOT: Record<string, [number, number] | undefined> = {
  fajita_veggies: [0.76, 0.06], corn_salsa: [0.5, 0.56], tomato_salsa: [-0.02, 0.72], guacamole: [-0.55, 0.5], red_salsa: [-0.82, 0.04], green_salsa: [0.12, 0.33],
  sour_cream: [-0.27, 0.1], cheese: [0.42, 0.14], queso_blanco: [0.05, -0.15], romaine: [0.02, -0.72], white_rice: [-0.42, 0.34], brown_rice: [-0.42, 0.34], black_beans: [0.46, 0.36],
  pinto_beans: [0.46, 0.36], honey_vinaigrette: [0.06, 0.02], corn_mix: [0.5, 0.42], tomatoes: [-0.05, 0.66], egg_slices: [-0.6, 0.22], bacon_bits: [0.62, -0.2], berries: [0.42, 0.34], blue_cheese: [-0.5, 0.42], tortilla_strips: [0.1, 0.06],
};
const FREE: [number, number][] = [[0.02, 0.08], [-0.66, -0.06], [0.6, -0.12], [0, 0.6], [-0.5, 0.52], [0.5, 0.52], [0, -0.7]];
/** What lies under what. */
const DEPTH = ['white_rice', 'brown_rice', 'black_beans', 'pinto_beans', 'romaine', 'red_salsa', 'fajita_veggies', 'corn_salsa', 'corn_mix', 'tomato_salsa', 'tomatoes', 'green_salsa', 'egg_slices', 'bacon_bits', 'berries',
  '*', 'guacamole', 'queso_blanco', 'sour_cream', 'honey_vinaigrette', 'blue_cheese', 'cheese', 'tortilla_strips'];
const depth = (art: string): number => { const i = DEPTH.indexOf(art); return i < 0 ? DEPTH.indexOf('*') : i; };
const SIZE = { half: 0.8, normal: 1, double: 1.22 } as const;

interface Filling { key: string; art: string; kind: PartKind; size: number }

/** What the meal holds: the start's own parts without what was swapped or taken away, and then the picks in the order of the counter. */
function fillings(menu: Menu, meal: BuiltMeal, family: Record<string, unknown>, plain: 'heap' | 'strip'): Filling[] {
  let has = HAS[meal.start] ?? [];
  const picks: Filling[] = [];
  for (const step of stepsOf(menu, meal)) {
    for (const row of step.groups.flatMap((g) => g.parts)) {
      const pick = meal.picks.find((p) => p.part === row.part);
      const part = menu.parts[row.part];
      if (!pick || !part || part.kind === 'bread') continue;
      const taken = SWAPS[step.key];
      if (step.comes_with && taken) has = has.filter((art) => !taken.test(art));
      if (part.kind === 'none') { has = has.filter((art) => art !== TAKES[row.part]); continue; }
      const art = under(part.art ?? row.part);
      const found = family[art] ? art : SAME[art];
      picks.push({ key: row.part, art: found && family[found] ? found : kindOf(part.kind)[plain], kind: part.kind, size: SIZE[amountOf(menu, meal, row.part)] });
    }
  }
  return [...has.map((art): Filling => ({ key: `has-${art}`, art, kind: /filet|nuggets/.test(art) ? 'meat' : 'vegetable', size: 1 })), ...picks];
}

/** The food reaches this far from the middle of a bowl of 200. */
export const FOOD = 84.5;
/** A heap's picture is this much wider than the heap. */
const ROOM = 1.6;

function inBowl(menu: Menu, meal: BuiltMeal, start: MenuStart, tortilla: boolean): Layer[] {
  const whole = (key: string, name: string): Layer => ({ key, at: BASE[name]!, x: 100, y: 100, w: 200, h: 200 });
  const all = fillings(menu, meal, HEAP, 'heap');
  // On an open tortilla the edge stays free to fold.
  const reach = FOOD * (tortilla ? 0.86 : 1);
  const meats = all.filter((f) => f.kind === 'meat').length;
  let free = 0; let meat = 0;
  const heaps = all.map((f) => {
    const { at, r } = HEAP[f.art]!;
    let [x, y] = SPOT[f.art] ?? [0, 0];
    let size = f.size;
    if (f.kind === 'meat') {
      [x, y] = meats === 1 ? [-0.2, -0.46] : ([[-0.44, -0.44], [0.38, -0.5]][meat] ?? FREE[free++ % FREE.length]);
      meat += 1;
      // A shared portion fills its own side.
      if (meats > 1) size = Math.max(1, size);
    } else if (r > 0.6) { [x, y] = [0, 0]; } else if (!SPOT[f.art]) { [x, y] = FREE[free++ % FREE.length]; }
    const side = 2 * r * reach * ROOM * size;
    return { layer: { key: f.key, at, x: 100 + x * reach, y: 100 + y * reach, w: side, h: side, ...(tortilla ? null : { inside: true as const }) }, z: r > 0.6 ? 99 : depth(f.art) };
  }).sort((a, b) => a.z - b.z).map((h) => h.layer);
  return [whole('dish', tortilla ? 'tortilla' : 'bowl'), ...(start.kind === 'vegetable' ? [whole('bed', 'bed_greens')] : []), ...heaps, ...(tortilla ? [] : [whole('shade', 'bowl_shade')])];
}

function inTacos(menu: Menu, meal: BuiltMeal, start: MenuStart): Layers {
  const n = Math.min(3, Math.max(1, meal.count ?? start.count?.normal ?? 3));
  const shell = /crisp|corn/i.test(`${start.key} ${start.portion}`) ? 'crispy' : 'soft';
  const heaps = fillings(menu, meal, HEAP, 'heap').sort((a, b) => depth(a.art) - depth(b.art)).slice(0, 5);
  const layers = Array.from({ length: n }, (_, i) => {
    const x = n === 1 ? 60 : 60 + (i * 88) / (n - 1); const y = 50 + (i % 2 ? 0 : 7);
    const side = (half: 'back' | 'front'): Layer => ({ key: `${half}-${i}`, at: BASE[`${shell}_${half}`]!, x, y, w: 120, h: 80 });
    return [side('back'), ...heaps.map((f, k): Layer => {
      const t = heaps.length === 1 ? 0 : (k / (heaps.length - 1)) * 2 - 1;
      const w = (heaps.length === 1 ? 74 : 58) * f.size;
      return { key: `${f.key}-${i}`, at: HEAP[f.art]!.at, x: x + 2 + t * 23, y: y - 11 + Math.abs(t) * 7, w, h: w };
    }), side('front')];
  }).flat();
  return { w: n === 1 ? 120 : 208, h: 100, top: 0, layers };
}

/** From the side: each part lifts what lies over it. */
function inBread(menu: Menu, meal: BuiltMeal, start: MenuStart, long: boolean): Layers {
  const w = long ? 200 : 112;
  const strips = long ? STRIP : SHORT_STRIP;
  const bun = start.noun === 'sandwich';
  const parts = fillings(menu, meal, strips, 'strip').filter((f) => strips[f.art]);
  // Sauce over all of it, whatever step it came from.
  const order = [...parts.filter((f) => f.kind !== 'sauce'), ...parts.filter((f) => f.kind === 'sauce')];
  const rises = order.map((f) => strips[f.art]!.rise * f.size);
  const sum = rises.reduce((a, b) => a + b, 0);
  const press = Math.min(1, (long ? 42 : 40) / (sum || 1));
  const bread = meal.picks.map((p) => p.part).find((key) => menu.parts[key]?.kind === 'bread');
  const name = bread ? under(menu.parts[bread].art ?? bread) : bun ? (start.portion.startsWith('Multigrain') || start.key.startsWith('grilled') ? 'bun_multigrain' : 'bun_white') : 'italian';
  const open = meal.picks.some((p) => p.part === 'bun-none');
  const bunArt = SAME[name] ?? name;
  const top = bun ? BASE[bunArt] ?? BASE.bun_white! : BASE[`top_${long ? '' : 'short_'}${start.noun === 'wrap' ? 'flatbread' : name}`] ?? BASE[`top_${long ? '' : 'short_'}italian`]!;
  const wrap = start.noun === 'wrap';
  const floor = bun ? BASE[bunArt.replace('bun_', 'heel_')] ?? BASE.heel_white! : wrap ? top : BASE[long ? 'bottom_long' : 'bottom_short']!;
  const [topH, floorH] = [bun ? 48 : 42, bun ? 20 : 25];
  // The bottom stays where it is; what is added grows upwards.
  const y0 = topH + (long ? 42 : 40);
  let up = 0;
  const layers: Layer[] = open ? [] : [{ key: 'floor', at: floor, x: w / 2, y: y0 + floorH / 2, w, h: floorH, ...(wrap ? { flip: true as const } : null) }];
  order.forEach((f, i) => {
    layers.push({ key: f.key, at: strips[f.art]!.at, x: w / 2, y: y0 + 5 - up - 7, w, h: 30 });
    up += rises[i] * press;
  });
  if (!open) layers.push({ key: 'top', at: top, x: w / 2, y: y0 + 3 - up - topH / 2, w, h: topH });
  return { w, h: y0 + floorH, top: open ? y0 - 20 - up : y0 + 3 - up - topH, layers };
}

/** The whole meal as pictures, from the bottom to the top; without a meal the empty one of the chain's first start. */
export function layersOf(menu: Menu, meal?: BuiltMeal): Layers {
  const start = (meal && startOf(menu, meal)) ?? menu.start.choices.find((s) => s.kind === 'bowl' || shapeOf(s) === 'long') ?? menu.start.choices[0];
  const shown = meal && startOf(menu, meal) ? meal : { start: start.key, picks: [] };
  const shape = shapeOf(start);
  if (shape === 'tacos') return inTacos(menu, shown, start);
  if (shape === 'long' || shape === 'short') return inBread(menu, shown, start, shape === 'long');
  if (shape === 'quesadilla') {
    // The meat is folded into it; the sides lie in front.
    const sides = inBowl(menu, shown, start, false).filter((l) => l.inside && menu.parts[l.key]?.kind !== 'meat').map((l) => ({ ...l, x: 100 + (l.x - 100) * 0.86, y: 128 + (l.y - 100) * 0.42, w: l.w * 0.72, h: l.h * 0.72 }));
    return { w: 200, h: 200, top: 0, layers: [{ key: 'dish', at: BASE.bowl!, x: 100, y: 100, w: 200, h: 200 }, { key: 'wedges', at: BASE.quesadilla!, x: 100, y: sides.length ? 74 : 98, w: 150, h: 95 }, ...sides, { key: 'shade', at: BASE.bowl_shade!, x: 100, y: 100, w: 200, h: 200 }] };
  }
  return { w: 200, h: 200, top: 0, layers: inBowl(menu, shown, start, shape === 'tortilla') };
}

/** A start on its tile: its own food when it is one ("Supergreens"), else what it is built in. */
export function startLook(start: MenuStart): { at: ImageSourcePropType; whole?: true } | null {
  const shape = shapeOf(start);
  if (shape === 'tortilla' || start.noun === 'wrap') return { at: BASE.rolled!, whole: true };
  if (shape === 'quesadilla') return { at: BASE.quesadilla!, whole: true };
  return start.kind === 'vegetable' && start.noun === 'bowl' ? { at: TRAY[under(start.key)] ?? TRAY.romaine! } : null;
}
