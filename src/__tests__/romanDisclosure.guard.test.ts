/**
 * ROMAN-NOTICE-M (owner 12-30): "Roman is an AI, not a human. Replies are artificially generated." stands at every door to
 * Roman; in the chat itself ROMAN-CHAT's one line (<RomanChatLine />, 01-01) stands under the box instead. Every product file under src is read with the TypeScript parser. What it finds is a
 * place that opens the chat ('RomanChat', or 'AIGuide', the older name a notification brings), draws the chat page or talks to
 * Roman through its hook (<RomanChatScreen />, useRomanChat, whatever the page is called), draws the box in which Roman is
 * asked, or says "Ask Roman". Each file with such doors stands in DOORS with how many it has and where its line is. One more
 * of these kinds, in a new file or in a known one, turns this red: draw <RomanDisclosure /> beside it, then count it here. A
 * line that goes turns it red as well.
 * What it does not find: a button that leads to Roman in other words or by a picture alone (the three known today are in
 * DRAFTS), and a page that calls the server by a hook of its own.
 */
import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';
import { ROMAN_CHAT_LINE, ROMAN_DISCLOSURE } from '../components/roman/romanVoice';

const SRC = path.resolve(__dirname, '..');
const CHAT = 'screens/roman/RomanChatScreen.tsx'; // the chat page: the line is at the foot of every state of it
type Door = { doors: number } & ({ lines: number } | { lineIn: string } | { why: string });

const DRAFT = 'a coach asks for one draft, reads it and sends it, there is no talk with Roman: no line (operator, 12-30)';
/** The seven places of that kind, by name, with words that stand on each. The first four say "Ask Roman" and are in DOORS too. */
const DRAFTS: [place: string, file: string, says: string][] = [
  ["a client's summary, and the sheet it opens", 'screens/coach/client-detail/SummaryTab.tsx', 'Ask Roman to draft a check-in nudge'],
  ['a client whose plan ended, and the draft sheet', 'screens/coach/home-v11/PlanEnded.tsx', 'Ask Roman to write'],
  ['the lookup of clients, and the same sheet', 'screens/coach/lookup/ClientLookupScreen.tsx', 'Ask Roman to write to'],
  ['a week in the program editor', 'screens/coach/programs/ProgramEditorScreen.tsx', 'label="Ask Roman"'],
  ["a client's workouts", 'screens/coach/client-detail/WorkoutsTab.tsx', 'with Roman`}'],
  ["a client's check-in", 'screens/coach/client-detail/TimelineTab.tsx', 'Draft a reply'],
  ["the section Roman on a client's page", 'components/coach/CoachAiSection.tsx', 'Generate workout program'],
];
const DOORS: Record<string, Door> = {
  // with the line; a second one is its words in the label of what is tapped
  'components/home/rings/HomeRomanLine.tsx': { doors: 3, lines: 2 }, // one button, its words seen and heard
  'screens/client/MessagesInboxScreen.tsx': { doors: 2, lines: 2 },
  'screens/client/YouScreen.tsx': { doors: 1, lines: 2 },
  'components/copilot/CopilotComposer.tsx': { doors: 1, lines: 2 },
  'screens/coach/home-v11/CoachHomeV11.tsx': { doors: 3, lines: 3 },
  'components/coach/ai-builder/RomanStrip.tsx': { doors: 0, lines: 3 }, // the closed field and the open one
  'screens/coach/SettingsScreen.tsx': { doors: 1, lines: 1 }, // the row's second small line
  [CHAT]: { doors: 1, lines: 2 }, // its own hook; the page without a box, twice. With a box the line is under it:
  'components/roman/RomanComposer.tsx': { doors: 1, lines: 2 },
  'components/roman/RomanConsentGate.tsx': { doors: 0, lines: 1 }, // the coach's switch is being read
  'components/coachless/JoinCoachState.tsx': { doors: 0, lines: 2 }, // the chat closed, for the client and for the coach
  'screens/client/ClientPathCopilotScreen.tsx': { doors: 0, lines: 2 }, // a saved answer, the page closed
  // the line stands where they lead, or where what they hold is drawn
  'components/roman/romanVoice.ts': { doors: 2, lineIn: CHAT },
  'navigation/ClientNavigator.tsx': { doors: 1, lineIn: CHAT }, // the page, drawn for its routes
  'navigation/CoachNavigator.tsx': { doors: 1, lineIn: CHAT },
  'services/pushTapRouter.ts': { doors: 1, lineIn: CHAT },
  'screens/notifications/NotificationCenterScreen.tsx': { doors: 2, lineIn: CHAT }, // under both names
  'components/home/HomeHeaderActions.tsx': { doors: 2, lineIn: CHAT }, // the older Home; its avatar opens the Messages list or the chat
  'screens/client/MoreScreen.tsx': { doors: 4, lineIn: 'screens/client/YouScreen.tsx' }, // the row's words; the older menu draws it too
  'screens/coach/command-center/CommandCenterScreen.tsx': { doors: 1, lineIn: 'screens/coach/home-v11/CoachHomeV11.tsx' },
  'components/coach/ai-builder/aiBuilderCopy.ts': { doors: 5, lineIn: 'components/coach/ai-builder/RomanStrip.tsx' },
  'screens/coach/CoachWorkoutBuilderScreen.tsx': { doors: 1, lineIn: 'components/coach/ai-builder/RomanStrip.tsx' },
  'screens/coach/programs/ProgramsLibraryScreen.tsx': { doors: 1, lineIn: 'components/coach/ai-builder/RomanStrip.tsx' },
  'components/coach/ai-entry/AdjustForClient.tsx': { doors: 1, lineIn: 'components/coach/ai-builder/RomanStrip.tsx' },
  // without it
  'components/coach/ai-execution/AskAiActionSheet.tsx': { doors: 2, why: DRAFT },
  'screens/coach/client-detail/SummaryTab.tsx': { doors: 2, why: DRAFT },
  'screens/coach/home-v11/DraftSheets.tsx': { doors: 3, why: DRAFT },
  'screens/coach/home-v11/PlanEnded.tsx': { doors: 2, why: DRAFT },
  'screens/coach/lookup/ClientLookupScreen.tsx': { doors: 1, why: DRAFT },
  'screens/coach/programs/ProgramEditorScreen.tsx': { doors: 1, why: `${DRAFT}; its sheet says "Roman, AI assistant"` },
  'screens/coach/PendingAiDraftsScreen.tsx': { doors: 1, why: 'a sentence that says where to ask, nothing to tap' },
};

type Seen = { doors: number; lines: number };

function productFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return /^(__\w+__|testSupport|screenshots)$/.test(e.name) ? [] : productFiles(full);
    return /\.tsx?$/.test(e.name) && !/\.(test|spec|d)\.tsx?$/.test(e.name) ? [full] : [];
  });
}

const BOX = /^(?:ROMAN_COMPOSER_PLACEHOLDER|ROMAN_MORE_ITEM)$/;
const ROUTE = /^(?:RomanChat|AIGuide)$/;
const TALK = /^(?:useRomanChat|RomanChatScreen)$/;
const LINE = /^(?:RomanDisclosure|ROMAN_DISCLOSURE|ROMAN_DISCLOSURE_LINES|RomanChatLine|ROMAN_CHAT_LINE)$/;

function seenIn(file: string, text: string): Seen {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const seen: Seen = { doors: 0, lines: 0 };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return;
    if (ts.isJsxAttribute(node) && node.name.getText() === 'name') return; // <Stack.Screen name="RomanChat">: the place itself
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) || ts.isJsxText(node)) {
      if (ROUTE.test(node.text) || /\bAsk Roman\b/.test(node.text.replace(/\s+/g, ' '))) seen.doors += 1;
    }
    if (ts.isIdentifier(node) && BOX.test(node.text)) seen.doors += 1;
    if (ts.isIdentifier(node) && TALK.test(node.text) && (ts.isCallExpression(node.parent) || ts.isJsxSelfClosingElement(node.parent) || ts.isJsxOpeningElement(node.parent))) seen.doors += 1;
    if (ts.isIdentifier(node) && LINE.test(node.text) && !ts.isJsxClosingElement(node.parent)) seen.lines += 1;
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return seen;
}

describe('what Roman is stands at every door to Roman', () => {
  const seen = Object.fromEntries(
    productFiles(SRC).map((f) => [path.relative(SRC, f).split(path.sep).join('/'), seenIn(f, fs.readFileSync(f, 'utf8'))] as const).filter(([, s]) => s.doors || s.lines),
  );
  const own = ['components/roman/RomanDisclosure.tsx', 'components/roman/RomanChatLine.tsx'];

  it('each file has the doors and the lines that DOORS says: one more way into the chat, box or "Ask Roman" needs its line first', () => {
    const files = Object.fromEntries(Object.entries(seen).filter(([file]) => !own.includes(file)));
    const said = Object.entries(DOORS).map(([file, d]) => [file, { doors: d.doors, lines: 'lines' in d ? d.lines : file === 'components/roman/romanVoice.ts' ? 4 : 0 }]);
    expect(files).toEqual(Object.fromEntries(said));
  });

  it('a door without a line of its own names a file that has one, or a reason', () => {
    for (const d of Object.values(DOORS)) {
      if ('lineIn' in d) expect(DOORS[d.lineIn]).toEqual(expect.objectContaining({ lines: expect.any(Number) }));
      if ('why' in d) expect(d.why).not.toBe('');
    }
  });

  it('the seven places where a coach asks for one draft stand by name: one that goes, changes its words or gets the line is looked at again', () => {
    expect(DRAFTS.map(([place, file, says]) => [place, fs.readFileSync(path.join(SRC, file), 'utf8').includes(says), seen[file]?.lines ?? 0])).toEqual(DRAFTS.map(([place]) => [place, true, 0]));
  });

  it('every route of the chat draws the chat page, and every state of the page ends in the line: a notification, a link or one more route leads to it', () => {
    const read = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');
    const [client, coach] = ['navigation/ClientNavigator.tsx', 'navigation/CoachNavigator.tsx'].map(read);
    const routes = [...`${client}${coach}`.matchAll(/name="RomanChat">\s*\{([^}]*)\}/g)].map((m) => m[1]);
    expect(routes).toEqual(['romanChatPage', 'romanChatPage', '() => <RomanChatScreen surface="coach" />']);
    expect(`${client}${coach}`.match(/name="RomanChat"/g)).toHaveLength(routes.length);
    expect(client).toContain('const romanChatPage = () => <RomanChatScreen surface="client" />;');
    const page = read('screens/roman/RomanChatScreen.tsx');
    expect(page.match(/<Screen\b/g)).toHaveLength(page.match(/<Screen\b[^>]*?header=\{header\}\s+footer=\{(?:composer|<RomanChatLine \/>)\}/g)!.length);
    expect(page.match(/<RomanComposer\b/g)).toHaveLength(1);
  });

  it('the words are written once, so no door says them in another way', () => {
    expect(ROMAN_DISCLOSURE).toBe('Roman is an AI, not a human. Replies are artificially generated.');
    expect(ROMAN_CHAT_LINE).toBe('Roman is AI-generated, not human. Not medical advice.');
    const written = productFiles(SRC).filter((f) => /not a human|AI-generated, not human|artificially generated/i.test(fs.readFileSync(f, 'utf8')));
    expect(written.map((f) => path.relative(SRC, f))).toEqual([path.join('components', 'roman', 'romanVoice.ts')]);
  });

  it('a door is found as a route, as the box, as the chat under other words, and in words over two lines; not in a comment, an import, a type or the place itself', () => {
    const doors = (text: string) => seenIn('x.tsx', text).doors;
    expect(doors("nav.navigate('RomanChat');")).toBe(1);
    expect(doors("nav.navigate('MoreTab', { screen: on ? 'RomanChat' : 'MoreIndex' });")).toBe(1);
    expect(doors("onPress={() => routePushTap('AIGuide')}")).toBe(1);
    expect(doors("import { useRomanChat } from './useRomanChat';\nconst Coachy = () => { const { send } = useRomanChat('client'); return <TextInput placeholder=\"Your question\" />; };")).toBe(1);
    expect(doors('const page = () => <RomanChatScreen surface="client" />;')).toBe(1);
    expect(doors('export default function RomanChatScreen() { return null; }\nexport function useRomanChat() { return null; }')).toBe(0);
    expect(doors('const a = <TextInput placeholder={ROMAN_COMPOSER_PLACEHOLDER} />;')).toBe(1);
    expect(doors('const a = <Text>\n  Ask\n  Roman\n</Text>;')).toBe(1);
    expect(doors("// Ask Roman\nimport { ROMAN_COMPOSER_PLACEHOLDER } from './romanVoice';\ntype A = 'RomanChat';\nconst b = <Stack.Screen name=\"RomanChat\" />;")).toBe(0);
    expect(seenIn('x.tsx', "import RomanDisclosure from './RomanDisclosure';\nconst a = <RomanDisclosure />;").lines).toBe(1);
  });
});
