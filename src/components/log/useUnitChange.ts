import { useRef } from 'react';
import { parseQuantityInput } from '../../utils/log/macros';

/**
 * LAST-MENDS-3: the amount to show when a portion page goes from one unit to another: the same food in the new unit ("1" scoop
 * is "30" g). '' where `convert` has no answer, so a number never stands there with a new meaning. It always counts from what was
 * typed or dragged, not from a number it gave itself, so tapping through the units and back changes nothing. `of` is the food
 * (or the line of the day) the amount belongs to.
 */
export function useUnitChange(of: unknown, convert: (quantity: number, from: string, to: string) => number | null) {
  const typed = useRef({ text: '', unit: '' });
  const given = useRef({ of: undefined as unknown, text: '', unit: '' });
  return (text: string, from: string, to: string): string => {
    if (from === to) return text;
    if (given.current.of !== of || given.current.text !== text || given.current.unit !== from) typed.current = { text, unit: from };
    const start = typed.current;
    const quantity = parseQuantityInput(start.text);
    const next = start.unit === to ? start.text : String((quantity != null && convert(quantity, start.unit, to)) || '');
    given.current = { of, text: next, unit: to };
    return next;
  };
}
