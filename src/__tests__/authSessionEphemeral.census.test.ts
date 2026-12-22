/**
 * GOOGLE-FOLLOWUP-M (#ALM-E135, "STOP THE POP-UPS"), the census. On iPhone,
 * expo-web-browser's openAuthSessionAsync opens Apple's secure sign-in window,
 * and Apple shows its own "<app> Wants to Use <site> to Sign In" box first unless
 * the call passes preferEphemeralSession: true. src/ is read as text (tests out)
 * and parsed with the TypeScript parser, so comments do not count.
 *
 *  t6  every call in src/ passes an options object with
 *      preferEphemeralSession: true, and nothing reaches openAuthSessionAsync
 *      except by a direct call, so a new call cannot bring the box back.
 *  t7  the URL and redirect arguments of the five windows are unchanged.
 */
import fs from 'fs';
import path from 'path';
import * as ts from 'typescript';

const SRC = path.resolve(__dirname, '..');
const NAME = 'openAuthSessionAsync';

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === '__tests__' || d.name === 'node_modules' ? [] : sources(p);
    return /\.(tsx?|jsx?)$/.test(d.name) && !/\.test\.(tsx?|jsx?)$/.test(d.name) ? [p] : [];
  });
}

interface Call {
  file: string;
  line: number;
  args: string[];
  ephemeral: boolean;
}
interface Census {
  calls: Call[];
  /** Any mention that is not a direct call or an import name (an alias, a pass-along). */
  other: string[];
}

/** True only for an object literal whose last word on the key is `preferEphemeralSession: true`. */
function asksEphemeral(arg: ts.Expression | undefined): boolean {
  if (!arg || !ts.isObjectLiteralExpression(arg)) return false;
  let ephemeral = false;
  for (const prop of arg.properties) {
    if (ts.isSpreadAssignment(prop)) ephemeral = false;
    else if (prop.name && ts.isIdentifier(prop.name) && prop.name.text === 'preferEphemeralSession') {
      ephemeral = ts.isPropertyAssignment(prop) && prop.initializer.kind === ts.SyntaxKind.TrueKeyword;
    }
  }
  return ephemeral;
}

function census(): Census {
  const calls: Call[] = [];
  const other: string[] = [];
  for (const abs of sources(SRC)) {
    const text = fs.readFileSync(abs, 'utf8');
    if (!text.includes(NAME)) continue;
    const file = path.relative(SRC, abs).split(path.sep).join('/');
    const kind = /\.[jt]sx$/.test(abs) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
    const where = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && node.text === NAME) {
        const parent = node.parent;
        const callee =
          ts.isPropertyAccessExpression(parent) && parent.name === node ? parent : node;
        const call = callee.parent;
        if (ts.isCallExpression(call) && call.expression === callee) {
          calls.push({
            file,
            line: where(node),
            args: call.arguments.map((a) => a.getText(sf)),
            ephemeral: asksEphemeral(call.arguments[2]),
          });
        } else if (!ts.isImportSpecifier(parent)) {
          other.push(`${file}:${where(node)}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return { calls, other };
}

const FIVE: Record<string, [string, string]> = {
  'utils/googleAuth.ts': ['supabaseAuthUrl', 'redirectUri'],
  'utils/googleReauth.ts': ['authorizeUrl', 'redirectUri'],
  'components/coach/setup/GetPaidPanel.tsx': ['link.url', 'CONNECT_RETURN_PREFIX'],
  'screens/coach/CoachBillingScreen.tsx': ['url', "'tgp://'"],
  'screens/client/wearables/ConnectProviderSheet.tsx': ['authorizationUrl', 'RETURN_URL'],
};

describe('GOOGLE-FOLLOWUP-M: every web sign-in window asks iPhone for a private session', () => {
  const found = census();

  it('t6 every openAuthSessionAsync call in src/ passes preferEphemeralSession: true', () => {
    // Not vacuous: the five known windows are each found by the parser.
    expect(found.calls.map((c) => c.file)).toEqual(expect.arrayContaining(Object.keys(FIVE)));
    const without = found.calls.filter((c) => !c.ephemeral).map((c) => `${c.file}:${c.line}`);
    expect({ without, other: found.other }).toEqual({ without: [], other: [] });
  });

  it('t7 the URL and redirect arguments of the five windows are unchanged', () => {
    for (const [file, urlAndRedirect] of Object.entries(FIVE)) {
      const here = found.calls.filter((c) => c.file === file);
      expect({ file, count: here.length }).toEqual({ file, count: 1 });
      expect({ file, args: here[0].args.slice(0, 2) }).toEqual({ file, args: urlAndRedirect });
    }
  });
});
