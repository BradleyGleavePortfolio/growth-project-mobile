/**
 * ASK-ROMAN-WORDS-M (owner #DYN-E88, point 4: "its ASK ROMAN, never ask AI"): no word a person reads or hears in this app
 * says "Ask AI", "with AI", "to AI" or "the AI". Every string, template piece and JSX text of the product files under src is
 * read with the TypeScript parser, so comments and names in code are left alone. What stays is in STAYS with its reason; an
 * entry that no longer matches anything fails too, so the list only shrinks.
 */
import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';

const SRC = path.resolve(__dirname, '..');
const NAMES_AI = /\b(?:ask|asking|with|to|the) AI\b/i;

const STAYS: ReadonlyArray<{ file: string; includes: string; why: string }> = [
  { file: 'components/ai/AiConsentSheet.tsx', includes: 'The AI help wording changed', why: 'the consent sheet: its words stay as they are' },
  { file: 'components/ai/AiConsentSheet.tsx', includes: 'Loading the AI help choice', why: 'the consent sheet: its words stay as they are' },
  { file: 'components/roman/romanVoice.ts', includes: 'The AI credits on your coaching account', why: '"AI credits" is the name of what a coach has and buys' },
  { file: 'screens/settings/DeleteAccountScreen.tsx', includes: 'Roman, the AI assistant', why: 'says honestly what Roman is' },
  { file: 'components/trust/AIGatewayDisabledState.tsx', includes: "Couldn't reach the AI service", why: 'no page uses this file' },
  { file: 'screens/coach/AdminControlRoomScreen.tsx', includes: 'When the AI flags abuse', why: 'the control room of the team: no coach and no client reads it' },
];

type Hit = { file: string; line: number; text: string };

function productFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return /^(__\w+__|testSupport)$/.test(e.name) ? [] : productFiles(full);
    return /\.tsx?$/.test(e.name) && !/\.(test|spec|d)\.tsx?$/.test(e.name) ? [full] : [];
  });
}

function hitsIn(file: string, text: string): Hit[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const hits: Hit[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) || ts.isJsxText(node)) {
      const words = node.text.replace(/\s+/g, ' ').trim();
      if (NAMES_AI.test(words)) hits.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, text: words });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

describe('the app says Ask Roman, never Ask AI', () => {
  const hits = productFiles(SRC).flatMap((f) => hitsIn(path.relative(SRC, f).split(path.sep).join('/'), fs.readFileSync(f, 'utf8')));
  const stays = (h: Hit) => STAYS.findIndex((s) => s.file === h.file && h.text.includes(s.includes));

  it('no product file asks AI', () => {
    expect(hits.filter((h) => stays(h) < 0).map((h) => `${h.file}:${h.line} ${h.text}`)).toEqual([]);
  });

  it('every line of the list of what stays is still true', () => {
    const met = new Set(hits.map(stays));
    expect(STAYS.filter((_, i) => !met.has(i))).toEqual([]);
  });

  it('finds the words in a string, in a template, in text over two lines, and in no comment and no name', () => {
    const found = (text: string) => hitsIn('x.tsx', text).map((h) => h.text);
    expect(found("const a = 'Ask AI to help';")).toEqual(['Ask AI to help']);
    expect(found('const a = `Build it for ${first} with AI`;')).toEqual(['with AI']);
    expect(found('const a = <Text>\n  Prompt to\n  the AI\n</Text>;')).toEqual(['Prompt to the AI']);
    expect(found("// Ask AI\nconst openAskAi = 'Ask Roman';\nconst b = 'AI credits, AI draft, AI assistant';")).toEqual([]);
  });
});
