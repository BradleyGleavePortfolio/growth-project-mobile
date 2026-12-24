/**
 * The roads a walk takes, as data. A road is one start of the app on one page of the stand-in (src/screenshots); a step
 * is what a person does next, the page that must then stand there, and one picture. A thing is found by its testID, else
 * by the words on it, never by its place on the glass. `route` is the page's name in the shipping navigator, which
 * scripts/__tests__/iosSimulatorWalk.test.js holds against the navigators. `do` is Maestro's own language.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

/** What the app says when a read failed: the one list, kept with the web pictures. */
const TROUBLE = read('scripts/capture-screenshots-web.js').match(/const TROUBLE = \/(.+)\/i;/)[1];

const screens = { exports: {} };
vm.runInNewContext(ts.transpileModule(read('src/screenshots/screens.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { exports: screens.exports });

const plain = (words) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Waits until the words are on the page, alone or inside a longer line. Several: any one of them. */
const see = (...words) => ({ extendedWaitUntil: { visible: `[\\s\\S]*(${words.map(plain).join('|')})[\\s\\S]*`, timeout: 60000 } });
const toEnd = { repeat: { times: 5, commands: [{ swipe: { start: '50%,70%', end: '50%,25%', duration: 250 } }] } };

/** The six pages of the stand-in: the words that must be there, a picture, the end of the page, a picture. */
const pagesOf = (audience) => screens.exports.SCREENSHOT_TARGETS.filter((t) => t.audience === audience).map((t) => {
  const [first, ...rest] = [[t.readyText, t.readyTextSwitchOn].filter(Boolean), ...(t.alsoReadyText ?? []).map((w) => [w])];
  // What is not on the glass yet is scrolled to, down and then up again: the list is not in the order of the page.
  const find = (words) => [['DOWN', true], ['UP', false]].map(([direction, optional]) => ({ scrollUntilVisible: {
    element: { text: see(...words).extendedWaitUntil.visible }, direction, optional, timeout: 15000, speed: 60, visibilityPercentage: 50 } }));
  return { name: t.slug, open: t.slug, steps: [
    { page: t.slug, route: t.route, do: [see(...first)] },
    { page: `${t.slug}-end`, route: t.route, do: [...rest.flatMap(find), toEnd] },
  ] };
});

const CLIENT = [];
const COACH = [];

const roadsOf = (who) => ({ client: [...pagesOf('client'), ...CLIENT], coach: [...pagesOf('coach'), ...COACH] })[who];

/** One road in Maestro's language. `first` is the number of its first step; `helper` hears when a step begins and ends. */
function flowOf(road, first, helper) {
  const tell = (what) => ({ runScript: { file: path.join(__dirname, 'tell.js'), env: { TELL: `${helper}/${what}` } } });
  const names = road.steps.map((step) => step.page);
  const commands = [
    'stopApp', { openLink: `tgp://screenshot/${road.open}` },
    // The phone's own question, "Open in ...?", when a link comes from outside.
    { runFlow: { when: { visible: '^Open$' }, commands: [{ tapOn: '^Open$' }] } },
    ...road.steps.flatMap((step, i) => [
      tell(`begin/${first + i}`), ...step.do, { assertNotVisible: `[\\s\\S]*(${TROUBLE})[\\s\\S]*` }, tell(`end/${first + i}`),
    ]),
  ];
  const head = { appId: 'com.growthproject.app', name: road.name, onFlowComplete: [tell('over')] };
  return { names, flow: `${JSON.stringify(head)}\n---\n${JSON.stringify(commands, null, 1)}\n` }; // JSON is YAML
}

module.exports = { TROUBLE, flowOf, roadsOf };
