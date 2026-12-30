/**
 * ROMAN-NOTICE-M (owner 12-30): "Roman is an AI, not a human. Replies are artificially generated." stands at every door to
 * Roman and under the title of the chat. Every product file under src is read with the TypeScript parser. A door is a place
 * that opens the chat ('RomanChat'), draws the box in which Roman is asked, or says "Ask Roman". Each file with doors stands
 * in DOORS with how many it has and where its line is. A new door, in a new file or in a known one, turns this red: draw
 * <RomanDisclosure /> beside it, then count it here. A line that goes turns it red as well.
 */
import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';
import { ROMAN_DISCLOSURE } from '../components/roman/romanVoice';

const SRC = path.resolve(__dirname, '..');
const CHAT = 'screens/roman/RomanRoomHead.tsx'; // the head of the chat, in every state of it
type Door = { doors: number } & ({ lines: number } | { lineIn: string } | { why: string });

const DRAFT = 'a coach asks for one draft to check, there is no chat: not in the picture the owner approved (#CABO-E23)';
const DOORS: Record<string, Door> = {
  // with the line
  'components/home/rings/HomeRomanLine.tsx': { doors: 3, lines: 1 }, // the third is Roman locked for a client with no coach
  'screens/client/MessagesInboxScreen.tsx': { doors: 2, lines: 2 },
  'screens/client/YouScreen.tsx': { doors: 1, lines: 2 },
  'components/copilot/CopilotComposer.tsx': { doors: 1, lines: 1 },
  'screens/coach/home-v11/CoachHomeV11.tsx': { doors: 3, lines: 2 },
  'components/coach/ai-builder/RomanStrip.tsx': { doors: 0, lines: 1 },
  'screens/coach/SettingsScreen.tsx': { doors: 1, lines: 1 }, // the row's second small line
  [CHAT]: { doors: 0, lines: 1 },
  // the line stands where they lead, or where what they hold is drawn
  'components/roman/romanVoice.ts': { doors: 2, lineIn: CHAT },
  'components/roman/RomanComposer.tsx': { doors: 1, lineIn: CHAT },
  'services/pushTapRouter.ts': { doors: 1, lineIn: CHAT },
  'screens/notifications/NotificationCenterScreen.tsx': { doors: 1, lineIn: CHAT },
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
const LINE = /^(?:RomanDisclosure|ROMAN_DISCLOSURE|ROMAN_DISCLOSURE_LINES)$/;

function seenIn(file: string, text: string): Seen {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const seen: Seen = { doors: 0, lines: 0 };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return;
    if (ts.isJsxAttribute(node) && node.name.getText() === 'name') return; // <Stack.Screen name="RomanChat">: the place itself
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) || ts.isJsxText(node)) {
      if (node.text === 'RomanChat' || /\bAsk Roman\b/.test(node.text.replace(/\s+/g, ' '))) seen.doors += 1;
    }
    if (ts.isIdentifier(node) && BOX.test(node.text)) seen.doors += 1;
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
  const own = 'components/roman/RomanDisclosure.tsx';

  it('each file has the doors and the lines that DOORS says: a new door needs its line first', () => {
    const { [own]: _line, ...files } = seen;
    const said = Object.entries(DOORS).map(([file, d]) => [file, { doors: d.doors, lines: 'lines' in d ? d.lines : file === 'components/roman/romanVoice.ts' ? 3 : 0 }]);
    expect(files).toEqual(Object.fromEntries(said));
  });

  it('a door without a line of its own names a file that has one, or a reason', () => {
    for (const d of Object.values(DOORS)) {
      if ('lineIn' in d) expect(DOORS[d.lineIn]).toEqual(expect.objectContaining({ lines: expect.any(Number) }));
      if ('why' in d) expect(d.why).not.toBe('');
    }
  });

  it('every route of the chat draws the chat page, and the page draws its head: a notification, a link or a new route ends under the line', () => {
    const read = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');
    const [client, coach] = ['navigation/ClientNavigator.tsx', 'navigation/CoachNavigator.tsx'].map(read);
    const routes = [...`${client}${coach}`.matchAll(/name="RomanChat">\s*\{([^}]*)\}/g)].map((m) => m[1]);
    expect(routes).toEqual(['romanChatPage', 'romanChatPage', '() => <RomanChatScreen surface="coach" />']);
    expect(`${client}${coach}`.match(/name="RomanChat"/g)).toHaveLength(routes.length);
    expect(client).toContain('const romanChatPage = () => <RomanChatScreen surface="client" />;');
    const page = read('screens/roman/RomanChatScreen.tsx');
    expect(page.match(/<Screen\b/g)).toHaveLength(page.match(/<Screen\b[^>]*?header=\{header\}/g)!.length);
    expect(page.match(/const header = <RomanRoomHead /g)).toHaveLength(1);
  });

  it('the words are written once, so no door says them in another way', () => {
    expect(ROMAN_DISCLOSURE).toBe('Roman is an AI, not a human. Replies are artificially generated.');
    const written = productFiles(SRC).filter((f) => /not a human|artificially generated/i.test(fs.readFileSync(f, 'utf8')));
    expect(written.map((f) => path.relative(SRC, f))).toEqual([path.join('components', 'roman', 'romanVoice.ts')]);
  });

  it('a door is found as a route, as the box, and in words over two lines; not in a comment, an import, a type or the place itself', () => {
    const doors = (text: string) => seenIn('x.tsx', text).doors;
    expect(doors("nav.navigate('RomanChat');")).toBe(1);
    expect(doors("nav.navigate('MoreTab', { screen: on ? 'RomanChat' : 'MoreIndex' });")).toBe(1);
    expect(doors('const a = <TextInput placeholder={ROMAN_COMPOSER_PLACEHOLDER} />;')).toBe(1);
    expect(doors('const a = <Text>\n  Ask\n  Roman\n</Text>;')).toBe(1);
    expect(doors("// Ask Roman\nimport { ROMAN_COMPOSER_PLACEHOLDER } from './romanVoice';\ntype A = 'RomanChat';\nconst b = <Stack.Screen name=\"RomanChat\" />;")).toBe(0);
    expect(seenIn('x.tsx', "import RomanDisclosure from './RomanDisclosure';\nconst a = <RomanDisclosure />;").lines).toBe(1);
  });
});
