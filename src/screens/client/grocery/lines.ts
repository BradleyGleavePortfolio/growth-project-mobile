/**
 * GROCERY-PAGE-M: the rows of the list as the lines of the page. Rows that came from a recipe or a plan and name one food are one
 * line, ticked and not ticked apart; a row a person typed is a line of its own, never read, joined or changed.
 */
import { longest, readRow, sumWords, toBuy, typedWords, type Food } from './amounts';
import { groupOf, nameKey, SHOP_GROUPS, type ShopGroup } from './shopGroups';

export interface ListItem {
  id: string;
  name: string;
  quantity: number;
  unit?: string | null;
  is_checked: boolean;
  added_at: string;
  source_recipe_id?: string | null;
  /** The meal of a coach's plan it was added from. */
  source_plan_slot_id?: string | null;
  /** The plan it came with (ROMAN-MEAL-DRAFT-BE; a server without it sends none). */
  plan_assignment_id?: string | null;
  list_type?: 'grocery' | 'shopping';
  /** SHOP-V1-M: a row of the one list comes read, in the portion of its meal. */
  food?: Food;
}

export interface GroceryLine {
  key: string;
  name: string;
  amount: string | null;
  checked: boolean;
  typed: boolean;
  group: ShopGroup;
  rows: ListItem[];
  /** The recipes it is for, by id, and 'plan'. */
  from: string[];
}

export const PLAN = 'plan';
/** What put the row on the list: a recipe's id, the plan, or nobody but the client. */
export const sourceOf = (row: ListItem) => row.source_recipe_id || (row.source_plan_slot_id || row.plan_assignment_id ? PLAN : null);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const byName = (a: GroceryLine, b: GroceryLine) => { const [x, y] = [a.name.toLowerCase(), b.name.toLowerCase()]; return x < y ? -1 : x > y ? 1 : 0; };

/** Typed lines first, in the server's order (the newest on top), then the foods A to Z: to get, then ticked. */
export function linesOf(items: ListItem[]): GroceryLine[] {
  const typed: GroceryLine[] = [];
  const foods = new Map<string, { row: ListItem; food: Food }[]>();
  for (const row of items) {
    if (!sourceOf(row)) {
      typed.push({ key: row.id, name: row.name, amount: typedWords(row.quantity, row.unit), checked: row.is_checked, typed: true, group: 'Other', rows: [row], from: [] });
      continue;
    }
    const food = row.food ?? readRow(row, !!row.source_recipe_id);
    const key = `${row.is_checked ? 'checked' : 'to-get'}:${nameKey(food.name)}`;
    foods.set(key, [...(foods.get(key) ?? []), { row, food }]);
  }
  const added = [...foods].map(([key, same]): GroceryLine => {
    const its = same.map(({ food }) => food);
    const { name, amount } = same.some(({ row }) => row.food) ? toBuy(its) : { name: longest(its), amount: sumWords(its) };
    return { key, name: capital(name), amount, checked: same[0].row.is_checked, typed: false, group: groupOf(name),
      rows: same.map(({ row }) => row), from: [...new Set(same.map(({ row }) => sourceOf(row) as string))].sort() };
  });
  const all = [...typed, ...added.sort(byName)];
  return [...all.filter((line) => !line.checked), ...all.filter((line) => line.checked)];
}

/** From this many lines on, ticked ones too, a list stands in the groups of a shop: ticking never changes how it stands. What a
 *  person typed stands on top, as in a short list: it lands under the field it was typed in. */
const GROUPS_FROM = 12;

export function sectionsOf<L extends GroceryLine>(lines: L[]): { title: string; lines: L[] }[] {
  const toGet = lines.filter((line) => !line.checked);
  const grouped = lines.length >= GROUPS_FROM && lines.some((line) => !line.typed);
  const sections = grouped
    ? [{ title: 'Added by you', lines: toGet.filter((line) => line.typed) },
      ...[...Object.keys(SHOP_GROUPS), 'Other'].map((title) => ({ title, lines: toGet.filter((line) => !line.typed && line.group === title) }))]
    : [{ title: 'To get', lines: toGet }];
  return [...sections, { title: 'Checked', lines: lines.filter((line) => line.checked) }].filter((section) => section.lines.length > 0);
}

/** Each recipe on the list, and the plan: how many foods stand here because of it, and its own rows. */
export function sourcesOf(lines: GroceryLine[]): { id: string; foods: number; rows: string[] }[] {
  return [...new Set(lines.flatMap((line) => line.from))].sort().map((id) => {
    const its = lines.filter((line) => line.from.includes(id));
    return { id, foods: its.length, rows: its.flatMap((line) => line.rows.filter((row) => sourceOf(row) === id).map((row) => row.id)) };
  });
}
