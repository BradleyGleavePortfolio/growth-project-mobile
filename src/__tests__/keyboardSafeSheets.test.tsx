/**
 * KEYBOARD-SHEETS — a sheet with a text field keeps the field and its send
 * button above the keyboard.
 *
 * 1. Behaviour: the coach insight review sheet and the Ask AI sheet put the
 *    field AND the send button inside a KeyboardAvoidingView, so on iOS the
 *    sheet rises with the keyboard (the app's pattern since NudgeModal and
 *    LogPlannedMealButton). Ask AI's two fields scroll and "Send to Roman" is
 *    pinned under them, so it can never sit off screen or under the keyboard;
 *    a failed send is pinned with it, outside the scroll; a refusal puts the
 *    keyboard down so the whole sheet shows it.
 * 2. Class guard: every <TextInput> a <Modal> block draws (itself or through a
 *    child component, resolved from that child's own file) must sit INSIDE a
 *    keyboard-safe element, on both phones (the shared KeyboardAvoidingView, a
 *    ScrollView with automaticallyAdjustKeyboardInsets inside an
 *    AndroidKeyboardSpace, or the shared Screen, whose footer rises with the
 *    keyboard), and a growing multiline field there must sit in a ScrollView
 *    or cap its height. Exceptions are listed with their reason.
 *    A new sheet that forgets the keyboard fails here. It checks fields, not
 *    buttons: that the buttons stay in view is shown by the renders.
 * 3. Android (ANDROID-KEYBOARD-M): the app draws edge to edge, so Android
 *    shrinks neither the screen nor a Modal for the keyboard. A file that sets
 *    no Android behaviour fails here, screens and sheets alike: every keyboard
 *    view is the shared one (src/ui/layout/KeyboardAvoidingView.tsx, which
 *    holds both phones' rules), and every scroll view or list that lifts
 *    itself on iPhone only sits in an AndroidKeyboardSpace.
 *    androidKeyboard.test.tsx shows what the shared view does.
 * 4. Pages (KEYBOARD-FOLLOWUP-M): a field on a page, not only in a sheet, must sit inside a keyboard-safe element, in
 *    its own code or around every place a parent draws it. The few that need none are listed with their reason.
 *    keyboardPages.test.tsx and keyboardCoachPages.test.tsx show the pages themselves.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { AccessibilityInfo, Keyboard, Platform } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@expo/vector-icons', () => {
  function Icon() {
    return null;
  }
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});
jest.mock('../theme/ThemeProvider', () => {
  const colors = new Proxy({}, { get: (_t, prop) => (typeof prop === 'string' ? `#${prop}` : '#000') });
  const Pass = ({ children }: { children: React.ReactNode }) => children;
  return { __esModule: true, ThemeProvider: Pass, default: Pass, useTheme: () => ({ colors }) };
});
jest.mock('../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('../services/api', () => {
  const get = jest.fn();
  const post = jest.fn();
  return { __esModule: true, default: { get, post, defaults: { baseURL: 'http://test.local/api' } }, get, post };
});
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../api/coachAiExecutionApi', () => ({
  coachAiExecutionApi: { invokeSendNotification: jest.fn() },
}));
jest.mock('../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'coach-1', role: 'coach', firstName: 'Casey' }),
}));
const mockUseCoachInsight = jest.fn();
jest.mock('../hooks/useWearableInsight', () => ({
  useCoachInsight: (args: unknown) => mockUseCoachInsight(args),
  useApproveDraft: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock('../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));

import { AskAiActionSheet } from '../components/coach/ai-execution/AskAiActionSheet';
import { WearableInsightPanel } from '../screens/coach/client-detail/WearableInsightPanel';

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest
    .spyOn(AccessibilityInfo, 'addEventListener')
    .mockReturnValue({ remove: jest.fn() } as unknown as ReturnType<typeof AccessibilityInfo.addEventListener>);
});

describe('coach insight review sheet rides above the keyboard', () => {
  it('the draft box, Approve, Edit-then-send and Dismiss all sit inside the keyboard avoider, the draft scrolls, the actions stay pinned; the backdrop still closes', async () => {
    mockUseCoachInsight.mockReturnValue({
      data: {
        observation: 'Deep sleep down 40% vs baseline this week',
        hypothesis: 'Possibly late caffeine',
        suggested_action: 'Ask about evenings',
        suggested_message_draft: 'Hey, noticed your deep sleep dipped. Anything change in your evenings?',
        confidence_level: 'fairly_sure',
        source_metrics: ['SLEEP_DEEP_MIN'],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
    });
    const r = await render(<WearableInsightPanel side="coach" bucket="SLEEP_RECOVERY" clientId="client-1" />);
    await fireEvent.press(r.getByTestId('coach-insight-panel'));
    await fireEvent.press(r.getByTestId('coach-insight-review-cta'));
    const avoider = r.getByTestId('coach-insight-keyboard-avoider');
    for (const id of ['coach-insight-draft-input', 'coach-insight-approve', 'coach-insight-edit-send', 'coach-insight-dismiss']) {
      expect(within(avoider).getByTestId(id)).toBeTruthy();
    }
    // A long draft scrolls (the body scrolls, the field caps its height); the actions stay pinned under it.
    const body = within(avoider).getByTestId('coach-insight-sheet-body');
    expect(body.props.keyboardShouldPersistTaps).toBe('handled');
    expect(within(body).getByTestId('coach-insight-draft-input')).toBeTruthy();
    expect(within(body).queryByTestId('coach-insight-approve')).toBeNull();
    await fireEvent.press(r.getByLabelText('Dismiss the review sheet'));
    expect(r.queryByTestId('coach-insight-keyboard-avoider')).toBeNull();
  });
});

describe('Ask AI sheet rides above the keyboard', () => {
  it('both fields scroll inside the keyboard avoider and Send to Roman stays pinned under them, outside the scroll', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const r = await render(
      <QueryClientProvider client={qc}>
        <AskAiActionSheet visible clientId="c1" clientName="Jane" onClose={jest.fn()} />
      </QueryClientProvider>,
    );
    await fireEvent.press(r.getByTestId('ask-ai-option-draft.send_notification'));
    const avoider = r.getByTestId('ask-ai-keyboard-avoider');
    const form = within(avoider).getByTestId('ask-ai-form');
    expect(form.props.keyboardShouldPersistTaps).toBe('handled');
    for (const id of ['ask-ai-body-input', 'ask-ai-prompt-input']) {
      expect(within(form).getByTestId(id)).toBeTruthy();
    }
    // Pinned: never scrolled away under the keyboard.
    expect(within(avoider).getByTestId('ask-ai-submit')).toBeTruthy();
    expect(within(form).queryByTestId('ask-ai-submit')).toBeNull();
  });

  async function openNotification() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const r = await render(
      <QueryClientProvider client={qc}>
        <AskAiActionSheet visible clientId="c1" clientName="Jane" onClose={jest.fn()} />
      </QueryClientProvider>,
    );
    await fireEvent.press(r.getByTestId('ask-ai-option-draft.send_notification'));
    return r;
  }

  it('a failed send stays in view: the error sits pinned with Send to Roman, outside the scroll, and is read out (round 2, LO-845 B1)', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const r = await openNotification();
    await fireEvent.press(r.getByTestId('ask-ai-submit'));
    const avoider = r.getByTestId('ask-ai-keyboard-avoider');
    expect(within(avoider).getByTestId('ask-ai-error')).toBeTruthy();
    expect(within(r.getByTestId('ask-ai-form')).queryByTestId('ask-ai-error')).toBeNull();
    expect(announce).toHaveBeenCalledWith('Type the notification body to send.');
  });

  it('Android leaves the failed send to the live region, so TalkBack reads it once (round 3, LO-845 C1)', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    announce.mockClear();
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    try {
      const r = await openNotification();
      await fireEvent.press(r.getByTestId('ask-ai-submit'));
      expect(r.getByTestId('ask-ai-error')).toBeTruthy();
      expect(announce).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
    }
  });

  it('a refused send stays in view: the keyboard goes down and the form scrolls to the refusal (round 2, LO-845 B1)', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const { coachAiExecutionApi } = jest.requireMock('../api/coachAiExecutionApi');
    coachAiExecutionApi.invokeSendNotification.mockRejectedValueOnce({
      response: { status: 403, data: { code: 'ai_consent_required', message: 'Client has not allowed AI.' } },
    });
    const r = await openNotification();
    await fireEvent.changeText(r.getByTestId('ask-ai-body-input'), 'Hydrate before your session.');
    await fireEvent.changeText(r.getByTestId('ask-ai-prompt-input'), 'Friendly reminder.');
    await fireEvent.press(r.getByTestId('ask-ai-submit'));
    expect(await within(r.getByTestId('ask-ai-form')).findByTestId('ask-ai-refusal')).toBeTruthy();
    expect(dismiss).toHaveBeenCalled();
    expect(announce).toHaveBeenCalledWith('AI help is off for this client');
  });
});

// ── Class guard ──────────────────────────────────────────────────────────────
// Per Modal, not per file: a file-wide <Screen> or avoider must not pass a
// different Modal by accident (LO-845 B2), and an avoider beside a field is
// not one around it (round 2). Each <Modal>…</Modal> block is checked
// together with the components it renders (same file or a relative import,
// two levels deep), so a field drawn by a child form counts too.
const SRC = path.join(__dirname, '..');
type Phone = 'ios' | 'android';
/** What each element keeps clear of the keyboard, by its opening tag. A field is safe when both phones are covered around it. */
const KEYBOARD_SAFE: Array<[RegExp, Phone[]]> = [
  [/^<KeyboardAvoidingView\b/, ['ios', 'android']], // the shared one: `ANDROID-KEYBOARD-M` below fails any other
  // src/ui/layout/Screen lifts nothing by itself, on a page or in a Modal: only a footer that rides, or a scroll area that lifts itself.
  [/^<Screen\b(?=[\s\S]*\bfooter=)(?![\s\S]*\bkeyboardAware=\{false\})/, ['ios', 'android']],
  [/^<Screen\b[\s\S]*\bscrollClearsKeyboard\b/, ['ios', 'android']],
  [/^<(?:ScrollView|FlatList)\b[\s\S]*\bautomaticallyAdjustKeyboardInsets\b/, ['ios']], // Android ignores the prop
  [/^<AndroidKeyboardSpace\b/, ['android']],
];
/** Modals with a text field that need no keyboard handling, and why (file:first line of the Modal). */
const NOT_NEEDED: Record<string, string> = {
  'components/community/SpaceDrawer.tsx': 'search field sits at the top of the drawer',
  'screens/client/active-workout/ExercisePicker.tsx': 'Add exercise: search field sits at the top of a full-height page sheet',
  'screens/client/RoutineBuilderScreen.tsx': 'Add exercise: search field sits at the top of a full-height page sheet',
};
/** Files with a Modal and a text field where no Modal draws the field itself, and why. */
const FIELD_OUTSIDE_MODAL: Record<string, string> = {
  'screens/coach/CoachCodesScreen.tsx': 'its fields are on the screen; the modals only show a code',
  'screens/coach/payments/CoachPackageEditScreen.tsx': 'its fields are on the screen (inside its own avoider); the modal is a picker',
  'screens/coach/CoachLessons.tsx': 'the Modal wraps {body}, a <Screen> built in the same file (footer rides the keyboard)',
};

type Code = { rel: string; code: string };
type Lookup = (rel: string) => string | undefined;
/** Where a chunk of code lives, so its own imports resolve from its own file (LS-845 C1). */
type Ctx = { rel: string; file: string };

/** Every outermost <Modal>…</Modal> block in a file, with its 1-based line. */
function modalBlocks(code: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  const tag = /<Modal\b|<\/Modal>/g;
  let depth = 0;
  let start = -1;
  for (let m = tag.exec(code); m; m = tag.exec(code)) {
    if (m[0] === '</Modal>') {
      depth -= 1;
      if (depth === 0 && start >= 0) out.push({ line: code.slice(0, start).split('\n').length, text: code.slice(start, m.index + 8) });
    } else {
      if (depth === 0) start = m.index;
      depth += 1;
    }
  }
  return out;
}

function definitionOf(code: string, name: string | null): string | undefined {
  const re = name
    ? new RegExp(`(?:function\\s+${name}\\s*[(<]|(?:const|let)\\s+${name}\\b[^=\\n]*=)`)
    : /export default function\b/;
  const m = re.exec(code);
  if (!m) return undefined;
  const rest = code.slice(m.index + 1);
  const end = rest.search(/\n(?:export |function |const [A-Z]|class )/);
  return code.slice(m.index, end < 0 ? undefined : m.index + 1 + end);
}

/** Each component a chunk renders (same file or a relative import): where it is used, its source, and its own file. */
function childUses(ctx: Ctx, chunk: string, lookup: Lookup): { at: number; code: string; ctx: Ctx }[] {
  const out: { at: number; code: string; ctx: Ctx }[] = [];
  for (const tagName of new Set(Array.from(chunk.matchAll(/<([A-Z]\w*)/g), (m) => m[1]))) {
    if (tagName === 'Modal' || tagName === 'TextInput') continue;
    const uses = Array.from(chunk.matchAll(new RegExp(`<${tagName}\\b`, 'g')), (m) => m.index ?? 0);
    let found: { code: string; ctx: Ctx } | undefined;
    const local = definitionOf(ctx.file, tagName);
    if (local && !chunk.includes(local)) found = { code: local, ctx };
    for (const imp of found ? [] : ctx.file.matchAll(/import\s+(?:type\s+)?([^;]*?)\s+from\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const clause = imp[1];
      const isDefault = new RegExp(`^${tagName}\\b`).test(clause.trim());
      if (!isDefault && !new RegExp(`[{,\\s]${tagName}\\s*[,}]`).test(clause)) continue;
      const base = path.posix.normalize(path.posix.join(path.posix.dirname(ctx.rel), imp[2]));
      const rel = [`${base}.tsx`, `${base}/index.tsx`].find((r) => lookup(r) != null);
      const target = rel ? lookup(rel) : undefined;
      if (rel && target) found = { code: definitionOf(target, isDefault ? null : tagName) ?? target, ctx: { rel, file: target } };
    }
    if (found) for (const at of uses) out.push({ at, ...found });
  }
  return out;
}

/** The styles a TextInput names, searched in its file and that file's relative .ts/.tsx imports. */
function styleBodies(ctx: Ctx, input: string, lookup: Lookup): string[] {
  const texts = [ctx.file];
  for (const imp of ctx.file.matchAll(/from\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(ctx.rel), imp[1]));
    const t = [`${base}.ts`, `${base}.tsx`].map(lookup).find((c) => c != null);
    if (t) texts.push(t);
  }
  const out: string[] = [];
  for (const m of input.matchAll(/styles\.(\w+)/g)) {
    for (const t of texts) {
      const d = new RegExp(`\\b${m[1]}:\\s*\\{([^}]*)\\}`).exec(t);
      if (d) out.push(d[1]);
    }
  }
  return out;
}

/** End of the JSX opening tag that starts at `from` (skips braces and strings, so `=>` inside a prop is not the end). */
function openTagEnd(code: string, from: number): number {
  let depth = 0;
  let quote = '';
  for (let i = from + 1; i < code.length; i += 1) {
    const c = code[i];
    if (quote) {
      if (c === quote || (c === '\n' && quote !== '`')) quote = ''; // an apostrophe in a line of text is not an open string
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth += 1;
    else if (c === '}') depth -= 1;
    else if (c === '>' && depth === 0) return i;
  }
  return code.length;
}

/** True when position `at` sits INSIDE open elements of `chunk` that keep it safe on `phones` (containment, not presence). */
function insideSafe(chunk: string, at: number, phones: Phone[] = ['ios', 'android']): boolean {
  const stack: Phone[][] = [];
  const tag = /<(\/?)(KeyboardAvoidingView|ScrollView|FlatList|Screen|AndroidKeyboardSpace)\b/g;
  for (let m = tag.exec(chunk); m && m.index < at; m = tag.exec(chunk)) {
    if (m[1]) {
      stack.pop();
      continue;
    }
    const end = openTagEnd(chunk, m.index);
    if (chunk[end - 1] === '/' && end < at) continue; // self-closing: wraps nothing but what its own props draw (a list's header)
    const open = chunk.slice(m.index, end + 1);
    stack.push(KEYBOARD_SAFE.flatMap(([re, covers]) => (re.test(open) ? covers : [])));
  }
  return phones.every((phone) => stack.some((covers) => covers.includes(phone)));
}

/**
 * Problems for one chunk (a Modal block, then the components it renders, two levels deep): every
 * TextInput must sit inside a keyboard-safe element, either in its own chunk or around the
 * place a parent renders it; a growing multiline field outside a ScrollView must cap its height.
 */
function chunkProblems(ctx: Ctx, chunk: string, lookup: Lookup, guarded: boolean, depth: number): string[] {
  const problems: string[] = [];
  for (const m of chunk.matchAll(/<TextInput\b[\s\S]*?\/>/g)) {
    const at = m.index ?? 0;
    if (!guarded && !insideSafe(chunk, at)) {
      problems.push(`${ctx.rel}: field outside a keyboard avoider, keyboard-inset ScrollView or Screen in this Modal: ${m[0].slice(0, 60)}`);
    }
    // A long text in a sheet that cannot scroll pushes the title and buttons off screen (LO-845 B1 / LS-845 B1).
    if (!/\bmultiline\b/.test(m[0])) continue;
    const before = chunk.slice(0, at);
    const inScroll = (before.match(/<ScrollView\b/g) ?? []).length > (before.match(/<\/ScrollView>/g) ?? []).length;
    const capped = /\b(maxHeight|height)\s*:/.test(m[0]) || styleBodies(ctx, m[0], lookup).some((b) => /\b(maxHeight|height)\s*:/.test(b));
    if (!inScroll && !capped) problems.push(`${ctx.rel}: multiline field without a height cap: ${m[0].slice(0, 60)}`);
  }
  if (depth < 2) {
    for (const use of childUses(ctx, chunk, lookup)) {
      problems.push(...chunkProblems(use.ctx, use.code, lookup, guarded || insideSafe(chunk, use.at), depth + 1));
    }
  }
  return problems;
}

function drawsField(ctx: Ctx, chunk: string, lookup: Lookup, depth = 0): boolean {
  if (/<TextInput\b/.test(chunk)) return true;
  return depth < 2 && childUses(ctx, chunk, lookup).some((u) => drawsField(u.ctx, u.code, lookup, depth + 1));
}

/** Problems for one Modal block, or [] when it is keyboard-safe. */
function modalProblems(rel: string, file: string, block: string, lookup: Lookup): string[] {
  return Array.from(new Set(chunkProblems({ rel, file }, block, lookup, false, 0)));
}

/** Code without comments (kept line for line), so a Modal named in a comment is not a Modal. */
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/^\s*\/\/.*$/gm, '');
}

/** `import * as RN from 'react-native'` read as the named import it stands for, so <RN.TextInput /> is a field like any other (N2). */
function named(code: string): string {
  const all = /import\s+\*\s+as\s+(\w+)\s+from\s+['"]react-native['"]/.exec(code);
  if (!all) return code;
  const used = Array.from(code.matchAll(new RegExp(`\\b${all[1]}\\.(\\w+)|\\{([^}]*)\\}\\s*=\\s*${all[1]}\\b`, 'g')), (m) => m[1] ?? m[2]);
  return code.replace(all[0], `import { ${[...new Set(used)].join(', ')} } from 'react-native'`).replace(new RegExp(`\\b${all[1]}\\.(?=\\w)`, 'g'), '');
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(full, out);
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const all: Code[] = walk(SRC).map((f) => ({ rel: path.relative(SRC, f).split(path.sep).join('/'), code: named(stripComments(fs.readFileSync(f, 'utf8'))) }));

describe('every Modal with a text field is keyboard-safe', () => {
  const byRel = new Map(all.map((f) => [f.rel, f.code]));
  const lookup: Lookup = (rel) => byRel.get(rel);
  const withModal = all.filter(({ rel, code }) => rel.endsWith('.tsx') && /<Modal\b/.test(code));
  const fieldModals = withModal.flatMap(({ rel, code }) =>
    modalBlocks(code)
      .filter((b) => drawsField({ rel, file: code }, b.text, lookup))
      .map((b) => ({ rel, code, ...b })),
  );

  it('finds the sheets this guard is about, including one whose field is drawn by a child form', () => {
    expect(fieldModals.map((m) => m.rel)).toEqual(
      expect.arrayContaining([
        'screens/coach/client-detail/WearableInsightPanel.tsx',
        'components/coach/ai-execution/AskAiActionSheet.tsx',
        'screens/coach/CoachTeamProfileScreen.tsx',
        'components/log/FoodSearchModal.tsx',
      ]),
    );
  });

  it.each(fieldModals.map((m) => [`${m.rel}:${m.line}`, m.rel, m.code, m.text]))(
    '%s keeps its field and buttons above the keyboard',
    (_id, rel, code, text) => {
      if (NOT_NEEDED[rel]) return;
      expect(modalProblems(rel, code, text, lookup)).toEqual([]);
    },
  );

  it('every file with a Modal and a text field has a Modal that draws it, or a reason', () => {
    const covered = new Set(fieldModals.map((m) => m.rel));
    const unexplained = withModal
      .filter(({ rel, code }) => /<TextInput\b/.test(code) && !covered.has(rel) && !FIELD_OUTSIDE_MODAL[rel])
      .map((f) => f.rel);
    expect(unexplained).toEqual([]);
  });

  it('every listed exception still exists', () => {
    for (const rel of Object.keys(NOT_NEEDED)) expect(fieldModals.some((m) => m.rel === rel)).toBe(true);
    for (const rel of Object.keys(FIELD_OUTSIDE_MODAL)) expect(byRel.has(rel)).toBe(true);
  });
});

// ANDROID-KEYBOARD-M
const SHARED_VIEW = 'ui/layout/KeyboardAvoidingView.tsx';
/** Why a file leaves its page under the Android keyboard, or []. */
function androidProblems(rel: string, code: string): string[] {
  const problems: string[] = [];
  const fromReactNative = Array.from(code.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"]react-native['"]/g), (m) => m[1]).join(',');
  if (rel !== SHARED_VIEW && /\bKeyboardAvoidingView\b/.test(fromReactNative)) {
    problems.push(`${rel}: takes KeyboardAvoidingView from react-native, which does nothing on Android. Import it from src/${SHARED_VIEW}`);
  }
  for (const m of code.matchAll(/\bautomaticallyAdjustKeyboardInsets\b/g)) {
    if (!insideSafe(code, m.index ?? 0, ['android'])) {
      problems.push(`${rel}: lifts itself on iPhone only (automaticallyAdjustKeyboardInsets). Put it in an AndroidKeyboardSpace (src/${SHARED_VIEW})`);
    }
  }
  return problems;
}

describe('ANDROID-KEYBOARD-M: every keyboard place has an Android behaviour', () => {
  it('no file takes the keyboard view from react-native, and no scroll view lifts itself on iPhone only', () => {
    expect(all.flatMap(({ rel, code }) => androidProblems(rel, code))).toEqual([]);
  });

  it('fails a file that sets no Android behaviour, and passes the shared view', () => {
    const bare = "import {\n  KeyboardAvoidingView, Platform,\n} from 'react-native';\n<KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}><TextInput /></KeyboardAvoidingView>";
    expect(androidProblems('a/New.tsx', bare)).toEqual([expect.stringContaining('takes KeyboardAvoidingView from react-native')]);
    const shared = "import { View } from 'react-native';\nimport { KeyboardAvoidingView } from '../ui/layout/KeyboardAvoidingView';\n<KeyboardAvoidingView><TextInput /></KeyboardAvoidingView>";
    expect(androidProblems('a/New.tsx', shared)).toEqual([]);
    const scroll = '<ScrollView automaticallyAdjustKeyboardInsets><TextInput /></ScrollView>';
    expect(androidProblems('a/New.tsx', scroll)).toEqual([expect.stringContaining('lifts itself on iPhone only')]);
    expect(androidProblems('a/New.tsx', `<AndroidKeyboardSpace>${scroll}</AndroidKeyboardSpace>`)).toEqual([]);
    expect(androidProblems('a/New.tsx', `<AndroidKeyboardSpace><View /></AndroidKeyboardSpace>${scroll}`)).toHaveLength(1);
  });
});

// KEYBOARD-FOLLOWUP-M: pages, not only sheets.
/** Pages with a field no keyboard view or lifting scroll view is around, and why: the page, the form it draws, or 'page > form' for that form on that page alone. */
const PAGE_NOT_NEEDED: Record<string, string> = {
  // The field is near the top of the page and nothing under it has to be reached while typing.
  'screens/client/ExerciseLibraryScreen.tsx': 'search, at the top',
  'screens/client/RecipesScreen.tsx': 'search, at the top',
  'screens/community/CommunityFindScreen.tsx': 'search, at the top',
  'screens/community/CoachCommunitySearchScreen.tsx': 'search, at the top (MemberCommunitySearchScreen draws it too)',
  'screens/coach/MessagesScreen.tsx': 'search, at the top (CoachInboxV2 too)',
  // No page of the app.
  'testSupport/romanBeside.tsx': 'the page of a few tests; the real one, CoachWorkoutBuilderScreen, keeps its field above the keyboard itself',
  // Covered in a way this scan cannot follow.
  'screens/consultation/QuestionScreen.tsx': 'its frame() puts every answer in the consultation Frame, which lifts its scroll area (androidKeyboard.test.tsx) and Continue under it (keyboardCoachPages.test.tsx)',
  'screens/client/active-workout/line/LineDone.tsx': 'given to LinePage as a part of its page, which draws it in its own KeyboardAvoidingView; held over the keyboard on five phones (lineDone.phone.test.tsx "writing the own words")',
  'screens/client/active-workout/line/LineNotes.tsx': 'stands inside LinePage, which draws what it holds in its own KeyboardAvoidingView; however long the note is, the field ends over the button and the keyboard on five phones (lineMenu.phone.test.tsx "the sets of a done one, and a page for a note")',
  'screens/auth/CreateAccountScreen.tsx > screens/auth/ResendVerificationLink.tsx': 'given the email of the sign-up, so it draws no field',
  'screens/client/active-workout/line/LitNumbers.tsx': 'the numbers of a set, given to LinePage as a part of its page, which draws it in its own KeyboardAvoidingView; the clip and the note go while a number is typed (lineNow.phone.test.tsx "typing")',
  // Coach pages: the search is at the top, and what it finds ends at the keyboard.
  'components/coach/UniversalClientSearch.tsx': 'search, at the top of its page (CrossPillarClientsListScreen); its results end at the keyboard (universalClientSearchKeyboard.test.tsx)',
  'screens/community/coach-dm/CoachDmNewScreen.tsx': 'search, at the top; the list of clients under it lifts itself (keyboardCoachPages.test.tsx)',
};
const FIELD = /(?<!\w)<TextInput\b/g;

/** The phones covered around `at`: by the elements open there, or by one of the app's own that puts its children in a keyboard-safe element. */
function phonesCovered(files: Map<string, string>, rel: string, at: number, depth = 0): Set<Phone> {
  const code = files.get(rel) ?? '';
  const covered = new Set<Phone>();
  for (const name of new Set(['FlatList', ...Array.from(code.matchAll(/<\/([A-Z]\w*)>/g), (m) => m[1])])) { // a list closes itself
    const open: string[] = [];
    for (const m of code.matchAll(new RegExp(`<(/?)${name}\\b`, 'g'))) {
      if (m.index >= at) break;
      const end = openTagEnd(code, m.index);
      if (m[1]) open.pop();
      else if (code[end - 1] !== '/' || end > at) open.push(code.slice(m.index, end + 1));
    }
    for (const tag of open) for (const [re, phones] of KEYBOARD_SAFE) if (re.test(tag)) phones.forEach((p) => covered.add(p));
    if (!open.length || depth > 2 || ['ScrollView', 'FlatList'].includes(name) || KEYBOARD_SAFE.some(([re]) => re.source.startsWith(`^<${name}\\b`))) continue;
    const own = childUses({ rel, file: code }, `<${name} />`, (r) => files.get(r))[0];
    const start = own ? own.ctx.file.indexOf(own.code) : -1;
    const children = own ? own.code.indexOf('{children}') : -1;
    if (start >= 0 && children >= 0) phonesCovered(files, own.ctx.rel, start + children, depth + 1).forEach((p) => covered.add(p));
  }
  return covered;
}

/** Every relative import and re-export, by the module it names (its path with no `/index` and no ending). */
type Import = { by: string; kind: string; names: string };
const importTables = new WeakMap<Map<string, string>, Map<string, Import[]>>();
function importsOf(files: Map<string, string>): Map<string, Import[]> {
  const known = importTables.get(files);
  if (known) return known;
  const table = new Map<string, Import[]>();
  for (const [by, text] of files) {
    for (const m of text.matchAll(/(import|export)\s+([^;'"]*?)\s*from\s+['"](\.{1,2}(?:\/[^'"]*)?)['"]/g)) {
      const module = path.posix.normalize(path.posix.join(path.posix.dirname(by), m[3])).replace(/\/(?:index)?$/, '');
      table.set(module, [...(table.get(module) ?? []), { by, kind: m[1], names: m[2] }]);
    }
  }
  importTables.set(files, table);
  return table;
}

/** Where the piece of code around `at` is drawn: an inner `const row = (` or `renderRow`, else the component, here and in every file that imports it. */
function drawnAt(files: Map<string, string>, rel: string, at: number): { rel: string; at: number }[] {
  const code = files.get(rel) ?? '';
  const lines = code.slice(0, at).split('\n');
  for (let i = lines.length - 1, least = Infinity; i >= 0; i -= 1) {
    if (!lines[i].trim()) continue;
    const indent = lines[i].search(/\S/);
    if (indent >= least && i < lines.length - 1) continue;
    least = i === lines.length - 1 ? indent + 1 : indent;
    const inner = /^\s+(?:(?:const|let|function)\s+(\w+)|(\w+) = )/.exec(lines[i])?.slice(1).find(Boolean);
    if (!inner) continue;
    return Array.from(code.matchAll(new RegExp(`(?:\\{|[&?:(]\\s*|return )${inner}\\b(?!\\s*:)`, 'g')), (m) => ({ rel, at: m.index + 1 }));
  }
  const name = Array.from(code.slice(0, at).matchAll(/^(?:export )?(?:default )?(?:function|const) (\w+)/gm)).pop()?.[1] ?? '';
  const isDefault = new RegExp(`export default (?:function |(?:React\\.)?memo\\()?${name}\\b`).test(code);
  const out: { rel: string; at: number }[] = [];
  const add = (where: string, local: string) => {
    for (const m of (files.get(where) ?? '').matchAll(new RegExp(`(?<!\\w)<${local}\\b|omponent=\\{${local}\\}`, 'g'))) {
      out.push({ rel: where, at: m[0][0] === '<' ? m.index : -1 }); // -1: a page of its own in a navigator
    }
  };
  const importedAs = (target: string, exported: string, byDefault: boolean, depth: number) => {
    for (const { by, kind, names } of importsOf(files).get(target.replace(/(?:\/index)?\.tsx?$/, '')) ?? []) {
      const named = new RegExp(`[{,\\s]${byDefault ? 'default' : exported}(?:\\s+as\\s+(\\w+))?\\s*[,}]`).exec(names);
      const local = named ? named[1] ?? exported : byDefault ? /^(\w+)/.exec(names.trim())?.[1] : undefined;
      if (!local) continue;
      if (kind === 'export') { if (depth < 2) importedAs(by, local, false, depth + 1); } else add(by, local);
    }
  };
  add(rel, name);
  importedAs(rel, name, false, 0);
  if (isDefault) importedAs(rel, name, true, 0);
  return out;
}

/** Fields on pages (not in a Modal: the rule above has those) that a phone's keyboard can cover, with the way from the page down to the field. */
function pageProblems(files: Map<string, string>): string[] {
  const climb = (rel: string, at: number, missing: Phone[], way: string[]): string[] => {
    const code = files.get(rel) ?? '';
    const before = code.slice(0, at);
    if ((before.match(/<Modal\b/g) ?? []).length > (before.match(/<\/Modal>/g) ?? []).length) return [];
    const covered = phonesCovered(files, rel, at);
    const left = missing.filter((p) => !covered.has(p));
    const here = `${rel}:${before.split('\n').length}`;
    if (!left.length || way.includes(here)) return [];
    const uses = drawnAt(files, rel, at);
    const down = [here, ...way];
    if (!uses.length) return [down.join(' > ')];
    return uses.flatMap((u) => (u.at < 0 ? [down.join(' > ')] : climb(u.rel, u.at, left, down)));
  };
  const problems = Array.from(files).filter(([rel]) => rel.endsWith('.tsx'))
    .flatMap(([rel, code]) => Array.from(code.matchAll(FIELD), (m) => climb(rel, m.index, ['ios', 'android'], [])).flat());
  return Array.from(new Set(problems));
}

describe('KEYBOARD-FOLLOWUP-M: every page with a field keeps it above the keyboard', () => {
  const files = new Map(all.map((f) => [f.rel, f.code]));
  const problems = pageProblems(files);
  const listed = (problem: string) => Object.keys(PAGE_NOT_NEEDED).filter((key) => key.split(' > ').every((rel) => problem.includes(`${rel}:`)));

  it('no page leaves its field under the keyboard, by itself or by a parent', () => {
    expect(problems.filter((p) => !listed(p).length)).toEqual([]);
  });

  it('every listed page still needs its row', () => {
    const used = new Set(problems.flatMap(listed));
    expect(Object.keys(PAGE_NOT_NEEDED).filter((rel) => !used.has(rel))).toEqual([]);
  });
});

describe('the guard itself catches the holes the lenses found', () => {
  const none: Lookup = () => undefined;
  const avoid = '<KeyboardAvoidingView>';
  it('ANDROID-KEYBOARD-M: a sheet whose scroll view lifts itself on iPhone only fails until Android has its space', () => {
    const scroll = '<ScrollView automaticallyAdjustKeyboardInsets><TextInput /></ScrollView>';
    const file = `<Modal>${scroll}</Modal>`;
    expect(modalProblems('x.tsx', file, modalBlocks(file)[0].text, none)).toHaveLength(1);
    const both = `<Modal><AndroidKeyboardSpace>${scroll}</AndroidKeyboardSpace></Modal>`;
    expect(modalProblems('x.tsx', both, modalBlocks(both)[0].text, none)).toEqual([]);
  });
  it('a Screen elsewhere in the file does not pass a bare Modal (LO-845 B2)', () => {
    const file = `<Screen /><Modal transparent><View><TextInput value={a} /></View></Modal>`;
    const [b] = modalBlocks(file);
    expect(modalProblems('x.tsx', file, b.text, none)).toHaveLength(1);
  });
  it('a safe Modal does not pass a second, unsafe Modal in the same file (LS-845 C1)', () => {
    const file = `<Modal>${avoid}<TextInput /></KeyboardAvoidingView></Modal><Modal><TextInput /></Modal>`;
    const [safe, unsafe] = modalBlocks(file);
    expect(modalProblems('x.tsx', file, safe.text, none)).toEqual([]);
    expect(modalProblems('x.tsx', file, unsafe.text, none)).toHaveLength(1);
  });
  it('a growing multiline field in a sheet that cannot scroll fails until it is capped (LO-845 B1)', () => {
    const grow = `const styles = { input: { minHeight: 96 } };\n<Modal>${avoid}<TextInput multiline style={styles.input} /></KeyboardAvoidingView></Modal>`;
    expect(modalProblems('x.tsx', grow, modalBlocks(grow)[0].text, none)).toHaveLength(1);
    const capped = grow.replace('minHeight: 96', 'minHeight: 96, maxHeight: 160');
    expect(modalProblems('x.tsx', capped, modalBlocks(capped)[0].text, none)).toEqual([]);
    const scrolls = grow.replace('<TextInput', '<ScrollView><TextInput').replace('/></Keyboard', '/></ScrollView></Keyboard');
    expect(modalProblems('x.tsx', scrolls, modalBlocks(scrolls)[0].text, none)).toEqual([]);
  });
  it('a field drawn by a child component in another file is checked', () => {
    const files: Record<string, string> = { 'a/Form.tsx': 'export function Form() { return <TextInput />; }' };
    const file = `import { Form } from './Form';\n<Modal><View><Form /></View></Modal>`;
    expect(modalProblems('a/Sheet.tsx', file, modalBlocks(file)[0].text, (r) => files[r])).toHaveLength(1);
  });
  it('an avoider beside the field, not around it, does not pass (round 2, LS-845 C1)', () => {
    const file = `<Modal>${avoid}<View /></KeyboardAvoidingView><TextInput /></Modal>`;
    expect(modalProblems('x.tsx', file, modalBlocks(file)[0].text, none)).toHaveLength(1);
    const around = `<Modal>${avoid}<TextInput /></KeyboardAvoidingView></Modal>`;
    expect(modalProblems('x.tsx', around, modalBlocks(around)[0].text, none)).toEqual([]);
  });
  it('an avoider around the place a child form is drawn covers the child field', () => {
    const files: Record<string, string> = { 'a/Form.tsx': 'export function Form() { return <TextInput />; }' };
    const file = `import { Form } from './Form';\n<Modal>${avoid}<Form /></KeyboardAvoidingView></Modal>`;
    expect(modalProblems('a/Sheet.tsx', file, modalBlocks(file)[0].text, (r) => files[r])).toEqual([]);
  });
  it("a grandchild is resolved from its parent's file, not the sheet's (round 2, LS-845 C1)", () => {
    const files: Record<string, string> = {
      'a/b/Form.tsx': "import { Field } from './Field';\nexport function Form() { return <View><Field /></View>; }",
      'a/b/Field.tsx': 'export function Field() { return <TextInput />; }',
    };
    const file = `import { Form } from './b/Form';\n<Modal><View><Form /></View></Modal>`;
    expect(modalProblems('a/Sheet.tsx', file, modalBlocks(file)[0].text, (r) => files[r])).toHaveLength(1);
  });
  it('KEYBOARD-FOLLOWUP-M: a page with a bare field fails, and says which page; its own view, a covering parent or a lifting Screen passes it', () => {
    const page = (jsx: string, more: Record<string, string> = {}) => pageProblems(new Map(Object.entries({ 'a/Page.tsx': `export default function Page() {\n  return (\n    ${jsx}\n  );\n}`, ...more })));
    const field = '<ScrollView><TextInput /></ScrollView>';
    expect(page(`<View>${field}</View>`)).toEqual(['a/Page.tsx:3']);
    expect(page(`<View><KeyboardAvoidingView /><TextInput /></View>`)).toHaveLength(1); // beside it, not around it
    expect(page(`<ScrollView automaticallyAdjustKeyboardInsets><TextInput /></ScrollView>`)).toHaveLength(1); // iPhone only
    expect(page(`<AndroidKeyboardSpace>${field}</AndroidKeyboardSpace>`)).toHaveLength(1); // Android only
    expect(page(`<KeyboardAvoidingView>${field}</KeyboardAvoidingView>`)).toEqual([]);
    expect(page(`<Modal>${field}</Modal>`)).toEqual([]); // the rule for sheets has it
    expect(page('<Screen><TextInput /></Screen>')).toHaveLength(1); // no footer: nothing rises
    expect(page('<Screen keyboardAware={false} footer={<Save />}><TextInput /></Screen>')).toHaveLength(1);
    expect(page('<Screen footer={<Save />}><TextInput /></Screen>')).toEqual([]);
    expect(page('<Screen keyboardAware={false} scrollClearsKeyboard footer={<Save />}><TextInput /></Screen>')).toEqual([]);
  });
  it('KEYBOARD-COACH-M: a Screen in a Modal is judged as on a page: with no footer and no switch it lifts nothing', () => {
    const sheet = (open: string) => `<Modal>${open}<TextInput /></Screen></Modal>`;
    const judged = (open: string) => modalProblems('x.tsx', sheet(open), modalBlocks(sheet(open))[0].text, none);
    expect(judged('<Screen edges={EDGES}>')).toHaveLength(1);
    expect(judged('<Screen keyboardAware={false} footer={<Save />}>')).toHaveLength(1);
    expect(judged('<Screen footer={<Save />}>')).toEqual([]);
    expect(judged('<Screen scrollClearsKeyboard>')).toEqual([]);
  });
  it('KEYBOARD-COACH-M: react-native taken whole (import * as RN) is read like its named import: the field, the Modal and the view that does nothing on Android', () => {
    const rn = (jsx: string) => named(`import * as RN from 'react-native';\nexport default function Page() {\n  return (\n    ${jsx}\n  );\n}`);
    expect(pageProblems(new Map([['a/Page.tsx', rn('<RN.View><RN.TextInput /></RN.View>')]]))).toEqual(['a/Page.tsx:4']);
    const sheet = rn('<RN.Modal><RN.View><RN.TextInput /></RN.View></RN.Modal>');
    expect(modalProblems('x.tsx', sheet, modalBlocks(sheet)[0].text, none)).toHaveLength(1);
    const taken = expect.stringContaining('takes KeyboardAvoidingView from react-native');
    expect(androidProblems('a/New.tsx', rn('<RN.KeyboardAvoidingView><RN.TextInput /></RN.KeyboardAvoidingView>'))).toEqual([taken]);
    expect(androidProblems('a/New.tsx', named("import * as RN from 'react-native';\nconst { KeyboardAvoidingView } = RN;"))).toEqual([taken]);
    expect(pageProblems(new Map([['a/Page.tsx', rn('<AndroidKeyboardSpace><RN.ScrollView automaticallyAdjustKeyboardInsets><RN.TextInput /></RN.ScrollView></AndroidKeyboardSpace>')]]))).toEqual([]);
  });
  it("KEYBOARD-COACH-M: a field in a list's own header or rows is covered by the list, and only by a list that lifts itself", () => {
    const list = (props: string) => pageProblems(new Map([['a/Page.tsx', `export default function Page() {\n  return (\n    <AndroidKeyboardSpace><FlatList ${props} ListHeaderComponent={<TextInput />} renderItem={() => <TextInput />} /></AndroidKeyboardSpace>\n  );\n}`]]));
    expect(list('automaticallyAdjustKeyboardInsets')).toEqual([]);
    expect(list('keyboardShouldPersistTaps="handled"')).toHaveLength(1);
  });
  it("KEYBOARD-FOLLOWUP-M: a form is judged on every page that draws it, through an index, a renderer or a wrapper's children", () => {
    const files = new Map(Object.entries({
      'form/Form.tsx': 'export function Form() {\n  return <TextInput />;\n}',
      'form/index.ts': "export { Form } from './Form';",
      'a/Frame.tsx': 'export function Frame({ children }) {\n  return <KeyboardAvoidingView>{children}</KeyboardAvoidingView>;\n}',
      'a/Bare.tsx': "import { Form } from '../form';\nexport default function Bare() {\n  const row = (\n    <Form />\n  );\n  return <View>{row}</View>;\n}",
      'a/Safe.tsx': "import { Form } from '../form';\nimport { Frame } from './Frame';\nexport default function Safe() {\n  const renderForm = () => (\n    <Form />\n  );\n  return <Frame>{renderForm()}</Frame>;\n}",
    }));
    expect(pageProblems(files)).toEqual(['a/Bare.tsx:6 > a/Bare.tsx:4 > form/Form.tsx:2']);
  });
});
