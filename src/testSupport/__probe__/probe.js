// Lays every page a suite leaves drawn at the end of a case out with the helper before and after the fix round.
const crypto = require('crypto');
const seen = new Set(); const texts = new Set(); const hosts = {}; const stops = {}; const styles = {}; let kept = 0; const rows = [];
let suite = '';
const SIZES = [[390, 844, 1], [390, 844, 1.35], [375, 812, 1.35], [393, 852, 1.35], [360, 800, 1.15], [360, 800, 1.3], [320, 568, 1], [320, 568, 1.3]];
const words = (p) => (p.children || []).map((c) => (typeof c === 'string' ? c : words(c))).join('');
const flat = (s) => (Array.isArray(s) ? Object.assign({}, ...s.map(flat)) : s || {});
const note = (part, inText, style) => {
  if (typeof part === 'string') return;
  const own = flat(part.props && part.props.style);
  const h = (hosts[part.type] = hosts[part.type] || {});
  for (const k of Object.keys(part.props || {})) if (part.props[k] !== undefined) h[k] = (h[k] || 0) + 1;
  if (part.type === 'View' && (part.props.width != null || part.props.height != null)) h.__sized = (h.__sized || 0) + 1;
  for (const [k, v] of Object.entries(own)) if (v != null) styles[k] = (styles[k] || 0) + 1;
  if (part.type === 'Text') {
    const st = { ...style, ...own };
    for (const c of part.children || []) {
      if (typeof c === 'string') texts.add(JSON.stringify([st.fontFamily || null, st.fontSize || 14, st.lineHeight || null, st.letterSpacing || 0, st.fontWeight || null, st.fontVariant || null, st.textTransform || null, c.slice(0, 90), inText ? 1 : 0]));
      else note(c, true, st);
    }
    if (!inText && (part.children || []).some((c) => typeof c !== 'string' && c.type === 'Text' && flat(c.props.style).fontSize && flat(c.props.style).fontSize !== own.fontSize)) h.__mixed = (h.__mixed || 0) + 1;
    return;
  }
  for (const c of part.children || []) note(c, false, {});
};
beforeAll(() => {
  suite = expect.getState().testPath.replace(/^.*\/src\//, 'src/');
  try { const { Dimensions } = require('react-native'); const w = { width: 390, height: 844, scale: 3, fontScale: 1 }; Dimensions.set({ window: w, screen: w }); } catch (e) { /* a suite with its own stand-in */ }
});
const rect = (p) => [p.x, p.y, p.width, p.height].map((n) => Math.round(n * 10) / 10);
afterEach(() => {
  if (kept >= 14) return;
  let tree;
  try { tree = require('@testing-library/react-native').screen.toJSON(); } catch (e) { return; }
  if (!tree) return;
  const all = Array.isArray(tree) ? tree : [tree];
  let key; try { key = crypto.createHash('sha1').update(JSON.stringify(all.map(function strip(p) { return typeof p === 'string' ? p : [p.type, flat(p.props.style), (p.children || []).map(strip)]; }))).digest('hex'); } catch (e) { return; }
  if (seen.has(key)) return; seen.add(key); kept++;
  try { all.forEach((p) => note(p, false, {})); } catch (e) { rows.push(`note failed ${e.message}`); }
  const was = require('./phoneScreenOld').onPhone; const now = require('../phoneScreen').onPhone;
  for (const [width, height, fontScale] of SIZES) {
    const phone = { width, height, fontScale, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
    const run = (f) => { try { return f(all, phone); } catch (e) { return String(e.message).split('\n')[0].slice(0, 120); } };
    const a = run(was), b = run(now);
    if (typeof b === 'string') { stops[`NEW ${b}`] = (stops[`NEW ${b}`] || 0) + 1; }
    if (typeof a === 'string') { stops[`OLD ${a}`] = (stops[`OLD ${a}`] || 0) + 1; }
    if (typeof a === 'string' || typeof b === 'string') { rows.push({ t: expect.getState().currentTestName.slice(-90), at: `${width}@${fontScale}`, laid: [typeof a !== 'string', typeof b !== 'string'] }); continue; }
    const moved = a.map((p, i) => [p, b[i]]).filter(([p, q]) => [p.x - q.x, p.y - q.y, p.width - q.width, p.height - q.height].some((d) => Math.abs(d) > 0.5));
    // A change that starts somewhere: the box itself changed its size, and it is a text, a field or an icon.
    const first = moved.filter(([p, q]) => p.part.type === 'Text' || /TextInput/.test(p.part.type)).slice(0, 7).map(([p, q]) => `"${words(p.part).slice(0, 46)}" ${rect(p)} -> ${rect(q)}`);
    const nan = b.filter((p) => [p.x, p.y, p.width, p.height].some((n) => !Number.isFinite(n))).length;
    rows.push({ t: expect.getState().currentTestName.slice(-90), at: `${width}@${fontScale}`, boxes: b.length, moved: moved.length, nan, first });
  }
});
afterAll(() => {
  const out = [`PRB ${JSON.stringify({ suite, kept, rows })}`, `PRH ${JSON.stringify({ suite, hosts, stops, styles })}`, `PRT ${JSON.stringify([...texts])}`];
  require('fs').writeSync(2, `\n${out.join('\n')}\n`);
});
