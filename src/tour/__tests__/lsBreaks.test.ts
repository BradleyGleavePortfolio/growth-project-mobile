/** LS: my own breaks. Each part undone once in this checkout, the named files run in a child, the part put back. */
import { spawnSync } from 'child_process';
import { readFileSync, unlinkSync, writeFileSync } from 'fs';

const STORE = 'src/tour/tourStore.ts'; const TUT = 'src/tutorial/tutorialStore.ts'; const HOST = 'src/components/tutorial/TutorialHost.tsx';
const T1 = 'src/tour/__tests__/tourStore.test.ts'; const T2 = 'src/tour/__tests__/tourSkipped.test.tsx';
const REOPEN = 'src/tutorial/__tests__/tutorialReopen.test.ts'; const GATE = 'src/lib/__tests__/packagePromptGate.test.ts';
const OUT = 'src/services/__tests__/authActions.onboardingDoneMark.profileCache.test.ts'; const RINGS = 'src/screens/client/__tests__/RingsHomeTour.test.tsx';
const SHEET = 'src/components/tutorial/__tests__/TutorialOverlay.test.tsx'; const TRUTH = 'src/tutorial/__tests__/tutorialTruth.test.tsx';
const SET = 'src/screens/client/settings/__tests__/SettingsScreen.parity.test.tsx'; const CARDS = 'src/components/tutorial/__tests__/tutorialCards.test.tsx';
const FUZZ = 'src/tour/__tests__/lsFuzz.test.ts'; const MINE = 'src/tour/__tests__/lsHost.test.tsx'; const DEL = 'src/services/__tests__/lsDeleted.test.ts';
const B: Array<[string, string, string, string, string[]]> = [
  ['00a control, my own files', STORE, 'const SETTINGS', 'const SETTINGS', [FUZZ, MINE, DEL]],
  ['00b my cure of C1: the front asks while the tour stands open here', HOST, "if (state === 'active') void hydrateTour(userId);", "if (state === 'active') void hydrateTour(userId, useTutorialStore.getState().tutorial.status === 'active');", [MINE, T1, T2, 'src/navigation/__tests__/tourTwoPeople.test.tsx', REOPEN]],
  ['00c my cure of C2: the store is let go before the keys of a deleted account', 'src/services/authActions.ts', "  releaseOutbox();\n", "  releaseOutbox();\n  if (accountLeaving) useTourStore.setState(useTourStore.getInitialState(), true);\n", [DEL, OUT]],
  ['01 control, nothing undone', STORE, 'const SETTINGS', 'const SETTINGS', [T1, T2, REOPEN, GATE, OUT, RINGS, SHEET, TRUTH, SET, CARDS]],
  ['02 "restarted" is never reset', STORE, '  restarted = false;\n  let tour', '  let tour', [T1, T2]],
  ['03 the restart is marked after the request went', STORE, '  restarted = true;\n  change({ restart: true, skipped: false, seen: [] }, true);', '  change({ restart: true, skipped: false, seen: [] }, true);\n  restarted = true;', [T1, T2]],
  ['04 the skip of the account is not taken over', STORE, 'skipped: t.skipped || u.skipped', 'skipped: u.skipped', [T1, T2]],
  ['05 a restart keeps what the account had seen', STORE, '? { skipped: u.skipped, seen: u.seen }', '? { skipped: u.skipped, seen: union(t.seen, u.seen) }', [T1, T2]],
  ['06 a restart is never done with', STORE, ': { restart: false, skipped: unsent.skipped && !held.skipped', ': { restart: unsent.restart, skipped: unsent.skipped && !held.skipped', [T1, T2]],
  ['07 every return to the front asks', STORE, 'if (!state().known || isOpen(state().unsent)) await sync();', 'await sync();', [T1, T2]],
  ['08 the copy of A lands on B', STORE, 'if (state().userId !== userId || copyRead) return;', 'if (copyRead) return;', [T1, T2]],
  ['09 the copy is laid on twice', STORE, 'if (state().userId !== userId || copyRead) return;', 'if (state().userId !== userId) return;', [T1, T2]],
  ['10 the next person waits for the request of the one before', STORE, '  copyRead = false;\n  flight = null;', '  copyRead = false;', [T1, T2]],
  ['11 a caller before the answer gets "not skipped"', STORE, 'live.userId === userId && live.known ? live', 'live.userId === userId ? live', [T1, T2, GATE]],
  ['12 tour: null counts as an older server', STORE, 'if (tour === undefined)', 'if (!tour)', [T1]],
  ['13 a tap with nobody signed in counts', STORE, '  if (!state().userId) return;\n', '', [T1]],
  ['14 two taps on Skip are two requests', STORE, 'if (!state().skipped) change', 'change', [T1]],
  ['15 a tour ended by the account is not written down', TUT, "celebration: null, notice: null });\n    persist(useTutorialStore.getState());", 'celebration: null, notice: null });', [T2]],
  ['16 a tour that runs here ends when another phone saw it', TUT, "tour.userId === userId && tour.skipped && tutorial.status === 'active'", "tour.userId === userId && (tour.skipped || tour.seen.includes('story')) && tutorial.status === 'active'", [T2, REOPEN]],
  ['17 "story" also stops a paused tour', TUT, "(s.tutorial.status === 'not_started' && tour.seen.includes('story'))", "tour.seen.includes('story')", [T2, TRUTH, SHEET]],
  ['18 the open gate is left though a start waits', TUT, "if (!useTutorialStore.getState().pendingStart) dispatchTutorial({ type: 'OPENED' });", "dispatchTutorial({ type: 'OPENED' });", [REOPEN, T2]],
  ['19 the saved copy still to send loses its restart', STORE, '{ restart: copy.unsent.restart,', '{ restart: false,', [T1]],
  ['20 the saved copy still to send loses what was seen', STORE, 'seen: union(copy.unsent.seen, tapped.seen)', 'seen: tapped.seen', [T1]],
  ['21 the host listens to every change of the app', HOST, "if (state === 'active') void hydrateTour(userId);", 'void hydrateTour(userId); void state;', [T2]],
  ['22 the host hears "known" only, not the later skip', HOST, '[tourKnown, tourSkipped]', '[tourKnown]', [T2]],
  ['23 seen elsewhere still asks the setup questions', HOST, 'const over = tourSkipped || storySeen;', 'const over = tourSkipped;', [T2]],
  ['24 the place in the tour is written before the skip', 'src/components/tutorial/TutorialOverlay.tsx', "skipTour(); // first, so the phone writes it before the place in the tour\n                dispatchTutorial({ type: 'PAUSE' });", "dispatchTutorial({ type: 'PAUSE' });\n                skipTour();", [T2, SHEET]],
  ['25 Skip tells the account only', 'src/components/tutorial/TutorialOverlay.tsx', "in the tour\n                dispatchTutorial({ type: 'PAUSE' });", 'in the tour', [T2, SHEET]],
  ['26 the row starts without a restart', 'src/screens/client/settings/ClientTutorialSetting.tsx', 'startClientTutorial(null, { restart: true });', 'startClientTutorial(null);', [T2, TRUTH, SET]],
  ['27 the start sheet looks at a waiting start before the skip', 'src/lib/packagePromptGate.ts', "  if (tour?.skipped) return 'completed';\n  const live = useTutorialStore.getState();\n  if (live.pendingStart) return 'starting';", "  const live = useTutorialStore.getState();\n  if (live.pendingStart) return 'starting';\n  if (tour?.skipped) return 'completed';", [GATE]],
  ['28 an ordinary sign-out takes the copy along', 'src/services/authActions.ts', "  'macro_targets:', //", "  'tgp.tour.v1:', 'macro_targets:', //", [OUT]],
  ['29 the header asks on the older Home too', 'src/components/home/HomeHeaderActions.tsx', 'useTourLeavesClosedChat(rings && hasCoach', 'useTourLeavesClosedChat(hasCoach', [RINGS, CARDS]],
  ['30 a skipped: false goes along', STORE, '...(sent.skipped && { skipped: true }),', 'skipped: sent.skipped as true,', [T1, T2]],
  ['31 a "not skipped" goes up when the copy cannot be read', STORE, "if (typeof copy?.skipped !== 'boolean') return null;", 'if (!copy) return null;', [T1]],
  ['32 the late skip of the account leaves the start waiting', TUT, '  if (!pendingStart) return;\n', '  if (!pendingStart || tour.skipped) return;\n', [T2, GATE]],
];
const out: string[] = [];
it.each(B)('%s', (name, file, was, now, tests) => {
  const text = readFileSync(file, 'utf8');
  expect(text.split(was).length).toBe(2);
  writeFileSync(file, text.replace(was, () => now));
  const store = readFileSync(STORE, 'utf8');
  if (name.startsWith('00b')) {
    expect(store).toContain('hydrateTour(userId: string)'); expect(store).toContain('if (!state().known || isOpen');
    writeFileSync(STORE, store.replace('hydrateTour(userId: string)', 'hydrateTour(userId: string, ask = false)').replace('if (!state().known || isOpen', 'if (ask || !state().known || isOpen'));
  }
  try {
    const r = spawnSync('npx', ['jest', '--ci', '--json', '--outputFile=ls-out.json', ...tests], { encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined } as unknown as NodeJS.ProcessEnv, maxBuffer: 1 << 28 });
    let red: string[] = []; let total = 0;
    try {
      const j = JSON.parse(readFileSync('ls-out.json', 'utf8')); unlinkSync('ls-out.json'); total = j.numTotalTests;
      red = j.testResults.flatMap((f: { name: string; message: string; assertionResults: Array<{ status: string; fullName: string }> }) => {
        const bad = f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName);
        return bad.length || !f.message || f.assertionResults.length ? bad : [`FILE DID NOT RUN ${f.name} ${f.message.slice(0, 200)}`];
      });
    } catch (e) { red = [`NO RESULT ${String(e)} ${r.stderr.slice(-400)}`]; }
    for (const l of `${r.stdout}\n${r.stderr}`.split('\n').filter((x) => /LSFUZZ|LSDEL/.test(x))) process.stderr.write(`${name.slice(0, 3)} ${l.trim().slice(0, 1500)}\n`);
    if (name.startsWith('00')) process.stderr.write(`${name.slice(0, 3)} RED: ${red.join(' || ')}\n`);
    out.push(`LSBREAK ${name} | ${red.length} of ${total} red | ${red[0] ?? 'SURVIVED'}`);
    process.stderr.write(`${out[out.length - 1]}\n`);
  } finally { if (name.startsWith('00b')) writeFileSync(STORE, store); writeFileSync(file, text); }
}, 240000);
afterAll(() => { process.stderr.write(`\n${out.join('\n')}\n`); });
