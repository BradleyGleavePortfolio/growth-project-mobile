import React from 'react';
import { act, render } from '@testing-library/react-native';
import { takePhone, type Phone } from '../../../testSupport/openOnPhone';

const mockPhone = { width: 390, height: 844, scale: 3, fontScale: 1, top: 62, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('../../haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), error: jest.fn() } }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});
import { StyleCSheet as NewSheet } from '../StyleCPage';
import { StyleCSheet as MainSheet } from '../StyleCPageMain';

type Words = { title: string; body: string; action: string; link: string };
const TIPS = 'They will not come back on their own. You can see them again in Settings.';
const ADDED = { title: 'Added to Grocery List', action: 'View List', link: 'OK' };
const SKIP = { title: 'Skip the tips?', action: 'Skip tips', link: 'Keep going' };
const WORDS: Record<string, Words> = {
  prep: { ...ADDED, body: '24 ingredients added to your grocery list.' },
  meal: { ...ADDED, body: '1 ingredient added to your grocery list.' },
  tips: { ...SKIP, body: TIPS },
  long: { ...SKIP, body: `${TIPS} ${TIPS}` },
};
const IOS = [0.823, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571];
const ANDROID = [0.85, 1, 1.15, 1.3, 1.5, 1.8, 2];
const ORDER = [1, 1.3, 2, 2.35, 3.1, 3.571];
type Device = [name: string, width: number, height: number, top: number, bottom: number, dots: number, texts: number[]];
const DEVICES: Device[] = [
  ['order 320x568 home', 320, 568, 20, 0, 3, ORDER], ['order 320x568 none', 320, 568, 62, 34, 3, ORDER],
  ['order 360x640 home', 360, 640, 20, 0, 3, ORDER], ['order 360x640 none', 360, 640, 62, 34, 3, ORDER],
  ['order 375x667 home', 375, 667, 20, 0, 3, ORDER], ['order 375x667 none', 375, 667, 62, 34, 3, ORDER],
  ['order 390x844 home', 390, 844, 20, 0, 3, ORDER], ['order 390x844 none', 390, 844, 62, 34, 3, ORDER],
  ['order 440x956 home', 440, 956, 20, 0, 3, ORDER], ['order 440x956 none', 440, 956, 62, 34, 3, ORDER],
  ['SE zoomed', 320, 568, 20, 0, 2, IOS], ['SE', 375, 667, 20, 0, 2, IOS], ['mini zoomed', 320, 693, 50, 34, 3, IOS], ['mini', 375, 812, 50, 34, 3, IOS],
  ['XR', 414, 896, 48, 34, 2, IOS], ['14', 390, 844, 47, 34, 3, IOS], ['15', 393, 852, 59, 34, 3, IOS], ['16 Pro', 402, 874, 62, 34, 3, IOS], ['16 Pro Max', 440, 956, 62, 34, 3, IOS],
  ['Android 360x640', 360, 640, 24, 48, 3, ANDROID], ['Android 360x640 gestures', 360, 640, 24, 16, 2, ANDROID], ['Android 360x780', 360, 780, 32, 48, 3, ANDROID],
  ['Pixel 411x914', 411.43, 914.29, 52.19, 24, 2.625, ANDROID], ['Android 384x832', 384, 832, 30, 24, 2.8125, ANDROID],
];
const SMALL: Device[] = [
  ['turned SE zoomed', 568, 320, 0, 0, 2, IOS], ['turned SE', 667, 375, 0, 0, 2, IOS], ['turned 14', 844, 390, 0, 21, 3, IOS],
  ['iPad window', 320, 480, 20, 0, 2, IOS], ['split 360x400', 360, 400, 24, 0, 3, ANDROID], ['split 360x320', 360, 320, 24, 0, 3, ANDROID],
];
type Host = { type: string; props: Record<string, unknown>; parent: Host | null; children: Array<Host | string> };
type Box = { x: number; y: number; width: number; height: number };
let hand: Awaited<ReturnType<typeof takePhone<Awaited<ReturnType<typeof render>>>>>;
const glass = (to: Partial<Phone>): Phone => Object.assign(mockPhone, to);
const dots = (n: number) => { (globalThis as { lsDots?: number }).lsDots = n; };
const hidden = { includeHiddenElements: true };
const noop = () => undefined;
const page = (Sheet: typeof NewSheet, words: Words) => <Sheet visible icon="cart-outline" {...words} onAction={noop} onClose={noop} />;
const box = (part: unknown): Box => { const { x, y, width, height } = hand.at(part as object); return { x, y, width, height }; };
const end = (b: Box) => b.y + b.height;
function measure({ title, body, action, link }: Words) {
  const { v } = hand;
  const up = (part: Host, is: (one: Host) => boolean) => { let at = part.parent; while (at && !is(at)) at = at.parent; return at; };
  const rolls = (part: Host) => up(part, (one) => /ScrollView/.test(one.type));
  const of = {
    scrim: v.getByTestId('stylec-scrim', hidden), picture: v.getByTestId('stylec-thumb', hidden), title: v.getByText(title), body: v.getByText(body),
    button: v.getByRole('button', { name: action }), link: v.getByRole('button', { name: link }), buttonWord: v.getByText(action), linkWord: v.getByText(link),
  } as unknown as Record<string, Host>;
  const whole = up(of.title, (one) => one.props.accessibilityViewIsModal === true)!;
  const grab = whole.children[0] as Host;
  const middle = rolls(of.title);
  const parts = Object.fromEntries(Object.entries({ whole, grab, ...of }).map(([name, part]) => [name, box(part)])) as Record<string, Box>;
  return { parts, footRolls: !!rolls(of.button), middle: middle && box(middle), inside: middle && box(middle.children[0]) };
}
/** Whether the lower edge of what is in sight goes through letters, and how many lines stand below it. */
function edge(m: ReturnType<typeof measure>, fontScale: number) {
  const cut = end(m.middle!);
  let cue = false, lines = 0;
  for (const [name, line] of [['title', 32.4], ['body', 23.2]] as const) {
    const t = m.parts[name], high = line * fontScale, all = Math.round(t.height / high);
    for (let i = 0; i < all; i++) {
      const from = t.y + (i + 0.22) * high, to = t.y + (i + 0.8) * high; // the ink of a line, about
      if (cut < to) lines++;
      if (cut > from + 2 && cut < to - 1) cue = true;
    }
  }
  if (m.footRolls && cut > m.parts.button.y + 2 && cut < end(m.parts.button)) cue = true;
  return { cue, lines };
}
const r = (n: number) => Math.round(n * 100) / 100;
jest.setTimeout(900000);
beforeEach(async () => { dots(3); hand = await takePhone({ render, act }, glass({ online: true })); });
afterEach(async () => { await hand.v.unmount(); dots(3); });

async function sweep(devices: Device[]) {
  const wrong: string[] = [], same: string[] = [], middle: string[] = [], beyond: string[] = [], silent: string[] = [];
  let most = 0, over = 0, cells = 0;
  for (const [device, width, height, top, bottom, px, texts] of devices) for (const fontScale of texts) for (const [name, words] of Object.entries(WORDS)) {
    dots(px); cells++;
    const phone = glass({ width, height, top, bottom, fontScale });
    const cell = `${device}, ${fontScale}, ${name}`;
    await hand.open(page(MainSheet, words), phone);
    const was = measure(words);
    await hand.open(page(NewSheet, words), phone);
    const now = measure(words);
    const p = now.parts, near = 1 / px + 0.01;
    const bad = (what: string) => wrong.push(`${cell}: ${what}`);
    const today = was.parts.whole.y - top; // dim page under the clock today
    const scrolled = now.inside!.height - now.middle!.height;
    if (today >= 44) {
      same.push(cell);
      for (const [part, b] of Object.entries(p)) for (const side of ['x', 'y', 'width', 'height'] as const) {
        const off = Math.abs(b[side] - was.parts[part][side]);
        most = Math.max(most, off);
        if (off > near) bad(`${part} ${side} was ${was.parts[part][side]}, is ${b[side]}`);
      }
      over = Math.max(over, scrolled);
      if (scrolled > 0.001) bad(`fits, and ${scrolled} scroll`);
    } else if (was.parts.whole.y >= 0) {
      const { cue, lines } = edge(now, fontScale);
      middle.push(`${cell}: dim today ${r(today)}, now ${r(p.whole.y - top)}; ${r(scrolled)} scroll, words end ${r(end(p.body) - end(now.middle!))} under the edge, lines not whole ${lines}, seen cut ${cue}, foot rolls ${now.footRolls}`);
    } else {
      const reach = [was.parts.button, was.parts.link].map((b) => r(height - bottom - end(b)));
      const { cue, lines } = edge(now, fontScale);
      beyond.push(`${cell}: today sheet from ${r(was.parts.whole.y)}, button/link end over the edge by ${reach.map((n) => -n)}; now lines not whole ${lines}, seen cut ${cue}, foot rolls ${now.footRolls}, words in sight ${r(now.middle!.height)}`);
      if (!cue && lines > 0) silent.push(cell);
    }
    if (p.whole.y < top + 44 - near) bad(`sheet starts at ${p.whole.y}`);
    if (Math.abs(end(p.whole) - height) > near) bad(`sheet ends at ${end(p.whole)}`);
    if (p.scrim.y !== 0 || Math.abs(end(p.scrim) - p.whole.y - 24) > near) bad(`dim from ${p.scrim.y} to ${end(p.scrim)}, sheet at ${p.whole.y}`);
    if (p.button.height < 44 || p.link.height < 44) bad(`button ${p.button.height}, link ${p.link.height}`);
    if (p.link.y < end(p.button) - near) bad('link over button');
    for (const [b, w] of [['button', 'buttonWord'], ['link', 'linkWord']]) if (p[w].y < p[b].y - near || end(p[w]) > end(p[b]) + near || p[w].x < 0 || p[w].x + p[w].width > width) bad(`${w} cut`);
    if (now.footRolls) {
      if (end(p.link) > end(now.inside!) + near) bad('the scroll ends before the link');
      if (end(now.middle!) > height - bottom + near) bad('the scroll runs under the bottom edge');
      if (now.middle!.height < 44) bad(`only ${now.middle!.height} of the scroll are in sight`);
    } else {
      if (p.button.y < end(now.middle!) - near) bad('button over the words');
      if (end(p.link) > height - bottom + near) bad(`link ends at ${end(p.link)}`);
      if (now.middle!.height < 44) bad(`only ${now.middle!.height} of the words are in sight`);
    }
    if (end(p.body) > end(now.inside!) + near) bad('the scroll ends before the sentence');
    if (now.middle!.y < p.whole.y + 24) bad('words pass the round top');
  }
  return { cells, wrong, same, middle, beyond, silent, most, over };
}
const tell = (name: string, got: Awaited<ReturnType<typeof sweep>>) => {
  const { cells, wrong, same, middle, beyond, silent, most, over } = got;
  console.log([`LSREPORT ${name}: cells ${cells}, fit today ${same.length}, largest move ${most}, largest scroll where it fits ${over}, wrong ${wrong.length}`,
    ...wrong.map((w) => `LSWRONG ${w}`), ...middle.map((w) => `LSMIDDLE ${w}`), ...beyond.map((w) => `LSBEYOND ${w}`), `LSSILENT ${silent.length}: ${silent.join(' | ')}`].join('\n'));
};
it.each(DEVICES.map((d) => [d[0], d] as const))('LS1 new against the sheet of main: %s', async (name, device) => { const got = await sweep([device]); tell(name, got); expect(got.wrong).toEqual([]); });
it.each(SMALL.map((d) => [d[0], d] as const))('LS2 a small window: %s', async (name, device) => { const got = await sweep([device]); tell(name, got); expect(got.wrong).toEqual([]); });

it('LS3 text size or phone changed while it is open stands as one opened so', async () => {
  const wrong: string[] = [];
  for (const [width, height, top, bottom] of [[320, 568, 20, 0], [320, 568, 62, 34], [375, 667, 20, 0], [390, 844, 47, 34]]) for (const words of [WORDS.prep, WORDS.long]) {
    await hand.open(page(NewSheet, words), glass({ width, height, top, bottom, fontScale: 1 }));
    for (const to of [{ fontScale: 3.1 }, { fontScale: 3.571 }, { fontScale: 2 }, { width: height, height: width, top: 0, bottom: 0 }, { fontScale: 3.571 }, { width, height, top, bottom }, { fontScale: 1 }]) {
      await hand.change(to);
      const live = JSON.stringify(measure(words));
      const at = { ...mockPhone };
      await hand.open(page(NewSheet, words), glass({}));
      const anew = JSON.stringify(measure(words));
      if (live !== anew) wrong.push(`${JSON.stringify(at)}: ${live} not ${anew}`);
    }
  }
  expect(wrong).toEqual([]);
});

it('LS4 the border: the foot never jumps to and fro (whole and half points of height)', async () => {
  const wrong: string[] = []; let tried = 0;
  for (const words of [WORDS.prep, WORDS.tips]) for (const [width, texts] of [[320, IOS], [375, IOS], [360, ANDROID]] as const) for (const fontScale of texts) {
    await hand.open(page(NewSheet, words), glass({ width, height: 1400, top: 20, bottom: 0, fontScale }));
    const p = measure(words).parts;
    const foot = end(p.link) - p.button.y;
    for (const top of [0, 20, 24, 47, 59]) for (const more of [-1, 0, 1, 2]) {
      const height = Math.floor(2 * foot + top + 44) + more;
      tried++;
      try { await hand.open(page(NewSheet, words), glass({ width, height, top, bottom: 0, fontScale })); } catch (e) { wrong.push(`${width} by ${height}, top ${top}, ${fontScale}: foot ${foot}: ${(e as Error).message}`); await hand.v.unmount(); hand = await takePhone({ render, act }, glass({ height: 1400 })); }
    }
  }
  console.log(`LSBORDER tried ${tried}, wrong ${wrong.length}\n${wrong.join('\n')}`);
  expect(wrong).toEqual([]);
});

it('LS5 the offline band, the largest text', async () => {
  const wrong: string[] = [];
  for (const [, width, height, top, bottom] of DEVICES) for (const words of Object.values(WORDS)) {
    await hand.open(page(NewSheet, words), glass({ width, height, top, bottom, fontScale: 3.571, online: false }));
    const m = measure(words);
    if (Math.abs(m.parts.whole.y - top - 44) > 0.4) wrong.push(`${width} by ${height} top ${top}: ${m.parts.whole.y}`);
    if (!m.footRolls && end(m.parts.link) > height - bottom + 0.4) wrong.push(`${width} by ${height}: link ends at ${end(m.parts.link)}`);
  }
  expect(wrong).toEqual([]);
});
