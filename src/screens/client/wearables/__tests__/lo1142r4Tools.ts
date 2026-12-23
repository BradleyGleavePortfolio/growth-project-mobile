import { Dimensions, StyleSheet } from 'react-native';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

export type Size = { width: number; height: number; fontScale: number };
export const ends = (p: Placed) => p.y + p.height;
export const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
export const flat = (p: Part) => (StyleSheet.flatten(p.props.style as object) ?? {}) as Record<string, unknown>;
export const setWindow = (s: Size) => { const w = { ...s, scale: 3 }; Dimensions.set({ window: w, screen: w }); };
/** The open sheet or question alone, out of the whole drawn tree. */
export function modalOf(tree: unknown): Part | null {
  const walk = (n: Part | string | null): Part | null => {
    if (n == null || typeof n === 'string') return null;
    if (n.type === 'Modal') return n;
    for (const c of n.children ?? []) { const f = walk(c); if (f) return f; }
    return null;
  };
  return Array.isArray(tree) ? tree.map((t) => walk(t as Part)).find(Boolean) ?? null : walk(tree as Part);
}
export const place = (m: Part, s: Size) => onPhone([m], s);
export type Seen = {
  all: Placed[]; buttons: Placed[]; alert?: Placed; box?: Placed; card: Placed; words?: Placed;
  under: number; gap: number | null; sight: number | null; edge: number; lines: number | null; wordsLeft: number | null;
};
const HOLDER = /^(Dismiss|Cancel, keep .* connected)$/;
/** What a person has before the eyes: buttons, the answer and how much of it, and the room between. */
export function look(m: Part, s: Size): Seen {
  const all = place(m, s);
  const card = all.find((a) => ['92%', '100%'].includes(String(flat(a.part).maxHeight)))!;
  const inside = all.slice(all.indexOf(card) + 1);
  const buttons = inside.filter((a) => a.part.props.accessibilityRole === 'button');
  const alert = inside.find((a) => a.part.props.accessibilityRole === 'alert');
  const box = alert && inside.slice(0, inside.indexOf(alert)).reverse().find((a) => /ScrollView/.test(a.part.type));
  const words = inside.find((a) => /ScrollView/.test(a.part.type));
  const edge = Math.min(s.height, ends(card));
  const last = Math.max(...buttons.map(ends));
  const bottom = alert ? Math.min(ends(alert), box ? ends(box) : Infinity) : null;
  const sight = alert ? bottom! - Math.max(alert.y, box ? box.y : -Infinity) : null;
  const line = alert ? Number(flat(alert.part).lineHeight) * s.fontScale : null;
  return { all, buttons, alert, box, card, words, under: last - edge, edge: s.height - last, gap: alert ? buttons[0].y - bottom! : null, sight, lines: sight != null ? sight / line! : null, wordsLeft: words ? words.height : null };
}
/** Parts that a person can see: a text, or a box with a colour or an edge. Style without the places. */
export const painted = (a: Placed) => {
  const f = flat(a.part);
  return a.part.type === 'Text' || a.part.type === 'Spinner' || f.backgroundColor != null || f.borderWidth != null;
};
/** The stops of an iPhone's screen reader: it does not go inside a part that is one stop itself. */
export function stops(n: Part | string | null): string[] {
  if (n == null || typeof n === 'string') return [];
  if (n.props.accessibilityElementsHidden) return [];
  if (n.props.accessible === true || n.type === 'Text') return [String(n.props.accessibilityLabel ?? said(n))];
  return (n.children ?? []).flatMap(stops);
}
