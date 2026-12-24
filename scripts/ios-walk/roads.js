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

const tap = (id) => ({ tapOn: { id } });
const seeId = (id) => ({ extendedWaitUntil: { visible: { id }, timeout: 60000 } });
const press = (words) => ({ tapOn: see(words).extendedWaitUntil.visible });
const type = (words) => ({ inputText: words });
const to = (id) => ({ scrollUntilVisible: { element: { id }, timeout: 20000, speed: 60, centerElement: true } });
const step = (page, route, ...what) => ({ page, route, do: what });

const CLIENT = [
  { name: 'food', open: '04-food', steps: [
    step('food-day', 'Log', see('Oats with berries')),
    step('food-add', 'Log', to('food-day-add'), tap('food-day-add'), see('Search foods...')),
    step('food-search', 'Log', press('Search foods...'), type('banana'), see('Banana, raw')),
    step('food-portion', 'Log', press('Banana, raw'), seeId('quantity-log-food')),
    step('food-saved', 'Log', tap('quantity-log-food'), see('Banana, raw')),
  ] },
  { name: 'messages', open: '05-messages', steps: [
    step('message-typed', 'Messages', see('Traveling Thursday'), press('Message text'),
      type('Legs are sore after Monday, so I took it easy on the squats today. Can we swap the lunges for step ups this week?')),
    step('message-sent', 'Messages', press('Send message'), see('swap the lunges')),
  ] },
  { name: 'workout', open: '01-home', steps: [
    step('train', 'WorkoutMain', see('Message Sam'), press('Train'), seeId('train-start')),
    step('workout-live', 'ActiveWorkout', tap('train-start'), see('Finish workout')),
    step('workout-weight', 'ActiveWorkout', to('set-weight-0-0'), tap('set-weight-0-0'), { eraseText: 5 }, type('140')),
    step('workout-set-ticked', 'ActiveWorkout', tap('set-done-0-0'), see('+30s')),
    step('workout-all-sets', 'ActiveWorkout', ...['0-1', '0-2', '1-0', '1-1', '1-2'].flatMap((set) => [to(`set-done-${set}`), tap(`set-done-${set}`)])),
    step('workout-finished', 'ActiveWorkout', press('Finish workout'), seeId('workout-summary-c5')),
    step('workout-sent', 'WorkoutMain', tap('send-to-coach'), see('2 of 4 done')),
  ] },
  { name: 'roman', open: '02-roman', steps: [
    step('roman-question', 'RomanChat', see('top of your food log'), press('Message Roman'), type('What is for dinner tonight?')),
    step('roman-answer', 'RomanChat', press('Send message'), see('290 kcal for the evening')),
  ] },
];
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
