/**
 * LO-1144-r1 (the helper of LS-1142-r2): a page laid out by the phone's own layout engine, the Yoga of the installed React Native, with every word
 * measured from the app's own font files. A browser shares out missing room in another way, so a web picture is no proof.
 */
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { StyleSheet } from 'react-native';

const YOGA = join(dirname(require.resolve('react-native/package.json')), 'ReactCommon', 'yoga');
const HOST = join(__dirname, 'LO1144r1.yogaHost.cpp');
const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const at = join(dir, f);
  return statSync(at).isDirectory() ? sources(at) : at.endsWith('.cpp') ? [at] : [];
});
export function engine(): string {
  const key = createHash('sha1').update(readFileSync(HOST)).update(readFileSync(require.resolve('react-native/package.json'))).digest('hex').slice(0, 12);
  const dir = join(tmpdir(), `lo1144r1-yoga-${key}`);
  const bin = join(dir, 'host');
  if (!existsSync(bin)) {
    mkdirSync(dir, { recursive: true });
    execFileSync('g++', ['-std=c++20', '-O1', `-I${YOGA}`, ...sources(join(YOGA, 'yoga')), HOST, '-o', bin]);
  }
  return bin;
}

const FONTS: Record<string, string> = {
  Inter_400Regular: 'inter/400Regular/Inter_400Regular.ttf', Inter_500Medium: 'inter/500Medium/Inter_500Medium.ttf',
  Inter_600SemiBold: 'inter/600SemiBold/Inter_600SemiBold.ttf',
  CormorantGaramond_400Regular: 'cormorant-garamond/400Regular/CormorantGaramond_400Regular.ttf',
  CormorantGaramond_500Medium: 'cormorant-garamond/500Medium/CormorantGaramond_500Medium.ttf',
};
type Font = { advance: (code: number) => number };
const fonts: Record<string, Font> = {};
function font(name: string): Font {
  if (fonts[name]) return fonts[name];
  const f = readFileSync(require.resolve(`@expo-google-fonts/${FONTS[name] ?? FONTS.Inter_400Regular}`));
  const t: Record<string, number> = {};
  for (let i = 0; i < f.readUInt16BE(4); i++) t[f.toString('ascii', 12 + i * 16, 16 + i * 16)] = f.readUInt32BE(20 + i * 16);
  const glyph = (code: number): number => {
    for (let i = 0; i < f.readUInt16BE(t.cmap + 2); i++) {
      const sub = t.cmap + f.readUInt32BE(t.cmap + 8 + i * 8);
      if (f.readUInt16BE(sub) !== 4) continue;
      const n = f.readUInt16BE(sub + 6) / 2;
      for (let s = 0; s < n; s++) {
        if (code > f.readUInt16BE(sub + 14 + s * 2)) continue;
        const start = f.readUInt16BE(sub + 16 + n * 2 + s * 2);
        const at = sub + 16 + n * 6 + s * 2;
        const offset = f.readUInt16BE(at);
        const delta = f.readInt16BE(sub + 16 + n * 4 + s * 2);
        if (code < start) return 0;
        return offset === 0 ? (code + delta) & 0xffff : (f.readUInt16BE(at + offset + (code - start) * 2) + delta) & 0xffff;
      }
    }
    return 0;
  };
  const em = f.readUInt16BE(t.head + 18);
  const last = f.readUInt16BE(t.hhea + 34) - 1;
  const memo: Record<number, number> = {};
  fonts[name] = { advance: (code) => (memo[code] ??= f.readUInt16BE(t.hmtx + Math.min(glyph(code), last) * 4) / em) };
  return fonts[name];
}

export interface Host { type: string; props: Record<string, any>; children: Array<Host | string> | null }
type Style = Record<string, any>;
const flat = (s: unknown): Style => (StyleSheet.flatten(s as never) ?? {}) as Style;
const LAYOUT = new Set(['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'flexDirection', 'flexWrap', 'justifyContent', 'alignItems', 'alignSelf', 'alignContent',
  'position', 'left', 'right', 'top', 'bottom', 'width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight', 'overflow', 'display', 'aspectRatio',
  'padding', 'paddingHorizontal', 'paddingVertical', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight',
  'margin', 'marginHorizontal', 'marginVertical', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight',
  'borderWidth', 'borderTopWidth', 'borderBottomWidth', 'gap', 'rowGap', 'columnGap']);
/** The style React Native's own ScrollView stands on (ScrollView.js, baseVertical). */
const SCROLL: Style = { flexGrow: 1, flexShrink: 1, flexDirection: 'column', overflow: 'scroll' };

export interface Frame { x: number; y: number; width: number; height: number }
export interface Laid { frame: (match: (n: Host) => boolean) => Frame[]; node: (match: (n: Host) => boolean) => Host[]; all: Array<{ node: Host; frame: Frame; depth: number }> }

export function layOut(tree: Host | Host[], screen: { width: number; height: number; fontScale: number; density?: number }): Laid {
  const out: string[] = [`R ${screen.width} ${screen.height}`];
  const kept: Array<{ node: Host; depth: number }> = [];
  let id = 0;
  const node = (n: Host, parent: number, style: Style, depth: number, keep = true): number => {
    const me = id++;
    out.push(`N ${me} ${parent}`);
    for (const [k, v] of Object.entries(style)) if (LAYOUT.has(k) && v != null) out.push(`S ${k} ${v}`);
    kept[me] = { node: n, depth };
    void keep;
    return me;
  };
  const words = (n: Host, inherited: Style, scaleCap: number | undefined): { list: Array<number | '/'>; line: number; space: number } => {
    const list: Array<number | '/'> = [];
    let line = 0;
    let space = 0;
    let open = 0;
    let has = false;
    const run = (x: Host | string, st: Style, cap: number | undefined) => {
      if (typeof x === 'string') {
        const k = cap ? Math.min(screen.fontScale, cap) : screen.fontScale;
        const size = Number(st.fontSize ?? 14) * k;
        const spacing = Number(st.letterSpacing ?? 0) * k;
        const f = font(String(st.fontFamily));
        line = Math.max(line, Number(st.lineHeight ?? Number(st.fontSize ?? 14) * 1.21) * k);
        space = Math.max(space, f.advance(32) * size + spacing);
        for (const c of x) {
          if (c === '\n') { if (has) list.push(open); list.push('/'); open = 0; has = false; } else if (c === ' ') { if (has) list.push(open); open = 0; has = false; } else { open += f.advance(c.codePointAt(0)!) * size + spacing; has = true; }
        }
        return;
      }
      const own = { ...st, ...flat(x.props.style) };
      (x.children ?? []).forEach((c) => run(c, own, x.props.maxFontSizeMultiplier ?? cap));
    };
    run(n, inherited, scaleCap);
    if (has) list.push(open);
    return { list, line, space };
  };
  const walk = (n: Host, parent: number, depth: number) => {
    const style = flat(n.props.style);
    if (n.type === 'Text') {
      const me = node(n, parent, style, depth);
      const w = words(n, {}, undefined);
      out.push(`T ${w.line} ${w.space} ${n.props.numberOfLines ?? 0} ${w.list.map((x) => (x === '/' ? '/' : x.toFixed(3))).join(' ')}`);
      void me;
      return;
    }
    if (/ActivityIndicator/.test(n.type)) { node(n, parent, { width: 20, height: 20, ...style }, depth); return; }
    if (/ScrollView/.test(n.type)) {
      const me = node(n, parent, { ...SCROLL, ...style }, depth);
      const kids = (n.children ?? []).filter((c): c is Host => typeof c !== 'string');
      if (kids.length === 1 && kids[0].type === 'View' && !flat(kids[0].props.style).borderWidth) {
        const inner = node(kids[0], me, { ...flat(n.props.contentContainerStyle), ...flat(kids[0].props.style) }, depth + 1);
        (kids[0].children ?? []).forEach((c) => { if (typeof c !== 'string') walk(c, inner, depth + 2); });
      } else kids.forEach((c) => walk(c, me, depth + 1));
      return;
    }
    const me = node(n, parent, style, depth);
    (n.children ?? []).forEach((c) => { if (typeof c !== 'string') walk(c, me, depth + 1); });
  };
  const rootNode: Host = { type: 'Root', props: {}, children: null };
  const root = node(rootNode, -1, { width: screen.width, height: screen.height }, 0);
  (Array.isArray(tree) ? tree : [tree]).forEach((t) => walk(t, root, 1));
  const lines = execFileSync(engine(), [String(screen.density ?? 3)], { input: out.join('\n') }).toString().trim().split('\n');
  const all = lines.map((l) => { const [i, x, y, width, height] = l.split(' ').map(Number); return { ...kept[i], frame: { x, y, width, height } }; });
  return { all, frame: (m) => all.filter((a) => m(a.node)).map((a) => a.frame), node: (m) => all.filter((a) => m(a.node)).map((a) => a.node) };
}

/** The pt a word takes in one of the app's fonts at a size. */
export const wordWidth = (word: string, family: string, size: number): number => [...word].reduce((sum, c) => sum + font(family).advance(c.codePointAt(0)!) * size, 0);
