/**
 * LINE-FRAME-M: the "Line by line" workout pages as they are drawn, for tests: the five phones, the words of the five pages
 * and of the four hard cases, and what the drawing measures for each (its measure.js --json). Test code only.
 */
import type { LinePageName, LinePiece } from '../screens/client/active-workout/line/lineRules';

/** Width, height, and the phone's own edges at the top and at the foot. */
export const PHONES = {
  MEDIUM: [393, 852, 59, 34], LARGE: [440, 956, 62, 34], '412x915': [412, 915, 24, 24], '360x780': [360, 780, 24, 24], '375x667': [375, 667, 20, 0],
} as const;
export type LinePhone = keyof typeof PHONES;
export const clip = (sidesMayGo = true, shape: 'wide' | 'square' = 'wide'): LinePiece => ({ kind: 'clip', shape, sidesMayGo });
export const LAST: LinePiece = { kind: 'last', text: 'Last time 30 lb' };
const SLOW: LinePiece = { kind: 'coach', text: 'Slow on the way down.' };
export const set = (name: string, ...rest: LinePiece[]): LinePiece[] => [{ kind: 'label', text: 'Set 2 of 3' }, { kind: 'name', text: name }, ...rest];
export const lead = (text: string): LinePiece => ({ kind: 'lead', text });
export const NOTE = 'Keep your shoulder blades back and down the whole time, touch low on the chest, and stop the set as soon as your elbows start to flare out.';
const now = [[clip()], set('Goblet Squat', lead('35\u00a0lb, 10\u00a0times'), LAST), [SLOW]];
export const PAGES: Record<string, { page: LinePageName; groups: LinePiece[][]; scale?: number }> = {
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
/** What the drawing measures (measure.js --json): the clip's top and height, the sizes of the texts from top to bottom, the
 *  room under the top row, between the groups and over the button. */
export const DRAWN: Array<[LinePhone, string, [number, number] | null, number[], number[]]> = [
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
