/**
 * A phone's text box, for tests of a box the app answers (US-UNITS-M). A key or a paste goes in where the cursor stands or
 * over what is marked, "<" is the delete key, and what does not fit is cut off (react-native: RCTTextInputComponentView,
 * Android's LengthFilter). An answer that differs from the keyboard's text moves the cursor to the end, or on an iPhone
 * keeps it as far from the end as it was.
 */
export function phoneBox(text: string, limit: number, answer: (next: string, prev: string) => string = (next) => next, afterAnswer: 'end' | 'kept' = 'end') {
  let from = text.length;
  let to = from;
  const box = {
    text: () => text,
    /** The cursor stands at `a`, or `a` to `b` is marked. */
    at(a: number, b = a) { from = a; to = b; return box; },
    /** Each of `puts` is a key or a paste. */
    put(...puts: string[]) {
      for (const put of puts) {
        if (put === '<' && from === to) from = Math.max(from - 1, 0);
        const letters = put === '<' ? '' : put.slice(0, Math.max(limit - text.length + to - from, 0));
        if (put !== '<' && !letters) continue;
        const next = text.slice(0, from) + letters + text.slice(to);
        const behind = text.length - to;
        text = answer(next, text);
        from = to = text === next || afterAnswer === 'kept' ? Math.max(text.length - behind, 0) : text.length;
      }
      return box;
    },
  };
  return box;
}
