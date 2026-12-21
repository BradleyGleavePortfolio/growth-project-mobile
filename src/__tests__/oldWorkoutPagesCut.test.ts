// WORKOUT-OLD-DELETE-M (owner #203-E182; OR-1218-12 b, g): the two old workout pages nothing could open stay cut,
// the coach "Templates" route always mounts the Programs library, and what item g keeps is still there.
// Shape reused from m#997 (reachabilityGates.test.ts, G1 to G4) and m#751 (mealPlanRetired150.test.ts, the floor).
import * as fs from 'fs';
import * as path from 'path';

const SRC = path.join(__dirname, '..');
// Every non-test file under src, docs included: a README line is a way to bring a name back too.
const sources = (root: string): Array<{ file: string; text: string }> => {
  const out: Array<{ file: string; text: string }> = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== '__tests__') walk(p);
      } else if (/\.(ts|tsx|js|jsx|json|md)$/.test(e.name) && !/\.test\./.test(e.name)) {
        out.push({ file: path.relative(root, p), text: fs.readFileSync(p, 'utf8') });
      }
    }
  };
  walk(root);
  return out;
};
const walked = sources(SRC);
const read = (...parts: string[]) => walked.find((f) => f.file === path.join(...parts))?.text ?? '';
const holding = (text: string) => walked.filter((f) => f.text.includes(text)).map((f) => f.file);
const CUT = [
  ['ExerciseLogModal', path.join('components', 'ExerciseLogModal.tsx')],
  ['ProgramTemplatesScreen', path.join('screens', 'coach', 'ProgramTemplatesScreen.tsx')],
] as const;

describe('the old workout pages stay cut (WORKOUT-OLD-DELETE-M, owner #203-E182, OR-1218-12 b)', () => {
  it.each(CUT)('G1: %s has no file', (_name, file) => {
    expect(fs.existsSync(path.join(SRC, file))).toBe(false);
  });

  it.each(CUT)('G2: no non-test file under src holds the text %s', (name) => {
    expect(holding(name)).toEqual([]);
    expect(walked.length).toBeGreaterThan(100);
  });

  it('G3: no non-test file under src holds the hook only the old Templates screen used', () => {
    expect(holding('usePostClientGuidelines')).toEqual([]);
    expect(walked.length).toBeGreaterThan(100);
  });

  it('G4: the Templates route mounts the Programs library with no choice', () => {
    const nav = read('navigation', 'CoachNavigator.tsx');
    expect(nav).toMatch(/name="Templates"\s+component=\{ProgramsStackNavigator\}/);
    expect(nav).not.toContain('featureFlags.mwbPrograms ?');
  });

  it('G5 (control): the same walk finds the one Templates route and the Programs library import', () => {
    const nav = read('navigation', 'CoachNavigator.tsx');
    expect(nav.match(/name="Templates"/g) ?? []).toHaveLength(1);
    expect(nav).toContain("import ProgramsStackNavigator from './ProgramsStackNavigator';");
    expect(walked.length).toBeGreaterThan(100);
  });

  it('G6 (item g): coachApi keeps the three guideline calls', () => {
    const api = read('services', 'api.ts');
    expect(api).toMatch(/postGuidelines: \(clientId: string, guidelines: string\) =>\s+api\.post\(`\/coach\/guidelines\/\$\{clientId\}`, \{ guidelines \}\)/);
    expect(api).toMatch(/getGuidelines: \(clientId: string\) =>\s+api\.get\(`\/coach\/guidelines\/\$\{clientId\}`\)/);
    expect(api).toMatch(/getMyGuidelines: \(config\?: RetryableConfig\) =>\s+api\.get\('\/coach\/my-guidelines', config\)/);
  });

  it('G7 (item g): clients still read the guidelines their coach sent', () => {
    expect(read('screens', 'client', 'CoachGuidelinesScreen.tsx')).toContain('.getMyGuidelines(');
    expect(read('screens', 'client', 'learn', 'learnData.ts')).toContain('coachApi.getMyGuidelines(');
    expect(read('navigation', 'ClientNavigator.tsx').match(/name="CoachGuidelines"/g) ?? []).toHaveLength(2);
  });
});
