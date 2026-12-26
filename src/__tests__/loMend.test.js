/** LO: the smallest mend of the finding, put in for a moment: its case is green, the suites beside it stay green. Lane only. */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '../..');
const at = path.join(ROOT, 'src/services/chatPhotos.ts');
test('with the two cache folders erased at sign-out', () => {
  const was = fs.readFileSync(at, 'utf8');
  const from = "  await erase(folder(account));\n}\n";
  expect(was.split(from)).toHaveLength(2);
  const out = '/tmp/lo-mend.json';
  try {
    fs.writeFileSync(at, was.replace(from, () => "  await erase(folder(account));\n  await Promise.all(['ImagePicker/', 'ImageManipulator/'].map((dir) => erase(`${cacheDirectory}${dir}`)));\n}\n").replace("import { copyAsync,", () => "import { cacheDirectory, copyAsync,"));
    process.stdout.write(`LO-MEND ${fs.readFileSync(at, 'utf8').split('\n').filter((l) => /cacheDirectory/.test(l)).join(' | ')}\n`);
    const env = { ...process.env };
    delete env.JEST_WORKER_ID; delete env.NODE_ENV;
    spawnSync('npx', ['jest', '--ci', '--silent', '--json', `--outputFile=${out}`, '--runTestsByPath', 'src/services/__tests__/LO1260R1.pickedFilesStay.btest.test.ts', 'src/services/__tests__/chatPhotoLine.test.ts', 'src/__tests__/chatPhotoSend.test.tsx'], { cwd: ROOT, env, stdio: 'ignore', timeout: 400_000 });
    const res = JSON.parse(fs.readFileSync(out, 'utf8'));
    process.stdout.write(`LO-MEND ${res.numFailedTests} red of ${res.numTotalTests} ${res.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title)).join(' | ')} ${res.testResults.map((t) => (t.message || '').slice(0, 300)).join('')}\n`);
    expect([res.numFailedTests, res.numTotalTests]).toEqual([0, 134]);
  } finally {
    fs.writeFileSync(at, was);
    fs.rmSync(out, { force: true });
  }
}, 420_000);
