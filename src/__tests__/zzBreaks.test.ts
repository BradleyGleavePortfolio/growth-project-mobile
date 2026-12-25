// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const T = 'src/screens/coach/unpaid/__tests__/';
const [FLOW, PHONE, WORDS, HOME, PUSH, LINE, CONTENT] = [`${T}unpaidChoices.test.tsx`, `${T}unpaidChoices.phone.test.tsx`, `${T}unpaidWords.test.ts`, 'src/__tests__/coachHomeV11.test.tsx', 'src/services/__tests__/pushTapRouter.test.ts',
  'src/entitlements/dunning/__tests__/planClosedLine.test.tsx', 'src/__tests__/deliverablesClosedUnpaid.test.tsx'];
const U = 'src/screens/coach/unpaid/';
const [PAGE, SHEET, DATA, SAID, SECOND, CARD, TOP, BANNER, API, READER, SCREEN, ROUTER] = [`${U}UnpaidChoicesScreen.tsx`, `${U}RemoveSheet.tsx`, `${U}unpaidData.ts`, `${U}unpaidWords.ts`, `${U}useFirstSecond.ts`, 'src/screens/coach/home-v11/UnpaidCard.tsx',
  'src/screens/coach/home-v11/CoachHomeV11.tsx', 'src/entitlements/dunning/DunningBanner.tsx', 'src/entitlements/dunning/dunningApi.ts', 'src/api/clientPaymentsApi.ts', 'src/screens/client/DeliverablesScreen.tsx', 'src/services/pushTapRouter.ts'];
type Break = [name: string, tests: string[], edits: [file: string, from: string, to: string][]];
const BREAKS: Break[] = [
  ['1a the card under everything else', [HOME], [[TOP, '          <UnpaidCard pulled={data.refreshing} />\n          {p.belowHero?.(!!o && roster === 0)}\n          {roman}\n', '          {p.belowHero?.(!!o && roster === 0)}\n          {roman}\n          <UnpaidCard pulled={data.refreshing} />\n']]],
  ['1b the card counts one that is being removed', [FLOW, HOME], [[DATA, '(items ?? []).filter((i) => !i.removing)', '[...(items ?? [])]']]],
  ['2a the card shown while the list failed', [FLOW], [[CARD, 'failed ? [] : waitingOf(items)', 'waitingOf(items)']]],
  ['2b one strange row passed over', [FLOW], [[DATA, 'return items.some((i) => i === null) ? null : (items as UnpaidItem[]);', 'return items.filter((i): i is UnpaidItem => i !== null);']]],
  ['2c not read again on a return', [FLOW], [[DATA, 'useEffect(() => { if (focused) void reload(); }, [focused, reload]);', 'useEffect(() => { void reload(); }, [reload]);']]],
  ['2d a pull reads nothing', [FLOW, HOME], [[CARD, 'if (pulled) void reload();', 'if (pulled) return;']]],
  ['4 the list first, also for one client', [FLOW], [[PAGE, "(!view.list && waiting.length === 1 ? waiting[0] : null)", 'null']]],
  ['5a Back from a client of the list leaves the page', [FLOW], [[PAGE, 'done ? others > 0 : !!item && view.list', 'false']]],
  ['5b from the card Back does not lead to the Home', [FLOW], [[PAGE, "navigation.getParent<BottomTabNavigationProp<CoachTabParamList>>()?.navigate('CommandCenter');", '']]],
  ['5c a row that is being removed opens', [FLOW], [[PAGE, '{i.removing ? <View', '{i.removing && !i.id ? <View']]],
  ['6 plan_ended ignored', [FLOW], [[DATA, 'planEnded: r.plan_ended === true,', 'planEnded: false,']]],
  ['7 the amount with its empty cents', [WORDS, LINE], [[API, "full.replace(/\\D0+(?=\\D*$)/, '')", 'full']]],
  ['8a Remove sent without the sheet', [FLOW], [[PAGE, 'void HapticService.softImpact(); sheet.open(item); }}', "void choose(item, 'remove'); }}"]]],
  ['8b the second of two quick taps sends', [FLOW], [[SECOND, 'const ok = open.current && !early.current;', 'const ok = true;']]],
  ['9 Keep asks too', [FLOW], [[PAGE, "if (keepTap.takes()) void choose(item, 'keep');", 'if (keepTap.takes()) sheet.open(item);']]],
  ['10a a second tap while the first is on its way sends', [FLOW], [[PAGE, '    if (sending.current.has(of.id)) return;\n', ''], [PAGE, 'onPressIn={onPressIn} disabled={resting}', 'onPressIn={onPressIn}']]],
  ['10b the pressed one does not show it', [FLOW], [[PAGE, "going={now === 'keep' ? runningWords(item, now) : undefined}", 'going={undefined}'], [PAGE, "going={now === 'remove' ? runningWords(item, now) : undefined}", 'going={undefined}']]],
  ['10c, 11 nobody hears of the answer', [FLOW], [[DATA, '  shown.forEach((hear) => hear(change));\n', '  void change;\n']]],
  ['11 Done always to the Home', [FLOW], [[PAGE, 'if (others > 0) { toList(); return; }', '']]],
  ['12a PAID_MEANWHILE shown as an error', [FLOW], [[DATA, "PAID_MEANWHILE: 'paid', ", '']]],
  ['12b a broken connection leaves the page', [FLOW], [[PAGE, '    if (settled) setDone(answer);\n    else {', "    if (settled) setDone(answer);\n    else if (answer.kind === 'unanswered') setDone({ kind: 'gone', item: of, left: 0 });\n    else {"]]],
  ['12c the words under the choices', [PHONE, FLOW], [[PAGE, "          {a && 'again' in a ? <StyleCNotice>{AGAIN[a.again]}</StyleCNotice> : null}\n", ''], [PAGE, '          <Text style={[cs.muted, s.small, s.stays]}>{w.stays}</Text>\n', "          <Text style={[cs.muted, s.small, s.stays]}>{w.stays}</Text>\n          {a && 'again' in a ? <StyleCNotice>{AGAIN[a.again]}</StyleCNotice> : null}\n"]]],
  ['12d the one just answered counts as one who still waits', [FLOW], [[PAGE, 'waiting.filter((i) => i.id !== done.item.id).length', 'waiting.length']]],
  ['13 the removed client stays in the roster', [FLOW], [[DATA, "  if (kind === 'removed') offTheRoster(item.clientId);\n", '']]],
  ['14 no road from the push and the bell', [PUSH, FLOW], [[ROUTER, "  UnpaidChoices: () => ({ root: 'ClientsStack', screen: 'UnpaidChoices', initial: false }),\n", '']]],
  ["15a the client's closed line also on an older server", [LINE], [[BANNER, 'if (status.plan_closed) {', 'if (status.plan_closed !== false) {']]],
  ["15b the closed line before a refund and a dispute", [LINE], [[BANNER, '  if (isRefundCycle(', '  if (!status.plan_closed && isRefundCycle(']]],
  ['15c the last sentence without a free package', [LINE], [[BANNER, "status.kept_plan_name ? ` ${status.kept_plan_name} stays open.` : ''", '` ${status.kept_plan_name} stays open.`']]],
  ['16a the reader drops closed_unpaid', [CONTENT], [[READER, '...(closed && { closed_unpaid: true as const })', '...(closed && {})']]],
  ['16b closed also on an older server', [CONTENT], [[SCREEN, "{result.closed_unpaid ? 'Closed for now' : 'No content listed'}", "{'Closed for now'}"]]],
  ['a1 an answer after the sign-out still counts', [FLOW], [[DATA, '  if (session !== sessionGeneration()) return null;\n', '  void session;\n']]],
  ['b1 an answer shown on whatever page is open', [FLOW], [[PAGE, '    if (!here) return;\n', '    void here;\n']]],
  ['d1 a client without a name', [FLOW, WORDS], [[SAID, "firstNameOrNull(u.clientName) ?? 'This client'", "String(u.clientName)"]]],
  ['look 1 the sheet keeps no strip of the page and its words push the buttons off the glass', [PHONE], [[SHEET, 'sheet: { flexShrink: 1,', 'sheet: { flexShrink: 0,']]],
  ['look 2 a choice on one line', [PHONE], [[PAGE, '<Text style={[cs.title, ink, big && s.question]}>', '<Text numberOfLines={1} style={[cs.title, ink, big && s.question]}>']]],
];
jest.setTimeout(1_300_000);
it('each part undone once', () => {
  const said: string[] = [];
  for (const [name, tests, edits] of BREAKS) {
    const kept = new Map(edits.map(([f]) => [f, fs.readFileSync(at(f), 'utf8')]));
    let missed = '';
    for (const [f, from, to] of edits) {
      const now = fs.readFileSync(at(f), 'utf8');
      if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
      fs.writeFileSync(at(f), now.replace(from, () => to));
    }
    if (!missed) {
      const out = at(`.breaks-${process.pid}.json`);
      try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...tests], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
      const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
      const red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
      said.push(`BREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, 5).map((r) => `    ${r}`), ...(red.length ? [] : [`    NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 300)).join(' ')}`]));
      fs.unlinkSync(out);
    } else said.push(`BREAK ${name}: NOT APPLIED ${missed}`);
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
  }
  process.stdout.write(`\n${said.join('\n')}\n`);
});
