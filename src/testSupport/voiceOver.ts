/**
 * What VoiceOver can reach on a drawn page, in reading order: an element that is accessible and stands in no accessible
 * one. An element is read as one with all that is in it, so a button in there cannot be reached. A text and a box to
 * write in are elements by themselves. Test code only.
 */
export interface Drawn { type: string; props: Record<string, unknown>; parent: Drawn | null; children: (Drawn | string)[] }

const words = (part: Drawn): string[] =>
  part.children.flatMap((c) => (typeof c === 'string' ? [c] : c.type === 'Text' && part.type !== 'Text' ? [words(c).join('')] : words(c)));

export function reached(root: Drawn): { says: string; role: unknown; live: unknown }[] {
  const { accessible, accessibilityLabel, accessibilityRole, accessibilityLiveRegion } = root.props;
  if (/^Text(Input)?$/.test(root.type) ? accessible !== false : accessible === true) {
    return [{ says: String(accessibilityLabel ?? words(root).join(' ')), role: accessibilityRole, live: accessibilityLiveRegion }];
  }
  return root.children.flatMap((c) => (typeof c === 'string' ? [] : reached(c)));
}

/** The smallest part of the page that holds both. */
export function around(one: Drawn, other: Drawn): Drawn {
  const above = (part: Drawn | null): Drawn[] => (part ? [part, ...above(part.parent)] : []);
  const outer = above(other);
  return above(one).find((part) => outer.includes(part)) as Drawn;
}
