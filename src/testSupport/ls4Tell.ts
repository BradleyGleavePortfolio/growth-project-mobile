type Node = { props: Record<string, unknown>; children: readonly unknown[] };
type At = { x: number; y: number; width: number; height: number };
/** Tells every part that asks for its place where it stands, until nothing is new. */
export async function tellPlaces(root: () => unknown, lay: () => Map<unknown, unknown>, act: (run: () => Promise<void>) => PromiseLike<unknown>): Promise<void> {
  const told = new WeakMap<object, string>();
  for (let i = 0; i < 12; i++) {
    const frames = lay() as Map<unknown, At>;
    const news: Array<[Node, object]> = [];
    const walk = (n: Node, x: number, y: number) => {
      const at = frames.get(n) ?? { x, y, width: 0, height: 0 };
      if (typeof n.props.onLayout === 'function' && frames.has(n)) {
        const e = { layout: { x: at.x - x, y: at.y - y, width: at.width, height: at.height } };
        if (told.get(n) !== JSON.stringify(e)) news.push([n, e]);
      }
      for (const c of n.children ?? []) if (c && typeof c === 'object') walk(c as Node, at.x, at.y);
    };
    walk(root() as Node, 0, 0);
    if (!news.length) return;
    await act(async () => { for (const [n, e] of news) { told.set(n, JSON.stringify(e)); (n.props.onLayout as (e: object) => void)({ nativeEvent: e, persist: () => undefined }); } });
  }
  throw new Error('never still');
}
