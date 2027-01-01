/**
 * HIDDEN-OUT-M: the files a build of the app holds. The bundler packs what App.tsx and index.ts reach by import (also
 * behind a switch that is off) and nothing else, so a page whose import is gone is out of the build even while its file
 * still lies in src.
 */
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..');
const ENDS = ['', '.tsx', '.ts', '.js', '.jsx', '.ios.tsx', '.android.tsx', '.ios.ts', '.android.ts', '.native.ts', '.native.tsx', '/index.ts', '/index.tsx'];
const filesAt = (at: string) => ENDS.map((end) => at + end).filter((name) => fs.existsSync(name) && fs.statSync(name).isFile());
const withoutComments = (at: string) => fs.readFileSync(at, 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');

/** The code of a file of {@link inBuild}, without its comment lines. */
export const codeOf = (file: string): string => withoutComments(path.join(ROOT, file));

/** From the root of the repository, with forward slashes: `src/screens/client/HomeScreen.tsx`. */
export const inBuild: ReadonlySet<string> = (() => {
  const seen = new Set<string>();
  const next = ['App.tsx', 'index.ts'].map((name) => path.join(ROOT, name)).filter((at) => fs.existsSync(at));
  while (next.length) {
    const at = next.pop() as string;
    if (seen.has(at)) continue;
    seen.add(at);
    if (!/\.[jt]sx?$/.test(at)) continue;
    for (const [, spec] of withoutComments(at).matchAll(/(?:from\s+|import\s*\(\s*|require\(\s*|import\s+)['"](\.[^'"]+)['"]/g)) {
      next.push(...filesAt(path.resolve(path.dirname(at), spec)));
    }
  }
  return new Set([...seen].map((at) => path.relative(ROOT, at).split(path.sep).join('/')));
})();
