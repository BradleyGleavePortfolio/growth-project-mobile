/** PHONE-LOOKS-3-M: a switch that names no colour for its knob gets Android's own blue-green one. Every switch names it. */
import fs from 'fs';
import path from 'path';

const SRC = path.join(__dirname, '..');
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const at = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === '__tests__' ? [] : files(at);
  return /\.tsx$/.test(e.name) && !/\.test\./.test(e.name) ? [at] : [];
});
/** The tag that begins at `at`, to its closing sign outside braces. */
const tag = (text: string, at: number) => {
  let depth = 0;
  for (let i = at; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') depth -= 1;
    else if (text[i] === '>' && depth === 0) return text.slice(at, i + 1);
  }
  return text.slice(at);
};

it('every switch of the app names the colour of its knob', () => {
  const found = files(SRC).flatMap((file) => {
    const text = fs.readFileSync(file, 'utf8');
    return Array.from(text.matchAll(/<Switch\b/g), (m) => ({ file: path.relative(SRC, file), tag: tag(text, m.index ?? 0), text }));
  });
  expect(found.length).toBeGreaterThan(15);
  const named = ({ tag: t, text }: { tag: string; text: string }) =>
    /thumbColor=/.test(t) || (/\{\.\.\.track\}/.test(t) && /const track = \{[^\n]*thumbColor:/.test(text));
  expect(found.filter((one) => !named(one)).map((one) => one.file)).toEqual([]);
});
