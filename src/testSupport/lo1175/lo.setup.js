/* Scratch of a review: lays out what each case of a suite leaves on the screen, with the helper before and after. */
const seen = new Set();
const say = (o) => process.stdout.write(`\nLO|${JSON.stringify(o)}\n`);
const PHONES = [[390, 844, 1], [320, 568, 1], [360, 640, 1], [390, 844, 1.3], [375, 667, 1.3], [320, 568, 1.3], [390, 844, 2]];
const flat = (s) => (Array.isArray(s) ? Object.assign({}, ...s.map(flat)) : s && typeof s === 'object' ? s : {});
const RENAME = { start: 'left', end: 'right', paddingStart: 'paddingLeft', paddingEnd: 'paddingRight', marginStart: 'marginLeft', marginEnd: 'marginRight' };
const mend = (p) => {
  if (p === null || typeof p !== 'object') return p === null ? '' : String(p);
  if (Array.isArray(p)) return p.map(mend);
  let { type } = p; let props = p.props; let children = p.children;
  if (/Ionicon|^Icon$/.test(type || '') && type !== 'Text') { type = 'Text'; children = ['\u25A1']; props = { allowFontScaling: false, style: [{ fontFamily: 'ionicons', fontSize: Number(props.size) || 12 }, props.style] }; }
  const s = flat(props.style); const own = {};
  for (const [k, v] of Object.entries(s)) own[RENAME[k] || k] = v;
  if (own.fontFamily === 'System') delete own.fontFamily;
  return { type, props: { ...props, style: own }, children: children ? children.map(mend) : null };
};
const text = (p) => (typeof p === 'string' ? p : (p.children || []).map(text).join(''));
const segs = (p, st, most, out) => { const s = { ...st, ...flat(p.props.style) }; const m = p.props.maxFontSizeMultiplier ?? most; (p.children || []).forEach((c) => (typeof c === 'string' ? out.push([c, s.fontFamily || null, s.fontWeight || null, s.fontSize || 14, s.lineHeight || 0, s.letterSpacing || 0, s.textTransform || '', String(s.fontVariant || ''), m || 0]) : segs(c, s, m, out))); return out; };
const num = (n) => Math.round(n * 100) / 100;
afterEach(() => {
  if (/guard|phoneScreen/.test(expect.getState().testPath)) return;
  let tree;
  try { tree = require('@testing-library/react-native').screen.toJSON(); } catch (e) { return; }
  if (!tree) return;
  const f = expect.getState().testPath.split('/').pop(); const n = expect.getState().currentTestName;
  const HELPERS = { old: require('./old/phoneScreen').onPhone, lnum: require('./lnum/phoneScreen').onPhone, now: require('../phoneScreen').onPhone, icon: require('./icon_line/phoneScreen').onPhone };
  const page = (Array.isArray(tree) ? tree : [tree]).map(mend).filter((c) => typeof c !== 'string');
  const key = (q) => (typeof q === 'string' ? q : `${q.type}{${Object.entries(flat(q.props.style)).filter(([, v]) => typeof v !== 'object').join(';')}}(${(q.children || []).map(key).join('|')})`);
  const id = page.map(key).join('#');
  if (seen.has(id)) return; seen.add(id);
  for (const [width, height, fontScale] of PHONES) {
    const r = {}; const stop = {};
    for (const [k, onPhone] of Object.entries(HELPERS)) { try { r[k] = onPhone(page, { width, height, fontScale, insets: { top: 47, bottom: 34, left: 0, right: 0 } }); } catch (e) { stop[k] = String(e.message).slice(0, 120); } }
    const ph = `${width}@${fontScale}`; const o = { k: 'page', f, n: n.slice(0, 110), ph, stop, boxes: r.now ? r.now.length : 0, moved: 0, d: [] };
    if (r.old && r.now && r.old.length === r.now.length) {
      r.now.forEach((b, i) => { const a = r.old[i]; const da = ['x', 'y', 'width', 'height'].map((k) => num(b[k] - a[k])); if (da.some((v) => Math.abs(v) > 0.5)) { o.moved++; if (b.part.type === 'Text' && o.d.length < 14) o.d.push([text(b.part).slice(0, 60), [a.x, a.y, a.width, a.height].map(num), [b.x, b.y, b.width, b.height].map(num)]); } });
    }
    o.fig = []; o.icon = [0, 0];
    if (r.now && r.lnum) r.now.forEach((b, i) => { const c = r.lnum[i]; if (b.part.type === 'Text' && (Math.abs(c.height - b.height) > 1 || Math.abs(c.width - b.width) > 2.9)) o.fig.push([text(b.part).slice(0, 70), [b.x, b.y, b.width, b.height].map(num), [c.x, c.y, c.width, c.height].map(num)]); });
    if (r.now && r.icon) r.now.forEach((b, i) => { const c = r.icon[i]; const d = Math.max(Math.abs(c.y - b.y), Math.abs(c.height - b.height)); if (d > 0.5) o.icon[0]++; o.icon[1] = Math.max(o.icon[1], num(d)); });
    say(o);
    if (!r.now) continue;
    r.now.forEach((b, i) => {
      if (b.part.type === 'Text') {
        const s = flat(b.part.props.style); const t = { k: 't', ph, s: segs(b.part, {}, 0, []), nf: b.part.props.allowFontScaling === false, nl: b.part.props.numberOfLines || 0, w: num(b.width), h: num(b.height), pad: ['padding', 'paddingHorizontal', 'paddingVertical', 'paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom', 'borderWidth', 'minHeight', 'height', 'minWidth', 'width', 'flex'].reduce((q, k) => (s[k] == null ? q : { ...q, [k]: s[k] }), {}) };
        const key = JSON.stringify(t); if (!seen.has(key)) { seen.add(key); say(t); }
      }
      const p = b.part.props; const q = r.icon && r.icon[i];
      if (q && (p.onClick || p.onPress || /button|link|tab|switch|checkbox|radio/.test(p.accessibilityRole || ''))) {
        const small = (z) => Math.min(z.width, z.height); if (small(b) >= 43.9 && small(q) < 43.6) { const t = { k: 'tap', f, ph, label: p.accessibilityLabel || text(b.part).slice(0, 40), slop: typeof p.hitSlop === 'object' || typeof p.hitSlop === 'number' ? p.hitSlop : null, now: [num(b.width), num(b.height)], icon: [num(q.width), num(q.height)] }; const key = JSON.stringify(t); if (!seen.has(key)) { seen.add(key); say(t); } }
      }
    });
  }
});
