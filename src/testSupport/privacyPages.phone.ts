/**
 * A drawn page laid out by the phone's own layout engine (Yoga of the installed React Native, built from its sources), with
 * every word measured from the app's font files: jest lays nothing out, and a browser turns and shrinks a row in another
 * way. From the review of growth-project-mobile#1144; phoneLayout.ts beside it does not turn a row or a line yet.
 * Needs a C++ compiler, as that helper does: build in a beforeAll.
 */
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { StyleSheet } from 'react-native';

let dir = '';
export function buildPhone(): void {
  const yoga = join(dirname(require.resolve('react-native/package.json')), 'ReactCommon', 'yoga');
  dir = mkdtempSync(join(tmpdir(), 'privacy-pages-'));
  // One unit builds in a few seconds; event.cpp has a private Node of its own, so it stands alone.
  const sources = readdirSync(join(yoga, 'yoga'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.cpp') && !f.endsWith('event.cpp'));
  writeFileSync(join(dir, 'main.cpp'), [...sources.map((f) => `#include <yoga/${f}>`), readFileSync(join(__dirname, 'privacyPages.phone.cpp'), 'utf8')].join('\n'));
  execFileSync('c++', ['-std=c++20', '-O0', '-w', `-I${yoga}`, join(dir, 'main.cpp'), join(yoga, 'yoga', 'event', 'event.cpp'), '-o', join(dir, 'host')]);
}
export const removePhone = (): void => rmSync(dir, { recursive: true, force: true });

const fonts: Record<string, (code: number) => number> = {};
/** The width of one letter of a font of the app, for a size of 1 (its cmap, format 4, and hmtx tables). */
function font(name: string): (code: number) => number {
  if (fonts[name]) return fonts[name];
  const [family, cut] = name.split('_');
  const f = readFileSync(require.resolve(`@expo-google-fonts/${family.replace(/(?!^)([A-Z])/, '-$1').toLowerCase()}/${cut}/${name}.ttf`));
  const table: Record<string, number> = {};
  for (let i = 0; i < f.readUInt16BE(4); i++) table[f.toString('ascii', 12 + i * 16, 16 + i * 16)] = f.readUInt32BE(20 + i * 16);
  const maps = Array.from({ length: f.readUInt16BE(table.cmap + 2) }, (_, i) => table.cmap + f.readUInt32BE(table.cmap + 8 + i * 8));
  const map = maps.find((at) => f.readUInt16BE(at) === 4) as number;
  const n = f.readUInt16BE(map + 6);
  const glyph = (code: number): number => {
    let end = map + 14;
    while (f.readUInt16BE(end) < code) end += 2;
    const start = f.readUInt16BE(end + n + 2);
    const delta = f.readUInt16BE(end + 2 * n + 2);
    const offset = f.readUInt16BE(end + 3 * n + 2);
    if (code < start) return 0;
    return ((offset ? f.readUInt16BE(end + 3 * n + 2 + offset + (code - start) * 2) : code) + delta) & 0xffff;
  };
  const em = f.readUInt16BE(table.head + 18);
  const last = f.readUInt16BE(table.hhea + 34) - 1;
  return (fonts[name] = (code) => f.readUInt16BE(table.hmtx + Math.min(glyph(code), last) * 4) / em);
}

export interface Host { type: string; props: Record<string, unknown>; children: Array<Host | string> | null }
export interface Laid { node: Host; x: number; y: number; width: number; height: number; /** A text's words (a line may turn at a space, a hyphen or an unseen break point), each with the room it needs. */ words: Array<{ word: string; needs: number; joins: boolean }> }
type Style = Record<string, string | number | undefined>;
const flat = (n: Host): Style => (StyleSheet.flatten(n.props.style as never) ?? {}) as Style;
export const said = (n: Host | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(said).join(''));
const LAYOUT = /^(flex\w*|justifyContent|align(Items|Self)|position|left|right|top|bottom|(min|max)?(width|height)|(min|max)(Width|Height)|overflow|(padding|margin)\w*|border\w*Width|gap|columnGap)$/;
/** The style React Native's own ScrollView stands on (ScrollView.js, baseVertical). */
const SCROLL: Style = { flexGrow: 1, flexShrink: 1, flexDirection: 'column', overflow: 'scroll' };

/** Every box of the page on a phone of this size, in the order drawn; the first is the page itself. */
export function layOut(tree: Host, { width, height, fontScale }: { width: number; height: number; fontScale: number }): Laid[] {
  const out: string[] = [];
  const kept: Array<Pick<Laid, 'node' | 'words'>> = [];
  const box = (node: Host, parent: number, style: Style): number => {
    out.push(`N ${parent}`, ...Object.entries(style).filter(([k, v]) => LAYOUT.test(k) && v != null).map(([k, v]) => `S ${k} ${v}`));
    return kept.push({ node, words: [] }) - 1;
  };
  const text = (n: Host, at: number) => {
    let line = 0;
    let space = 0;
    /** What stands before the next piece: a space, a point where a line may turn, or nothing (the word goes on). */
    let before: ' ' | '+' | '' = ' ';
    const { words } = kept[at];
    const run = (x: Host | string, style: Style, cap = Infinity) => {
      if (typeof x !== 'string') return (x.children ?? []).forEach((c) => run(c, { ...style, ...flat(x) }, (x.props.maxFontSizeMultiplier as number | undefined) ?? cap));
      const grown = Math.min(fontScale, cap);
      const wide = (w: string) => [...w].reduce((sum, c) => sum + (font(String(style.fontFamily))(c.codePointAt(0) as number) * Number(style.fontSize) + Number(style.letterSpacing ?? 0)) * grown, 0);
      line = Math.max(line, Number(style.lineHeight) * grown);
      space = Math.max(space, wide(' '));
      x.split(/(?<=[ \u200B-])|(?=[ \u200B])/).forEach((piece) => {
        if (piece === ' ') before = ' ';
        else if (piece === '\u200B') before = '+';
        else if (piece) {
          if (before) words.push({ word: '', needs: 0, joins: before === '+' });
          words[words.length - 1].word += piece;
          words[words.length - 1].needs += wide(piece);
          before = piece.endsWith('-') ? '+' : '';
        }
      });
      return undefined;
    };
    run(n, {});
    out.push(`T ${line} ${space} ${words.map((w) => `${w.joins ? '+' : ''}${w.needs.toFixed(3)}`).join(' ')}`);
  };
  const walk = (n: Host | string, parent: number): void => {
    if (typeof n === 'string') return;
    if (n.type === 'Text') return text(n, box(n, parent, flat(n)));
    if (n.type === 'ActivityIndicator') return void box(n, parent, { width: 20, height: 20, ...flat(n) });
    const scrolls = /ScrollView$/.test(n.type);
    const me = box(n, parent, scrolls ? { ...SCROLL, ...flat(n) } : flat(n));
    // What scrolls stands in one box of its own, with contentContainerStyle on it.
    const inner = scrolls ? (n.children ?? []).find((c): c is Host => typeof c !== 'string' && c.type === 'View') : undefined;
    const inside = inner ? box(inner, me, { ...(StyleSheet.flatten(n.props.contentContainerStyle as never) as Style | undefined), ...flat(inner) }) : me;
    ((inner ?? n).children ?? []).forEach((c) => walk(c, inside));
    return undefined;
  };
  walk(tree, box({ type: 'Phone', props: {}, children: null }, -1, { width, height }));
  const places = execFileSync(join(dir, 'host'), { input: out.join('\n'), encoding: 'utf8' }).trim().split('\n');
  return places.map((p, i) => { const [x, y, w, h] = p.split(' ').map(Number); return { ...kept[i], x, y, width: w, height: h }; });
}
