/** LS round 4: useInSight told by events alone, in any order across the three boxes, late, twice, with a finger that comes and goes. */
import { act, renderHook } from '@testing-library/react-native';
import { useInSight } from '../useInSight';

const mockText = { fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 390, height: 844, scale: 2, ...mockText }) }));
jest.setTimeout(300000);
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (n: number) => Math.floor(rnd() * n);
type Box = 'page' | 'area' | 'mark';

it('always comes to rest, the part in sight or at the last arrangement; never a step back for the same page', async () => {
  const stuck: string[] = []; let over = 0, runs = 0, most = 0;
  for (let run = 0; run < 1500; run++) {
    runs++;
    const last = 1 + pick(3), rolls = 2, first = pick(Math.min(last, 2) + 1);
    let size = pick(3), drawn = 0;
    const base = [300 + pick(400), 200 + pick(400), 100 + pick(300)];
    const ends = [0, 1, 2, 3].map(() => 0); let e = 200 + pick(600); for (let k = 0; k < 4; k++) { ends[k] = e; e -= 20 + pick(150); }
    const truth = (k: number) => ({ page: [390, base[size] + 200], area: base[size] + (k >= rolls ? 80 : 0), mark: Math.max(20, ends[k]) });
    mockText.fontScale = 1;
    const h = await renderHook(() => { drawn++; return useInSight('line', first, last, rolls); });
    const finger = { on: false };
    (h.result.current.screen.scrollRef as { current: unknown }).current = {};
    const queue: Array<[Box, unknown]> = []; const told: Partial<Record<Box, string>> = {};
    const lay = () => { const t = truth(h.result.current.step); for (const b of ['page', 'area', 'mark'] as const) if (told[b] !== JSON.stringify(t[b])) { told[b] = JSON.stringify(t[b]); queue.push([b, t[b]]); } };
    const tell = ([b, v]: [Box, unknown]) => { const r = h.result.current; const ev = (l: object) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 0, ...l } } }) as never;
      if (b === 'page') r.page.onLayout(ev({ height: (v as number[])[1] })); else if (b === 'area') r.screen.scrollArea.onLayout(ev({ height: v })); else r.mark.onLayout(ev({ y: 0, height: v })); };
    lay();
    let changes = pick(4), before = h.result.current.step, moved = false;
    for (let i = 0; i < 400 && (queue.length || changes || finger.on); i++) {
      const what = rnd();
      if (changes && what < 0.15) { changes--; size = pick(3); moved = true; lay(); continue; }
      if (what < 0.2 && !finger.on) { finger.on = true; await act(async () => h.result.current.screen.scrollArea.onScrollBeginDrag()); continue; }
      if (finger.on && (what < 0.4 || !queue.length)) { finger.on = false; await act(async () => h.result.current.screen.scrollArea.onScrollEndDrag()); lay(); continue; }
      if (!queue.length) continue;
      const boxes = [...new Set(queue.map(([b]) => b))]; const b = boxes[pick(boxes.length)]; const at = queue.findIndex(([x]) => x === b);
      const [one] = queue.splice(at, 1);
      const held = finger.on, was = h.result.current.step;
      await act(async () => { tell(one); if (rnd() < 0.3) tell(one); });
      const now = h.result.current.step;
      if (held && now !== was) stuck.push(`run ${run}: moved under a finger ${was} to ${now}`);
      if (!moved && now < before) stuck.push(`run ${run}: back ${before} to ${now}`);
      before = now;
      lay();
    }
    const k = h.result.current.step, t = truth(k); most = Math.max(most, drawn);
    if (queue.length) stuck.push(`run ${run}: never still`);
    else if (k < last && t.mark > t.area - 0.5) stuck.push(`run ${run}: rests at ${k} of ${last} with ${t.mark} in ${t.area}`);
    let least = first; while (least < last && truth(least).mark > truth(least).area - 0.5) least++;
    if (k > least) over++;
    await h.unmount();
  }
  console.log(`LS4FUZZ runs ${runs} faults ${stuck.length} further than needed ${over} most drawings ${most}\n${stuck.slice(0, 20).map((x) => `LS4STUCK ${x}`).join('\n')}`);
  expect(stuck).toEqual([]);
});
