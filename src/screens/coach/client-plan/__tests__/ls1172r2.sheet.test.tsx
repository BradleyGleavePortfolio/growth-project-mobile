// @ts-nocheck
/** LS lens, round 2: the sheet of #1171, which goes to main with this change, on the phone's own layout engine. */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import ExerciseFindSheet from '../ExerciseFindSheet';

jest.setTimeout(600000);
const mockSearch = jest.fn();
jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { search: (p: unknown) => mockSearch(p), getById: jest.fn() } }));
function known(part: Part): Part {
  const { marginStart, marginEnd, ...style } = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, any>;
  if (marginStart != null) style.marginLeft = marginStart; if (marginEnd != null) style.marginRight = marginEnd;
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
}
const within = (part: Part, id: string): Part | undefined => (part.props.testID === id ? part
  : (part.children ?? []).reduce<Part | undefined>((hit, c) => hit ?? (typeof c === 'string' ? undefined : within(c, id)), undefined));
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const nameOf = ({ part }: Placed) => String(part.props.accessibilityLabel ?? said(part).replace(/[\ue000-\uf8ff]/g, ''));
const right = (p: Placed) => p.x + p.width;
const end = (p: Placed) => p.y + p.height;

/** How wide each word is, alone, in the type of its text. */
const wordMemo = new Map<string, number>();
function wordWidths(texts: Part[], fontScale: number): Map<Part, { word: string; width: number }[]> {
  const LETTERS = ['fontFamily', 'fontSize', 'letterSpacing', 'fontVariant', 'textTransform', 'lineHeight', 'fontWeight'];
  const jobs: { key: string; part: Part }[] = [];
  const out = new Map<Part, { word: string; width: number }[]>();
  const keyOf = (t: Part, word: string) => {
    const s = (StyleSheet.flatten(t.props.style as object) ?? {}) as Record<string, any>;
    const own = Object.fromEntries(LETTERS.filter((l) => s[l] != null).map((l) => [l, s[l]]));
    return { own, key: JSON.stringify([own, t.props.maxFontSizeMultiplier ?? 0, fontScale, word]) };
  };
  for (const t of texts) for (const word of said(t).split(/\s+/).filter(Boolean)) {
    const { own, key } = keyOf(t, word);
    if (!wordMemo.has(key)) { wordMemo.set(key, -1); jobs.push({ key, part: { type: 'Text', props: { style: { ...own, alignSelf: 'flex-start' }, maxFontSizeMultiplier: t.props.maxFontSizeMultiplier }, children: [word] } }); }
  }
  if (jobs.length) onPhone(jobs.map((j) => j.part), { width: 9000, height: 9000, fontScale }).slice(1).forEach((p, i) => wordMemo.set(jobs[i].key, p.width));
  for (const t of texts) out.set(t, said(t).split(/\s+/).filter(Boolean).map((word) => ({ word, width: wordMemo.get(keyOf(t, word).key)! })));
  return out;
}

/** "what is wrong": the widths by text size where it is. */
type Table = Record<string, Record<string, number[]>>;
const note = (table: Table, scene: string, wrong: string[], fontScale: number, width: number) => { for (const w of new Set(wrong)) ((table[`${scene} | ${w}`] ??= {})[fontScale] ??= []).push(width); };
const told = (table: Table) => Object.entries(table).map(([what, at]) => `${what} @ ${Object.entries(at).sort((a, b) => Number(a[0]) - Number(b[0])).map(([size, w]) => `${size}: ${Math.min(...w)}-${Math.max(...w)} (${w.length})`).join('; ')}`);


const found = (...names: string[]) => ({ data: { items: names.map((name) => ({ id: name.replace(/ /g, '-'), name, bodyPart: 'upper legs' })), nextCursor: null, total: names.length } });
const before = Dimensions.get('window');
afterAll(() => Dimensions.set({ window: before, screen: before }));
it('the sheet in its four states', async () => {
  const table: Table = {}; const stops: string[] = [];
  const states: [string, () => Promise<void>, string][] = [
    ['rows', async () => { mockSearch.mockResolvedValue(found('leg press', 'barbell romanian deadlift with a pause at the bottom')); }, 'Leg Press'],
    ['searching', async () => { mockSearch.mockReturnValue(new Promise(() => undefined)); }, 'Searching exercises\u2026'],
    ['none', async () => { mockSearch.mockResolvedValue(found()); }, 'No exercise matches'],
    ['failed', async () => { mockSearch.mockRejectedValue({ response: { status: 403, data: {} } }); }, 'Exercises did not load.'],
  ];
  for (const [state, ready, words] of states) for (const fontScale of [1, 1.3, 2, 3.12]) {
    const window = { width: 390, height: 844, scale: 3, fontScale }; Dimensions.set({ window, screen: window });
    mockSearch.mockReset(); await ready();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const view = await render(<SafeAreaProvider initialMetrics={{ insets: { top: 0, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 390, height: 844 } }}><QueryClientProvider client={client}>
      <ExerciseFindSheet visible title="Swap Barbell bench press" purpose="swap" onPick={jest.fn()} onClose={jest.fn()} /></QueryClientProvider></SafeAreaProvider>);
    await fireEvent.changeText(screen.getByLabelText('Search exercise catalog'), 'leg');
    await waitFor(() => screen.getByText(new RegExp(words.replace('.', '\\.'))), { timeout: 5000 });
    const tree = known(within(screen.toJSON() as unknown as Part, 'exercise-find')!);
    for (let width = 320; width <= 430; width += 10) {
      try {
        const all = onPhone([tree], { width, height: 700, fontScale, insets: { top: 0, bottom: 34, left: 0, right: 0 } });
        const texts = all.filter((p) => p.part.type === 'Text' && said(p.part).trim()); const wide = wordWidths(texts.map((t) => t.part), fontScale); const wrong: string[] = [];
        for (const t of texts) { const s = (StyleSheet.flatten(t.part.props.style as object) ?? {}) as Record<string, any>; if (/^(ionicons|anticon)/i.test(String(s.fontFamily))) continue;
          for (const w of wide.get(t.part)!) if (w.width > t.width + 1.01) wrong.push(`word broken: "${w.word}"`); if (right(t) > width + 0.5) wrong.push(`over the edge: "${said(t.part)}" by ${Math.round(right(t) - width)}`); }
        for (const b of all.filter((p) => p.part.props.accessibilityRole === 'button')) if (b.height < 43.9 || right(b) > width + 0.5) wrong.push(`button ${nameOf(b)} ${Math.round(b.width)}x${Math.round(b.height)}`);
        note(table, state, wrong, fontScale, width);
      } catch (e) { stops.push(String(e).slice(0, 120)); }
    }
    await act(async () => { client.clear(); }); await view.unmount();
  }
  process.stdout.write(`LSR2 sheet ${JSON.stringify([...new Set(stops)])}\n${told(table).map((t) => `LSR2 ${t}`).join('\n')}\n`);
  expect(stops).toEqual([]);
});
void end;
