/**
 * REFINE-985R3 FONT-1 (LO-985R2 C2 = LS-985R2 C1). A fontFamily that names a face the app never loads is drawn in the
 * phone's own face, and a style test that pins the name cannot tell. The class: every Inter_ or CormorantGaramond_
 * face named under src or in App.tsx is one App.tsx's useFonts loads before any screen is drawn (both read from the
 * files). Found at m#985's reviewed head: the DM bar's coach tile (ThreadHeader.tsx voiceBTileText) and the space
 * chat row's coach initial (SpaceChatRow.tsx coachInitial), both CormorantGaramond_600SemiBold.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '../..');
const FACE = /['"`]((?:Inter|CormorantGaramond)_[0-9]{3}[A-Za-z]+(?:_Italic)?)['"`]/g;

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === '__tests__' || d.name === 'node_modules' ? [] : sources(p);
    return /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) ? [p] : [];
  });
}

/** The faces App.tsx hands to useFonts, by the names it imports them under. */
function loadedByApp(): string[] {
  const app = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
  const block = /useFonts\(\{([\s\S]*?)\}\)/.exec(app);
  if (!block) throw new Error('App.tsx no longer calls useFonts({ ... })');
  return block[1].split(/[\s,]+/).map((w) => w.split(':')[0].trim()).filter((w) => /^(Inter|CormorantGaramond)_/.test(w));
}

/**
 * Found, not fixed (REFINE-985R3): faces named in a file that App.tsx does not load, with the line at this round's
 * head. The italic is loaded by a useFonts call in each file that names it, so it is drawn once that screen has
 * mounted; Inter_700Bold is loaded nowhere. Neither is this PR's screen.
 */
const KNOWN = [
  'src/components/log/FoodDayView.tsx CormorantGaramond_400Regular_Italic', // :620, its own useFonts :151
  'src/components/roman/RomanHeldCard.tsx CormorantGaramond_400Regular_Italic', // :150, its own useFonts :34
  'src/screens/client/learn/CourseParts.tsx CormorantGaramond_400Regular_Italic', // :73, its own useFonts :29
  'src/screens/client/learn/LearnScreen.tsx CormorantGaramond_400Regular_Italic', // :166, its own useFonts :31
  'src/screens/client/mealplan/planStyleC.tsx CormorantGaramond_400Regular_Italic', // :349, its own loader :48
  'src/screens/client/train/CoachNoteCard.tsx CormorantGaramond_400Regular_Italic', // :17, its own useFonts :24
  'src/screens/client/workouts/workoutStyleC.tsx CormorantGaramond_400Regular_Italic', // :77, its own loader :79
  'src/screens/client/workouts/workoutStyleC.tsx CormorantGaramond_500Medium_Italic', // LINE-FRAME-M: the same loader, for the "Line by line" pages
  'src/screens/client/active-workout/line/LinePage.tsx CormorantGaramond_500Medium_Italic', // asks that loader for it
  'src/screens/client/active-workout/line/LineStartList.tsx CormorantGaramond_500Medium_Italic', // LINE-START-M: the same
  'src/screens/consultation/components.tsx CormorantGaramond_400Regular_Italic', // :127, its own useFonts :130
  'src/screens/coach/cross-pillar/PracticeSelectionScreen.tsx Inter_700Bold', // :251, loaded nowhere
];

describe('every Inter and Cormorant Garamond face the app names is one it loads', () => {
  const loaded = loadedByApp();

  it('App.tsx loads the faces the DM bar\'s coach tile and the space chat row\'s coach initial ask for', () => {
    expect(loaded).toEqual(expect.arrayContaining(['CormorantGaramond_400Regular', 'CormorantGaramond_500Medium',
      'CormorantGaramond_600SemiBold', 'Inter_400Regular', 'Inter_500Medium', 'Inter_600SemiBold']));
  });

  it('no file under src, nor App.tsx, names a face App.tsx does not load (beyond the listed ones)', () => {
    const named = [...sources(path.join(ROOT, 'src')), path.join(ROOT, 'App.tsx')].flatMap((file) => {
      const rel = path.relative(ROOT, file).split(path.sep).join('/');
      const faces = new Set([...fs.readFileSync(file, 'utf8').matchAll(FACE)].map((m) => m[1]));
      return [...faces].map((face) => ({ rel, face }));
    });
    expect(named.length).toBeGreaterThan(100); // the walk found the app
    const notLoaded = named.filter((n) => !loaded.includes(n.face)).map((n) => `${n.rel} ${n.face}`)
      .filter((entry) => !KNOWN.includes(entry)).sort();
    expect(notLoaded).toEqual([]);
  });

  // The index of a font package asks for every weight, and Metro puts each file it meets into the app: 28 files for 8
  // in use. Each face is asked for by its own path, and only a face some page names.
  it('the app takes the files of the faces it draws, and no others', () => {
    const files = [...sources(path.join(ROOT, 'src')), path.join(ROOT, 'App.tsx'), path.join(ROOT, 'index.ts')]
      .map((file) => fs.readFileSync(file, 'utf8'));
    const asked = files.flatMap((text) => [...text.matchAll(/(?:from |import |require\(|import\()['"]@expo-google-fonts\/([^'"]+)['"]/g)]
      .map((m) => m[1]));
    expect([...new Set(asked)].sort()).toEqual([
      'cormorant-garamond/400Regular', 'cormorant-garamond/400Regular_Italic', 'cormorant-garamond/500Medium',
      'cormorant-garamond/500Medium_Italic', 'cormorant-garamond/600SemiBold', 'cormorant-garamond/useFonts',
      'inter/400Regular', 'inter/500Medium', 'inter/600SemiBold',
    ]);
  });
});

/**
 * DEVICE-MENDS-M: on Android the day headings of the client's calendar stood in the phone's own slanted letters. Each face
 * is loaded as the upright, regular one of its name (expo-font, setTypeface NORMAL). Asked for that name slanted or bold,
 * Android finds no file and takes its own letters (ReactFontManager.kt); an iPhone draws the file it has. A slanted text
 * names a slanted face (useCoachItalic), and a bold one a bold face.
 */
describe('no text asks for an app face in a style that Android has no file for', () => {
  const asks = (words: RegExp) => sources(path.join(ROOT, 'src')).filter((file) => words.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(ROOT, file).split(path.sep).join('/')).sort();

  it('slanted (beyond the listed ones)', () => {
    expect(asks(/fontStyle: *['"](italic|oblique)|fontStyle=["']italic/)).toEqual([
      'src/components/log/FoodDayView.tsx', // until its own slanted face has come
      'src/components/messaging/RomanDraftMark.tsx', // drawn slanted on purpose: Inter would need a slanted face
      'src/components/roman/RomanHeldCard.tsx', // until its own slanted face has come
      'src/screens/client/habits/ring/HabitsRing.tsx', // drawn slanted on purpose, as RomanDraftMark
      'src/screens/coach/CoachHomeScreen.tsx', // names no app face: the phone's own letters on an iPhone too
    ]);
  });

  it('bold', () => {
    expect(asks(/fontWeight: *['"]?(700|800|900|bold)|fontWeight=["'](700|800|900|bold)/)).toEqual([]);
  });
});
