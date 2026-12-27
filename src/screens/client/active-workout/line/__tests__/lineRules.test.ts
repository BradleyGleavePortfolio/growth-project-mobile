/**
 * LINE-FRAME-M: the measures of the "Line by line" pages. The numbers are SPEC.md's own (Frame, Gaps, Clip, Type, "When space
 * is short") and what the approved drawing measures on five phones (its measure.js); a page that leaves them fails here.
 */
import { readFileSync } from 'fs';
import {
  clipLimits, cut, ems, figureOf, fitButton, fitFigure, fitNumbers, fitTitle, foot, gap, interLine, leftEdge, lineColors, linesOf, serifLine,
  sizes, steps, t, trim, type LineFit, type LinePageName, type LinePiece,
} from '../lineRules';
import { setPhoneLetters } from '../../../../../ui/text/FitText';

const PHONES = {
  MEDIUM: [393, 852, 59, 34], LARGE: [440, 956, 62, 34], '412x915': [412, 915, 24, 24], '360x780': [360, 780, 24, 24], '375x667': [375, 667, 20, 0],
} as const;
type Phone = keyof typeof PHONES;
const clip = (sidesMayGo = true, shape: 'wide' | 'square' = 'wide'): LinePiece => ({ kind: 'clip', shape, sidesMayGo });
const LAST: LinePiece = { kind: 'last', text: 'Last time 30 lb' };
const SLOW: LinePiece = { kind: 'coach', text: 'Slow on the way down.' };
const set = (name: string, ...rest: LinePiece[]): LinePiece[] => [{ kind: 'label', text: 'Set 2 of 3' }, { kind: 'name', text: name }, ...rest];
const lead = (text: string): LinePiece => ({ kind: 'lead', text });
const NOTE = 'Keep your shoulder blades back and down the whole time, touch low on the chest, and stop the set as soon as your elbows start to flare out.';
const now = [[clip()], set('Goblet Squat', lead('35\u00a0lb, 10\u00a0times'), LAST), [SLOW]];
const PAGES: Record<string, { page: LinePageName; groups: LinePiece[][]; scale?: number }> = {
  start: { page: 'start', groups: [
    [{ kind: 'title', text: 'Session A' }, { kind: 'label', text: '8 exercises, about 40 min' }],
    [{ kind: 'coach', text: 'Take it easy on the shoulders today.' }, { kind: 'label', text: 'Sam' }],
    [clip(), { kind: 'line', text: 'Wall Slide, 6\u00a0times' }]] },
  now: { page: 'now', groups: now },
  rest: { page: 'rest', groups: [[{ kind: 'time', text: '0:41' }], [{ kind: 'box', height: 48 }], [clip(), { kind: 'line', text: 'Goblet Squat, 35\u00a0lb, 10\u00a0times' }]] },
  pair: { page: 'pair', groups: [
    [clip()], [{ kind: 'label', text: 'Round 1 of 3' }, { kind: 'name', text: 'Dumbbell Row' }, lead('40\u00a0lb, 10\u00a0times')], [{ kind: 'then', text: 'Then Push-up, 8\u00a0times' }]] },
  done: { page: 'done', groups: [
    [{ kind: 'end', text: 'All done' }, { kind: 'name', text: 'Goblet Squat, up\u00a0to' }, { kind: 'result', text: '35\u00a0lb' }], [{ kind: 'box', height: 48 }, { kind: 'box', height: 56 }]] },
  H1: { page: 'now', groups: [[clip(false)], set('Smith Machine Incline Bench Press', lead('225\u00a0lb, 12\u00a0times')), [{ kind: 'coach', text: NOTE }]] },
  H2: { page: 'now', groups: [set('Side Plank', { kind: 'figure', text: '30 sec' })] },
  H3: { page: 'now', groups: now, scale: 1.3 },
  H4: { page: 'now', groups: [[clip(false, 'square')], ...now.slice(1)] },
};
const lay = (phone: Phone, name: string, more: Partial<Parameters<typeof steps>[0]> = {}): LineFit => {
  const [W, H, top, bottom] = PHONES[phone];
  return steps({ W, H, room: H - top - 48 - 60 - foot(bottom), ...PAGES[name], ...more });
};
const of = (fit: LineFit, kind: LinePiece['kind']) => fit.rows.find((row) => row.piece?.kind === kind);

describe('SPEC: sizes of the Type table at 393x852 and 440x956', () => {
  it.each([
    ['title', 68, 74], ['end', 100, 114], ['time', 170, 191], ['figure', 283, 321], ['figures', 145, 165], ['lead', 62, 70], ['name', 39, 44],
    ['nameTwo', 32, 36], ['line', 28, 31], ['long', 24, 27], ['label', 16, 16], ['button', 19, 19],
  ] as const)('%s', (role, medium, large) => {
    expect(Math.round(sizes(393, 852)[role])).toBe(medium);
    expect(Math.round(sizes(440, 956)[role])).toBe(large);
  });

  it('line heights', () => {
    const lines = (size: number, ratio?: number) => serifLine(size, ratio);
    expect([170, 191, 62, 70, 39, 44, 28, 31, 24, 27].map((s) => lines(s))).toEqual([213, 239, 78, 88, 49, 55, 35, 39, 30, 34]);
    expect([100, 114, 68, 74].map((s) => lines(s, 1.05))).toEqual([105, 120, 72, 78]);
    expect([32, 36].map((s) => lines(s, 1.13))).toEqual([37, 41]);
    expect([interLine(16), interLine(16, 1.5), interLine(19)]).toEqual([21, 24, 25]);
  });

  it('the phone\'s text size: names and notes grow, labels and buttons to 1.5, titles and the time not at all', () => {
    const [one, big] = [sizes(393, 852), sizes(393, 852, 2)];
    expect([big.name, big.line, big.label, big.button]).toEqual([79, 56, 24, 29]);
    for (const role of ['title', 'end', 'time', 'figure', 'figures'] as const) expect(big[role]).toBe(one[role]);
    expect(fitNumbers('35\u00a0lb, 10\u00a0times', sizes(393, 852, 1.3).lead, 345)).toBe(63); // as far as one line allows
  });
});

describe('SPEC: frame, gaps, clip, trims, edges', () => {
  it('grows by t between 360 and 440 wide', () => {
    expect([340, 360, 440, 480].map(t)).toEqual([0, 0, 1, 1]);
    expect([360, 375, 393, 412, 440].map(gap)).toEqual([47, 49, 52, 55, 60]);
  });

  it('the button stands 16 or the safe area and 8 from the foot, and 12 over the keyboard', () => {
    expect([foot(34), foot(24), foot(0), foot(34, true)]).toEqual([42, 32, 16, 12]);
  });

  it('the frame of a clip', () => {
    const at = (W: number, sides: boolean, shape: 'wide' | 'square') => {
      const { min, max } = clipLimits(shape, sides, W - 48);
      return [Math.round(min), Math.round(max)];
    };
    expect([at(393, true, 'wide'), at(440, true, 'wide')]).toEqual([[230, 312], [261, 355]]);
    expect([at(393, false, 'wide'), at(440, false, 'wide')]).toEqual([[230, 230], [261, 261]]);
    expect([at(393, false, 'square'), at(440, false, 'square')]).toEqual([[312, 312], [355, 355]]);
  });

  it('the negative margins', () => {
    const [s, l] = [62, 78];
    const air = (1.211 * s - l) / 2;
    expect(trim('serif', s, l).top).toBeCloseTo(air - 0.19 * s);
    expect(trim('serif', s, l).bottom).toBeCloseTo(air - 0.006 * s);
    expect(trim('lit', s, l)).toEqual({ top: trim('serif', s, l).top, bottom: -0.13 * s });
    expect(trim('result', s, l).bottom).toBeCloseTo(air - 0.28 * s);
    expect(trim('time', 170, 213).top).toBeCloseTo((1.211 * 170 - 213) / 2 - 0.29 * 170);
    expect(trim('time', 170, 213).bottom).toBeCloseTo((1.211 * 170 - 213) / 2 - 0.271 * 170);
    expect(trim('inter', 16, 21).top).toBeCloseTo((1.21 * 16 - 21) / 2 - 0.235 * 16);
    expect(trim('inter', 16, 21).bottom).toBeCloseTo((1.21 * 16 - 21) / 2 - 0.022 * 16);
  });

  it('the first figure of the time meets the margin', () => {
    expect([...'0123456789'].map((figure) => -leftEdge(figure, 1000))).toEqual([40, 83, 58, 77, 40, 72, 58, 70, 45, 52]);
    for (const kind of ['title', 'name', 'lead'] as const) {
      const row = of(lay('MEDIUM', kind === 'title' ? 'start' : 'now'), kind);
      expect(row!.left! / row!.size!).toBeCloseTo(kind === 'title' ? -0.03 : -0.02);
    }
    expect(of(lay('MEDIUM', 'done'), 'end')!.left).toBeCloseTo(0);
  });

  it('colors', () => {
    expect(lineColors.light).toMatchObject({ page: '#FFFDF8', ink: '#1E2F25', soft: '#53665A', pale: '#64766A', tie: '#C9A961', fill: '#2C4A36', track: '#DCE6DD', button: '#1E2F25', onButton: '#FFFDF8', edge: '#8CA092', panel: '#E1EAE2', mark: '#A6C36F' });
    expect(lineColors.dark).toMatchObject({ page: '#1E2F25', ink: '#FFFDF8', soft: '#B4C4B8', fill: '#A6C36F', track: '#3B5445', button: '#A6C36F', onButton: '#1E2F25', edge: '#6F8877', panel: '#2C4A36' });
  });
});

/** What the drawing measures (measure.js --json): the clip's top and height, the sizes of the texts from top to bottom, the
 *  room under the top row, between the groups and over the button. */
const DRAWN: Array<[Phone, string, [number, number] | null, number[], number[]]> = [
  ['MEDIUM', 'start', [416, 237.6], [68, 16, 28, 16, 28], [19.5, 52, 52.5, 52.5]],
  ['MEDIUM', 'now', [120, 278.7], [16, 39, 62, 16, 28], [13, 51.5, 52, 52.5]],
  ['MEDIUM', 'rest', [381.5, 272], [170, 28], [23.5, 40.5, 52, 52.5]],
  ['MEDIUM', 'pair', [120, 312.2], [16, 39, 62, 28], [13, 51.5, 41.1, 60.7]],
  ['MEDIUM', 'done', null, [100, 39, 62], [78, 165.9, 64]],
  ['MEDIUM', 'H1', [120, 230], [16, 32, 59, 24], [13, 42, 42, 43]],
  ['MEDIUM', 'H2', null, [16, 39], [12.5, 344.2]],
  ['MEDIUM', 'H3', [120, 254.2], [21, 45, 63, 21, 36], [13, 52, 52, 52]],
  ['MEDIUM', 'H4', [120, 312.2], [16, 39, 62, 16, 28], [13, 42.1, 42.6, 43.1]],
  ['LARGE', 'start', [448.1, 298.4], [74, 16, 31, 16, 31], [19.5, 60, 60.5, 60.5]],
  ['LARGE', 'now', [126, 337.2], [16, 44, 70, 16, 31], [16, 59.5, 60.1, 60.6]],
  ['LARGE', 'rest', [406.2, 340.3], [191, 31], [24, 40, 60, 60.6]],
  ['LARGE', 'pair', [126, 354.8], [16, 44, 70, 31], [16, 59.5, 47.5, 86.3]],
  ['LARGE', 'done', null, [114, 44, 70], [98, 221.6, 64]],
  ['LARGE', 'H1', [126, 261.3], [16, 36, 67, 27], [16, 53.4, 53.4, 54.4]],
  ['LARGE', 'H2', null, [16, 44], [15.5, 412.4]],
  ['LARGE', 'H3', [126, 310], [21, 51, 72, 21, 40], [16, 60, 60, 60]],
  ['LARGE', 'H4', [126, 354.8], [16, 44, 70, 16, 31], [16, 54.7, 55.2, 55.7]],
  ['412x915', 'start', [393.1, 329.3], [71, 16, 29, 16, 29], [19.5, 55.6, 55.6, 55.1]],
  ['412x915', 'now', [86, 329.4], [16, 41, 65, 16, 29], [14, 54.5, 76.2, 75.7]],
  ['412x915', 'rest', [375.5, 329.4], [183, 29], [23.5, 40.5, 72.6, 72.6]],
  ['412x915', 'pair', [86, 329.4], [16, 41, 65, 29], [14, 54.5, 44, 138.7]],
  ['412x915', 'done', null, [106, 41, 65], [86.1, 255.4, 64]],
  ['412x915', 'H1', [86, 242.7], [16, 34, 62, 25], [14, 54.5, 74.2, 74.2]],
  ['412x915', 'H3', [86, 329.4], [21, 47, 67, 21, 38], [14, 55, 62.6, 62.5]],
  ['360x780', 'start', [362.9, 235.7], [64, 16, 26, 16, 26], [19.5, 47.5, 47.5, 47]],
  ['360x780', 'now', [83, 279.4], [16, 36, 56, 16, 26], [11, 46.5, 47.6, 47.1]],
  ['360x780', 'rest', [332.4, 266.1], [156, 26], [24, 40, 47, 47]],
  ['360x780', 'pair', [83, 282.4], [16, 36, 56, 26], [11, 46.5, 37.6, 84.8]],
  ['360x780', 'done', null, [90, 36, 56], [64, 170.1, 64]],
  ['360x780', 'H1', [83, 208], [16, 30, 53, 22], [11, 45.7, 46.3, 46.2]],
  ['360x780', 'H3', [83, 256.5], [21, 40, 57, 21, 34], [11, 47, 47, 47]],
  ['375x667', 'start', [327.4, 189], [66, 16, 27, 16, 27], [14.1, 34.4, 34.9, 34.9]],
  ['375x667', 'now', [80, 218], [16, 38, 59, 16, 27], [12, 35.7, 36.1, 36.6]],
  ['375x667', 'rest', [293.3, 218], [133, 27], [19.3, 32.2, 39.4, 39.9]],
  ['375x667', 'pair', [80, 218], [16, 38, 59, 27], [12, 47.5, 37.9, 48.5]],
  ['375x667', 'done', null, [95, 38, 59], [69.9, 61.4, 64]],
  ['375x667', 'H3', [80, 201], [21, 42, 60, 21, 35], [12, 34.3, 34.3, 34.3]],
  ['375x667', 'H4', [80, 223], [16, 38, 59, 16, 27], [12, 34, 34.5, 35]],
];
describe('every page stands as the drawing does, within a point', () => {
  it.each(DRAWN)('%s %s', (phone, name, frame, texts, gaps) => {
    const { rows } = lay(phone, name);
    const top = PHONES[phone][2] + 48;
    const film = rows.find((row) => row.piece?.kind === 'clip');
    if (frame) [film!.y + top, film!.height].forEach((value, i) => expect(Math.abs(value - frame[i])).toBeLessThanOrEqual(1));
    else expect(film).toBeUndefined();
    const sized = rows.filter((row) => row.size && row.piece?.kind !== 'figure');
    sized.forEach((row, i) => expect(Math.abs(row.size! - texts[i])).toBeLessThanOrEqual(1));
    expect(sized).toHaveLength(texts.length);
    const open = rows.filter((row, i) => !row.piece && !(rows[i - 1] && rows[i + 1]?.group === rows[i - 1].group)).map((row) => row.height);
    open.forEach((value, i) => expect(Math.abs(value - gaps[i])).toBeLessThanOrEqual(1.1)); // its gaps are read from the drawn letters, half a point either way
    expect(open).toHaveLength(gaps.length);
  });

  it('a page starts under the top row and fills the middle to the button', () => {
    for (const [phone, name] of DRAWN) {
      const [, H, top, bottom] = PHONES[phone];
      const { rows } = lay(phone, name);
      expect(rows[0].y).toBe(0);
      expect(rows.reduce((sum, row) => sum + row.height, 0)).toBeCloseTo(H - top - 48 - 60 - foot(bottom), 1);
    }
  });
});

describe('the numbers lead', () => {
  const NAMES = ['Goblet Squat', 'Row', 'Smith Machine Incline Bench Press', 'World\'s Greatest Stretch', 'Single-Arm Dumbbell Bulgarian Split Squat'];
  const LEADS = ['5 lb, 1 time', '35 lb, 10 times', '225 lb, 100 times', '185 lb, 8 to 10 times', '12.5 lb, 10 times each side'];
  it('at least 1.4 times the name and the second of a pair, on every phone and at every text size', () => {
    for (const phone of Object.keys(PHONES) as Phone[]) for (const scale of [1, 1.3, 2]) for (const name of NAMES) for (const text of LEADS) {
      const fit = lay(phone, 'pair', { scale, groups: [[clip()], set(name, lead(text)), [{ kind: 'then', text: `Then ${name}, ${text}` }]] });
      const size = of(fit, 'lead')!.size!;
      for (const under of [of(fit, 'name')!.size!, of(fit, 'then')!.size!]) expect(size >= 1.4 * under || under <= 26).toBe(true);
    }
  });

  it('stand on one line, as large as the column allows', () => {
    for (const [W, H] of Object.values(PHONES)) for (const text of LEADS) for (const scale of [1, 2]) {
      const size = fitNumbers(text, sizes(W, H, scale).lead, W - 48);
      expect((ems(text, 'upright', -0.012) - 0.02) * size).toBeLessThanOrEqual(W - 48);
      expect((ems(text, 'upright', -0.012) - 0.02) * (size + 1) > W - 48 || size === Math.floor(sizes(W, H, scale).lead)).toBe(true);
    }
  });

  it('without a clip: the figures take its place, all in the smallest size, their unit 12 beside them', () => {
    const [sec] = lay('MEDIUM', 'H2').rows.filter((row) => row.piece?.kind === 'figure');
    expect(sec.size).toBeLessThanOrEqual(283);
    expect(sec.height).toBeCloseTo(sec.size! * 0.65 + 17);
    const two = lay('MEDIUM', 'now', { groups: [set('Goblet Squat', { kind: 'figure', text: '225 lb' }, { kind: 'figure', text: '8 to 10 times' })] });
    const [weight, count] = two.rows.filter((row) => row.piece?.kind === 'figure');
    expect(weight.size).toBe(count.size);
    expect(weight.size).toBeLessThan(145);
    expect([figureOf('225 lb'), figureOf('12.5\u00a0lb'), figureOf('8 to 10 times'), figureOf('0:41')]).toEqual([['225', 'lb'], ['12.5', 'lb'], ['8 to 10', 'times'], ['0:41', '']]);
  });
});

describe('fitting words', () => {
  it('a workout name is as wide as its widest word allows', () => {
    expect(fitTitle('Session A', 68, 345)).toBe(68);
    const size = fitTitle('Kettlebell Conditioning', 68, 345);
    expect(size).toBeLessThan(68);
    expect((ems('Conditioning', 'upright', -0.015) - 0.03) * size).toBeLessThanOrEqual(345);
  });

  it('a button keeps one line down to 16', () => {
    expect(fitButton('Done', 19, 345)).toBe(19);
    expect(fitButton('Send to Maximilian-Alexander the Great', 19, 345)).toBeGreaterThanOrEqual(16);
    expect(fitButton('Send to somebody whose name goes on and on', 19, 312)).toBe(16);
  });

  it('a number is never parted from its unit, a word never broken', () => {
    expect(linesOf('10\u00a0times', 'upright', 60, 100)).toBe(1);
    const fit = lay('360x780', 'now', { scale: 2, groups: [set('Hyperextensions', lead('10 times'))] });
    expect(ems('Hyperextensions', 'upright', -0.005) * of(fit, 'name')!.size!).toBeLessThanOrEqual(312 + 0.02 * of(fit, 'name')!.size!);
  });

  it('a long note keeps whole words, then three dots', () => {
    const lines = (words: string) => linesOf(words, 'italic', 24, 345);
    const short = cut(NOTE, 2, lines);
    expect(lines(short)).toBeLessThanOrEqual(2);
    expect(short).toMatch(/[a-z]…$/);
    expect(NOTE.startsWith(short.slice(0, -1))).toBe(true);
    expect(cut('Slow on the way down.', 2, lines)).toBe('Slow on the way down.');
  });

  it('a phone that draws its own letters has room for them', () => {
    const own = ems('35 lb, 10 times', 'upright');
    setPhoneLetters(true);
    try { expect(ems('35\u00a0lb, 10\u00a0times', 'upright')).toBeGreaterThan(own); } finally { setPhoneLetters(false); }
  });
});

describe('when space is short', () => {
  const crowded = [[clip()], set('Smith Machine Incline Bench Press', lead('225 lb, 12 times'), LAST), [{ kind: 'coach' as const, text: `${NOTE} If your left shoulder pinches, go down 20 lb.` }]];
  /** A phone just high enough, then point by point lower. */
  const lower = (groups: LinePiece[][], page: LinePageName, high = 760, low = 260) => {
    const seen: Array<{ room: number; fit: LineFit }> = [];
    for (let room = high; room >= low; room -= 1) seen.push({ room, fit: steps({ page, groups, W: 393, H: 852, room }) });
    return seen;
  };

  it('takes the seven steps in their order, one at a time, and stops at the first that fits', () => {
    const taken = lower(crowded, 'now').map(({ fit }) => fit.step);
    expect([...new Set(taken)]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(taken).toEqual([...taken].sort((a, b) => a - b));
  });

  it('never goes a step too far: what each step leaves still fits, what it takes was needed', () => {
    for (const { room, fit } of lower(crowded, 'now')) {
      const high = fit.rows.reduce((sum, row) => sum + row.height, 0);
      if (fit.step < 7) expect(high).toBeLessThanOrEqual(room + 0.1);
      expect(!!of(fit, 'last')).toBe(fit.step < 4);
      if (fit.step < 5) expect(of(fit, 'name')!.size).toBeGreaterThan(28);
      if (fit.step === 5) expect(of(fit, 'name')!.size).toBe(28);
      if (fit.step < 6) expect(of(fit, 'coach')!.lines).toBe(4);
      if (fit.step === 6) expect(of(fit, 'coach')!.lines).toBeLessThan(4);
      if (fit.step === 7) expect(of(fit, 'coach')!.lines).toBe(4);
      for (const row of fit.rows) expect(row.height).toBeGreaterThanOrEqual(row.min - 0.01);
      expect(of(fit, 'clip')!.height).toBeGreaterThanOrEqual(150);
    }
  });

  it('a clip under its least height stands whole in the middle of its frame, at most 88 percent of the column wide', () => {
    for (const { fit } of lower(crowded, 'now')) {
      const row = of(fit, 'clip')!;
      if (row.height < (345 * 9) / 16 - 1) expect(row.film).toBeLessThanOrEqual(345 * 0.88 + 1);
      else expect(row.film).toBeUndefined();
      if (row.film) expect(row.film / row.height).toBeCloseTo(16 / 9, 1);
    }
  });

  it('a workout name steps to 72, 56, 48, 40; a note of two lines never folds', () => {
    const groups = [[{ kind: 'title' as const, text: 'Lower Body Strength' }, { kind: 'label' as const, text: '8 exercises' }], [{ kind: 'coach' as const, text: 'Take it easy on the shoulders today.' }, { kind: 'label' as const, text: 'Sam' }], [clip(), { kind: 'line' as const, text: 'Wall Slide, 6 times' }]];
    const all = lower(groups, 'start');
    expect([...new Set(all.map(({ fit }) => of(fit, 'title')!.size))]).toEqual([68, 56, 48, 40]);
    for (const { fit } of all) expect(of(fit, 'coach')).toMatchObject({ lines: 2, text: 'Take it easy on the shoulders today.' });
  });

  it('a note the client opened is shown whole, and the page scrolls when it has no room', () => {
    const closed = lay('MEDIUM', 'H1');
    expect(of(closed, 'coach')!.lines).toBeLessThanOrEqual(4);
    const long = `${NOTE} ${NOTE} ${NOTE}`;
    const groups = [...PAGES.H1.groups.slice(0, 2), [{ kind: 'coach' as const, text: long }]];
    expect(of(lay('MEDIUM', 'H1', { groups }), 'coach')!.text).toMatch(/…$/);
    expect(lay('MEDIUM', 'H1', { groups, whole: true }).step).toBe(7);
    expect(of(lay('MEDIUM', 'H1', { groups, whole: true }), 'coach')!.text).toBe(long);
  });

  it('while typing the clip, the note and "All done" step aside, and a result without room goes whole', () => {
    expect(lay('MEDIUM', 'now', { typing: true, room: 400 }).rows.flatMap((row) => row.piece?.kind ?? [])).toEqual(['label', 'name', 'lead', 'last']);
    const kinds = (room: number) => lay('MEDIUM', 'done', { typing: true, room }).rows.flatMap((row) => row.piece?.kind ?? []);
    expect(kinds(349)).toEqual(['name', 'result', 'box', 'box']);
    expect(kinds(200)).toEqual(['box', 'box']);
  });
});

/** What a letter takes, read from the font file: its cmap and hmtx tables, and the shape its `feature` puts in its place (GSUB). */
const font = (file: string, feature?: 'lnum' | 'tnum') => {
  const b = readFileSync(require.resolve(`@expo-google-fonts/${file}.ttf`));
  const u = (at: number) => b.readUInt16BE(at);
  const at: Record<string, number> = {};
  for (let i = 0; i < u(4); i += 1) at[b.toString('ascii', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const map = [...Array(u(at.cmap + 2)).keys()].map((i) => at.cmap + b.readUInt32BE(at.cmap + 8 + i * 8)).find((x) => u(x) === 4)!;
  const n = u(map + 6);
  const glyph = (code: number) => {
    let i = 0;
    while (code > u(map + 14 + i)) i += 2;
    const offset = u(map + 16 + 3 * n + i);
    const id = offset ? u(map + 16 + 3 * n + i + offset + 2 * (code - u(map + 16 + n + i))) : code;
    return (id + b.readInt16BE(map + 16 + 2 * n + i)) & 0xffff;
  };
  /** One glyph for another, in every lookup of the feature that swaps single ones. */
  const swap = (id: number): number => {
    const features = at.GSUB + u(at.GSUB + 6);
    const lookups = at.GSUB + u(at.GSUB + 8);
    for (let f = 0; f < u(features); f += 1) {
      if (b.toString('ascii', features + 2 + f * 6, features + 6 + f * 6) !== feature) continue;
      const table = features + u(features + 6 + f * 6);
      for (let l = 0; l < u(table + 2); l += 1) {
        const lookup = lookups + u(lookups + 2 + 2 * u(table + 4 + l * 2));
        for (let k = 0; k < u(lookup + 4); k += 1) {
          let sub = lookup + u(lookup + 6 + k * 2);
          if (u(lookup) === 7) sub += b.readUInt32BE(sub + 4);
          const cover = sub + u(sub + 2);
          const list = u(cover) === 1 ? [...Array(u(cover + 2)).keys()].map((i) => u(cover + 4 + i * 2))
            : [...Array(u(cover + 2)).keys()].flatMap((i) => Array.from({ length: u(cover + 6 + i * 6) - u(cover + 4 + i * 6) + 1 }, (_, j) => u(cover + 4 + i * 6) + j));
          if (list.includes(id)) return u(sub) === 1 ? (id + b.readInt16BE(sub + 4)) & 0xffff : u(sub + 6 + 2 * list.indexOf(id));
        }
      }
    }
    return id;
  };
  return (ch: string) => {
    const id = feature ? swap(glyph(ch.codePointAt(0)!)) : glyph(ch.codePointAt(0)!);
    return u(at.hmtx + 4 * Math.min(id, u(at.hhea + 34) - 1)) / u(at.head + 18);
  };
};
describe('what letters take is what the font files say', () => {
  const LETTERS = ' 0123456789,.:/%$+-–\'’()&ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz\u00a0…';
  it.each([
    ['upright', ['cormorant-garamond/500Medium/CormorantGaramond_500Medium', 'cormorant-garamond/600SemiBold/CormorantGaramond_600SemiBold'], 'lnum'],
    ['italic', ['cormorant-garamond/500Medium_Italic/CormorantGaramond_500Medium_Italic'], 'lnum'],
    ['inter', ['inter/500Medium/Inter_500Medium', 'inter/600SemiBold/Inter_600SemiBold'], undefined],
  ] as const)('%s', (letters, files, feature) => {
    const faces = files.map((file) => font(file, feature));
    for (const ch of LETTERS) expect([ch, Math.abs(ems(ch, letters) - Math.max(...faces.map((wide) => wide(ch)))) <= 0.0015]).toEqual([ch, true]);
  });

  it('figures of equal width', () => {
    const wide = font('cormorant-garamond/500Medium/CormorantGaramond_500Medium', 'tnum');
    for (const ch of '0123456789') expect(Math.abs(ems(ch, 'figures') - wide(ch))).toBeLessThanOrEqual(0.0015);
  });

  it('the time is held to the column with the room its first figure gives', () => {
    expect(fitFigure('0:41', 170, 345)).toBe(170);
    expect(fitFigure('10:00', 191, 312)).toBeLessThan(191);
  });
});
