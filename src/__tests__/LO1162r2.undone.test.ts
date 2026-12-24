/** LO round 2 on growth-project-mobile#1162: parts undone one at a time, each run in a jest of its own, each put back. Run this file alone. */
import { spawnSync } from 'child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'fs';

jest.setTimeout(23 * 60 * 1000);
const EDIT = 'src/screens/client/EditProfileScreen.tsx', DONE = 'src/lib/profileCompletion.ts';
const THEN = 'src/screens/client/__tests__/EditProfile.thenProfile.test.tsx', SIGN = 'src/screens/client/__tests__/EditProfile.signUpAnswers.test.tsx';
const TWO = 'src/__tests__/profileSaveTwoPeople.test.tsx', PAGE = 'src/screens/client/__tests__/EditProfileScreen.test.tsx';
const MINE = 'src/__tests__/LO1162r2.pageAgain.test.tsx', WALKS = 'src/screens/client/__tests__/LO1162r2.walks.test.tsx';
type Change = [file: string, from: string, to: string];
const CASES: [string, Change[], string[]][] = [
  ['0 nothing undone', [], [THEN, SIGN, TWO, PAGE]],
  ['red proof: both code files as before the fix', [[EDIT, '*', 'src/__lo1162__/before.EditProfileScreen.txt'], [DONE, '*', 'src/__lo1162__/before.profileCompletion.txt']], [THEN, SIGN, TWO]],
  ['before the fix, my own cases', [[EDIT, '*', 'src/__lo1162__/before.EditProfileScreen.txt'], [DONE, '*', 'src/__lo1162__/before.profileCompletion.txt']], [MINE]],
  ['1 Bodyweight only keeps the single pieces', [[DONE, "return ['bodyweight_only'];", "return ['bodyweight_only', ...saved.filter((w) => !['full_gym', 'home_gym', 'bodyweight_only'].includes(w))];"]], [THEN, SIGN]],
  ['2 bodyweight_only stays beside a new place', [[DONE, "!['full_gym', 'home_gym', 'bodyweight_only'].includes(word)", "!['full_gym', 'home_gym'].includes(word)"]], [THEN, SIGN]],
  ['3 now and then takes no list along', [[DONE, "if (saved.length === 0) return undefined;", "if (saved.length === 0 || place === 'yes_occasional') return undefined;"]], [THEN, SIGN]],
  ['4 an empty list is filled when a gym is saved', [[DONE, "if (saved.length === 0) return undefined;", "if (saved.length === 0 && p?.has_gym_membership !== true) return undefined;"]], [THEN, SIGN]],
  ['4b the same, my walks', [[DONE, "if (saved.length === 0) return undefined;", "if (saved.length === 0 && p?.has_gym_membership !== true) return undefined;"]], [WALKS]],
  ['5 a failed save forgets that a place was tapped', [[EDIT, "      if (!held()) return;\n      // Phase 11 / Track 3: error haptic on failed", "      if (!held()) return;\n      setField('gymTapped', false);\n      // Phase 11 / Track 3: error haptic on failed"]], [THEN, SIGN, TWO]],
  ['6 a tap on the place already picked does not count', [[EDIT, "gymTapped: true }", "gymTapped: prev.gymTapped || prev.gymMembership !== opt.value }"]], [THEN, SIGN]],
  ['7 Back is off while Save works', [[EDIT, "          onPress={() => navigation.goBack()}\n", "          onPress={() => navigation.goBack()}\n          disabled={saving}\n"]], [SIGN, TWO]],
  ['8 the last look at who is signed in is out, before the page closes', [[EDIT, "      if (!held()) return;\n\n      track(", "      track("]], [SIGN, TWO]],
  ['9 the answer names no source page', [[EDIT, "target: stack.key }", "target: stack.key, source: undefined }"]], [TWO]],
  ['10 the page turns on again only after a failed save', [[EDIT, "    } finally {\n      setSaving(false);\n    }", "      setSaving(false);\n    }"]], [SIGN, TWO, THEN]],
  ['11 Save itself stays on while it works', [[EDIT, "        onPress={handleSave}\n        disabled={saving}", "        onPress={handleSave}"]], [SIGN, TWO]],
  ['12 the diet choices alone stay on', [[EDIT, "              onPress={() => setField('dietType', opt.value)}\n              disabled={saving}", "              onPress={() => setField('dietType', opt.value)}\n              disabled={false}"]], [SIGN]],
  ['try 1: the place and its list always go together', [[EDIT, "form.gymTapped && form.gymMembership ?", "form.gymMembership ?"]], [MINE, THEN, SIGN, TWO, PAGE, WALKS]],
  ['try 2: an untouched page follows the copy on the phone, and that copy stands in for a failed read', [
    [EDIT, "import { useCurrentUser, CurrentUser } from '../../hooks/useCurrentUser';", "import type { CurrentUser } from '../../hooks/useCurrentUser';\nimport { useSavedUser } from '../../hooks/useSavedUser';"],
    [EDIT, "  const currentUser = useCurrentUser();\n", "  const live = useSavedUser();\n  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);\n"],
    [EDIT, "  // The user cache resolves after mount; show the saved values once it loads.\n", "  const untouched = form === initial;\n  useEffect(() => {\n    if (live && untouched) setCurrentUser(live);\n  }, [live, untouched]);\n  // The user cache resolves after mount; show the saved values once it loads.\n"],
    [EDIT, "row?.dietary_restrictions ?? initial.dietRestrictions, initial", "row?.dietary_restrictions ?? profileToForm(readUserCacheSync()).dietRestrictions, initial"],
  ], [MINE, THEN, SIGN, TWO, PAGE]],
];
const report: string[] = [];
it.each(CASES)('%s', (name, changes, specs) => {
  const files = [...new Set(changes.map(([f]) => f))];
  const kept = files.map((f) => readFileSync(f, 'utf8'));
  let line = '';
  try {
    for (const [file, from, to] of changes) {
      if (from === '*') { copyFileSync(to, file); continue; }
      const text = readFileSync(file, 'utf8');
      if (text.split(from).length !== 2) throw new Error(`not found once in ${file}: ${from}`);
      writeFileSync(file, text.replace(from, () => to));
    }
    spawnSync('npx', ['jest', '--ci', '--maxWorkers=3', '--json', '--outputFile=.lo.json', ...specs], { encoding: 'utf8' });
    const r = JSON.parse(readFileSync('.lo.json', 'utf8'));
    const red = r.testResults.flatMap((t: { name: string; message: string; assertionResults: { status: string; title: string }[] }) =>
      t.assertionResults.length ? t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title) : [`CANNOT START ${t.name.split('/').pop()}: ${t.message.slice(0, 200)}`]);
    line = `RESULT ${name} | green ${r.numPassedTests} red ${red.length} | ${red.join(' ## ')}`;
  } catch (e) { line = `RESULT ${name} | ERROR ${String(e)}`; }
  finally { files.forEach((f, i) => writeFileSync(f, kept[i])); }
  report.push(line);
  process.stdout.write(`\n${line}\n`);
});
afterAll(() => { throw new Error(`\n${report.join('\n')}`); });
