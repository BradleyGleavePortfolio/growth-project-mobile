/**
 * MEAL-PHOTO-TEST-M: a fake of an installed module is never virtual. jest looks for a virtual module by its bare name, for
 * an installed one by its place on the disk, and a worker keeps the first answer of each file for every suite it runs
 * later. So after a suite with a virtual fake, the next suite's own fake of that module is not found and the real module
 * runs, and the other way round. Which suites share a worker is chance: mealPhotoRepeat, ls992r1.mealChangeKeepsPhoto and
 * SettingsScreen.parity were red by chance (12-24). Every module that a test fakes here is installed.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '../..');
const filesOf = (at: string): string[] => (fs.statSync(at).isDirectory()
  ? fs.readdirSync(at).flatMap((name) => (name === 'node_modules' ? [] : filesOf(path.join(at, name))))
  : [at].filter((file) => /\.[cm]?[jt]sx?$/.test(file)));

it('no suite and no test set-up fakes a module as a virtual one', () => {
  const inRoot = fs.readdirSync(ROOT).filter((name) => /\.[cm]?[jt]sx?$/.test(name)); // jest.setup.js, App.test.tsx
  const files = ['src', 'scripts', 'plugins', '.github', ...inRoot].flatMap((at) => filesOf(path.join(ROOT, at)));
  const virtual = files.filter((file) => /\bvirtual['"]?\s*:\s*true\b/.test(fs.readFileSync(file, 'utf8')));
  expect(virtual.map((file) => path.relative(ROOT, file))).toEqual([]);
  expect(files.filter((file) => /\.test\.[jt]sx?$/.test(file)).length).toBeGreaterThan(1000); // it did look
});
