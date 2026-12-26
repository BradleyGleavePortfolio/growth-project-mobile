import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { takePhone, type Phone, type Place } from '../../../testSupport/openOnPhone';
const mockPhone = { width: 390, height: 844, scale: 3, fontScale: 1, top: 62, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('../../haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), error: jest.fn() } }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});
import { StyleCSheet as Head } from '../StyleCPage';
import { StyleCSheet as Main } from '../LoMainPage';

type W = { title: string; body: string; action: string; link: string };
const TIPS = 'They will not come back on their own. You can see them again in Settings.';
const ADDED = { title: 'Added to Grocery List', action: 'View List', link: 'OK' };
const SKIP = { title: 'Skip the tips?', action: 'Skip tips', link: 'Keep going' };
const WORDS: Record<string, W> = {
  prep: { ...ADDED, body: '24 ingredients added to your grocery list.' }, meal: { ...ADDED, body: '1 ingredient added to your grocery list.' },
  tips: { ...SKIP, body: TIPS }, twice: { ...SKIP, body: `${TIPS} ${TIPS}` },
};
const PHONES = [[320, 568], [320, 693], [360, 640], [360, 780], [375, 667], [390, 844], [393, 852], [420, 912], [440, 956]];
const TEXTS = [0.823, 1, 1.118, 1.235, 1.3, 1.353, 1.786, 2, 2.143, 2.35, 2.643, 3.1, 3.143, 3.571];
const EDGES = [{ top: 20, bottom: 0 }, { top: 62, bottom: 34 }, { top: 24, bottom: 48 }];
type Host = { type: string; props: Record<string, any>; parent: Host | null; children: Array<Host | string> };
const hidden = { includeHiddenElements: true };
const act1 = jest.fn(), close = jest.fn();
let hand: Awaited<ReturnType<typeof takePhone<Awaited<ReturnType<typeof render>>>>>;
const ui = (S: typeof Head, w: W, visible = true) => <S visible={visible} icon="cart-outline" {...w} onAction={act1} onClose={close} />;
const up = (p: Host, is: (h: Host) => boolean) => { let a = p.parent; while (a && !is(a)) a = a.parent; return a; };
function look(w: W) {
  const v = hand.v; const h = (x: unknown) => x as Host;
  const of = { scrim: h(v.getByTestId('stylec-scrim', hidden)), picture: h(v.getByTestId('stylec-thumb', hidden)), title: h(v.getByText(w.title)), body: h(v.getByText(w.body)),
    button: h(v.getByRole('button', { name: w.action })), link: h(v.getByRole('button', { name: w.link })), buttonWord: h(v.getByText(w.action)), linkWord: h(v.getByText(w.link)) };
  const sheet = up(of.title, (o) => o.props.accessibilityViewIsModal === true)!;
  const roll = (p: Host) => up(p, (o) => /ScrollView/.test(o.type));
  return { of, sheet, roll, grab: sheet.children[0] as Host };
}
const at = (p: Host): Place => { const { x, y, width, height } = hand.at(p); return { x, y, width, height }; };
const end = (p: Host) => at(p).y + at(p).height;
const r1 = (n: number) => Math.round(n * 10) / 10;
jest.setTimeout(900000);
beforeEach(async () => { jest.clearAllMocks(); Object.assign(mockPhone, { online: true }); hand = await takePhone({ render, act }, mockPhone as Phone); });
afterEach(async () => { await hand.v.unmount(); });
const lines: string[] = [];
afterAll(() => { process.stdout.write(`${lines.map((l) => `LO| ${l}`).join('\n')}\n`); });

describe.each(PHONES)('%i by %i', (width, height) => {
  it('main beside head: way out, foot, places, middle sizes, cuts', async () => {
    const wrong: string[] = [];
    let mostOver = 0, mostOverMain = 0, mostMoved = 0; let cells = 0, same = 0, bad = 0, wholeOnMain = 0;
    for (const edges of EDGES) for (const fontScale of TEXTS) for (const [name, w] of Object.entries(WORDS)) {
      cells++;
      const phone = Object.assign(mockPhone, { width, height, fontScale, ...edges }) as Phone;
      const cell = `${width}x${height} top${edges.top} ${Math.round(fontScale * 1000) / 10}% ${name}`;
      await hand.open(ui(Main, w), phone);
      const m = look(w);
      const before = [m.sheet, m.grab, ...Object.values(m.of)].map(at);
      const mainTop = at(m.sheet).y, mainEnd = end(m.of.link);
      const whole = mainTop >= edges.top - 0.01 && mainEnd <= height - edges.bottom + 0.01;
      if (whole) wholeOnMain++;
      if (mainEnd > height - edges.bottom + 0.01 || mainTop < edges.top + 1) bad++;
      await hand.open(ui(Head, w), phone);
      const n = look(w);
      const after = [n.sheet, n.grab, ...Object.values(n.of)].map(at);
      const top = at(n.sheet).y, foot = end(n.of.link) - at(n.of.button).y;
      const mid = n.roll(n.of.title)!; const inside = mid.children[0] as Host;
      const over = at(inside).height - at(mid).height; const footRolls = !!n.roll(n.of.button);
      // way out: 44 of the dim page under the clock, tappable, no part of the sheet on it
      if (top < edges.top + 44 - 0.01) wrong.push(`${cell}: dim ${top - edges.top}`);
      if (at(n.of.scrim).y !== 0 || at(n.of.scrim).width !== width || Math.abs(end(n.of.scrim) - top - 24) > 0.01) wrong.push(`${cell}: scrim ${JSON.stringify(at(n.of.scrim))}`);
      close.mockClear(); await fireEvent.press(n.of.scrim as never); await fireEvent.press(n.of.link as never); if (close.mock.calls.length !== 2) wrong.push(`${cell}: no way out`);
      act1.mockClear(); await fireEvent.press(n.of.button as never); if (act1.mock.calls.length !== 1) wrong.push(`${cell}: button dead`);
      // the foot
      if (Math.abs(end(n.sheet) - height) > 0.01) wrong.push(`${cell}: sheet ends ${end(n.sheet)}`);
      for (const [b, word] of [[n.of.button, n.of.buttonWord], [n.of.link, n.of.linkWord]]) {
        if (at(b).height < 44 || at(word).y < at(b).y - 0.01 || end(word) > end(b) + 0.01 || at(word).x < 0 || at(word).x + at(word).width > width) wrong.push(`${cell}: button box ${JSON.stringify([at(b), at(word)])}`);
      }
      const o = end(n.of.button) - at(n.of.link).y, om = end(m.of.button) - at(m.of.link).y; mostOver = Math.max(mostOver, o); mostOverMain = Math.max(mostOverMain, om); if (o > 0.34) wrong.push(`${cell}: link over button by ${o}`);
      if (!footRolls && (end(n.of.link) > height - edges.bottom + 0.01 || at(n.of.button).y < end(mid) - 0.4)) wrong.push(`${cell}: standing foot from ${at(n.of.button).y} to ${end(n.of.link)}, words end ${end(mid)}`);
      if (footRolls && (end(mid) > height - edges.bottom + 0.01 || end(inside) < end(n.of.link) - 0.01)) wrong.push(`${cell}: rolling foot out of reach`);
      if (footRolls !== foot > (height - edges.top - 44) / 2) wrong.push(`${cell}: border, foot ${foot}`);
      if (footRolls) lines.push(`FOOT ${cell}: foot ${r1(foot)} half ${(height - edges.top - 44) / 2}; button starts ${r1(at(n.of.button).y)}, sight ends ${r1(end(mid))}`);
      if (at(mid).height < 140 && over > 0.01) lines.push(`SMALL ${cell}: ${r1(at(mid).height)} of words in sight of ${r1(at(inside).height)}`);
      // places
      if (mainTop >= edges.top + 44 && whole) {
        same++;
        const moved = after.findIndex((p, i) => (Object.keys(p) as Array<keyof Place>).some((k) => { const d = Math.abs(p[k] - before[i][k]); mostMoved = Math.max(mostMoved, d); return d > 0.34; }));
        if (moved >= 0) wrong.push(`${cell}: part ${moved} was ${JSON.stringify(before[moved])} is ${JSON.stringify(after[moved])}`);
        if (over > 0.01) wrong.push(`${cell}: rolls by ${over}`);
      } else if (whole) {
        lines.push(`MIDDLE ${cell}: whole on main with ${r1(mainTop - edges.top)} of dim; now rolls ${r1(over)}, of the sentence hidden ${r1(Math.max(0, over - 22))} (a line is ${r1(23.2 * fontScale)})${footRolls ? ' FOOT ROLLS' : ''}`);
      }
      // the cut
      if (over > 22.5) {
        const cut = end(mid);
        const T = 32.4 * fontScale, B = 23.2 * fontScale;
        let where = '';
        if (cut <= at(n.of.title).y) where = 'over the title';
        else if (cut <= end(n.of.title)) { const f = (cut - at(n.of.title).y) / T; where = `title line ${Math.floor(f) + 1} of ${Math.round(at(n.of.title).height / T)}, ${Math.round((f % 1) * 100)}% of it in sight`; }
        else if (cut <= at(n.of.body).y) where = `title line ${Math.round(at(n.of.title).height / T) + 1} of ${Math.round(at(n.of.title).height / T)}, 0% of it in sight`;
        else if (cut <= end(n.of.body)) { const f = (cut - at(n.of.body).y) / B; where = `sentence line ${Math.floor(f) + 1} of ${Math.round(at(n.of.body).height / B)}, ${Math.round((f % 1) * 100)}% of it in sight`; }
        else where = 'after the sentence';
        const pct = Number(/(\d+)% of it/.exec(where)?.[1] ?? 50);
        const clean = pct <= 27 || pct >= 92 || where === 'after the sentence';
        lines.push(`${clean ? 'CLEAN' : 'CUT'} ${cell}: ${where}${footRolls ? ' FOOT ROLLS' : ''}`);
      }
    }
    lines.push(`MOST ${width}x${height}: link over button ${mostOver}, on main ${mostOverMain}, moved ${mostMoved}`); lines.push(`COUNT ${width}x${height}: ${cells} cells, whole on main ${wholeOnMain}, same place ${same}, on main button or link out of reach or no dim page ${bad}`);
    expect(wrong).toEqual([]);
  });
});

it('text made larger and smaller while it is open, and the band coming and going', async () => {
  for (const [width, height] of [[320, 568], [375, 667]]) for (const w of [WORDS.tips, WORDS.prep]) {
    await hand.open(ui(Head, w), Object.assign(mockPhone, { width, height, top: 62, bottom: 34, fontScale: 1, online: true }) as Phone);
    for (const fontScale of [3.571, 1, 3.1, 2.35, 3.571]) for (const online of [true, false]) {
      await hand.change({ fontScale, online });
      const n = look(w);
      expect(at(n.sheet).y).toBeGreaterThanOrEqual(62 + 44 - 0.01);
      const foot = end(n.of.link) - at(n.of.button).y;
      expect([fontScale, !!n.roll(n.of.button)]).toEqual([fontScale, foot > (height - 106) / 2]);
      if (!n.roll(n.of.button)) expect(end(n.of.link)).toBeLessThanOrEqual(height - 34 + 0.01);
    }
  }
});

it('what a screen reader meets, in order: nothing before the title but what it cannot hear', async () => {
  for (const [w, fontScale, width, height] of [[WORDS.prep, 1, 390, 844], [WORDS.tips, 3.571, 320, 568], [WORDS.twice, 3.571, 375, 667]] as const) {
    await hand.open(ui(Head, w), Object.assign(mockPhone, { width, height, top: 62, bottom: 34, fontScale }) as Phone);
    const n = look(w); const heard: string[] = [];
    const walk = (p: Host | string) => {
      if (typeof p === 'string' || p.props.accessibilityElementsHidden || p.props.importantForAccessibility === 'no-hide-descendants') return;
      if (p.props.accessible === true || p.type === 'Text' || p.props.accessibilityLabel) heard.push(`${p.type}:${p.props.accessibilityRole ?? ''}:${p.props.accessibilityLabel ?? p.children.filter((c) => typeof c === 'string').join('')}`);
      if (p.props.accessible !== true && p.type !== 'Text') p.children.forEach(walk);
    };
    walk(n.sheet);
    lines.push(`HEARD ${heard.join(' | ')}`);
    expect(heard[0]).toBe(`Text:header:${w.title}`);
    expect(heard).toHaveLength(4);
  }
});

it('opened, closed and opened with other words: the foot is measured anew', async () => {
  function Two({ w, on }: { w: W; on: boolean }) { return ui(Head, w, on); }
  await hand.open(<Two w={WORDS.prep} on />, Object.assign(mockPhone, { width: 320, height: 568, top: 20, bottom: 0, fontScale: 3.1 }) as Phone);
  expect(!!look(WORDS.prep).roll(look(WORDS.prep).of.button)).toBe(false);
  await hand.open(<Two w={WORDS.tips} on />);
  expect(!!look(WORDS.tips).roll(look(WORDS.tips).of.button)).toBe(true);
  void StyleSheet;
});
