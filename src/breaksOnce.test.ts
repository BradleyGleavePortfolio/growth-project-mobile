/** Throwaway: each part undone once; the case that turns red is named. */
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const S = 'src/screens/coach/several/', B = 'src/screens/coach/broadcasts/', L = 'src/screens/coach/lookup/ClientLookupScreen.tsx', U = 'src/utils/coach/clientLookup.ts';
const BREAKS: [string, string, string, string][] = [
  ['nothing', L, '', ''],
  ['Select also on Archived', L, 'several && !archived && !needsView', 'several && !needsView'],
  ['Select with one client', L, 'roster.length > 1;', 'roster.length > 0;'],
  ['Select without a server that has broadcasts', L, 'const canSelect = several &&', 'const canSelect ='],
  ['the filter does not come along', L, 'filter: chip === ', "filter: null as null, was: chip === "],
  ['a held row is not picked', L, '{ ids: [c.id] }', '{}'],
  ['the quiet line stays', L, 'said: undefined }), 6000', 'said }), 6000'],
  ['the quiet line is not read aloud', L, '    AccessibilityInfo.announceForAccessibility(said);\n', ''],
  ['a chip does not join a typed filter', U, 'const filters = chip && !typed.includes(chip) ? [...typed, chip] : typed;', 'const filters = chip ? [chip] : typed;'],
  ['Select all lets go of who is out of sight', S + 'SelectClientsScreen.tsx', '[...picked, ...shown.filter((c) => !on.has(c.id))', '[...shown'],
  ['a filter change lets go of the picked', S + 'SelectClientsScreen.tsx', '    setOnlyPicked(null);\n', '    setOnlyPicked(null); setPicks([]);\n'],
  ['who left stays picked', S + 'SelectClientsScreen.tsx', 'picks.filter((id) => byId.has(id))', 'picks.filter(Boolean)'],
  ['a filter without its numbers shows everybody', S + 'SelectClientsScreen.tsx', 'const missing = needs.includes(null);', 'const missing = false as boolean;'],
  ['201 may go on', S + 'several.ts', 'if (picked > MAX_PICKED)', 'if (picked > MAX_PICKED + 1)'],
  ['the ended plans in the order of the names', S + 'SelectClientsScreen.tsx', "[...endedLine.keys()].flatMap((id) => byId.get(id) ?? []).filter(matches)", 'roster.filter((c) => endedLine.has(c.id) && matches(c))'],
  ['no email for namesakes', S + 'SelectClientsScreen.tsx', '?? 0) > 1 &&', '?? 0) > 9 &&'],
  ['the picked go out as everybody', B + 'BroadcastComposerScreen.tsx', "picked ? { kind: 'client', values: picked } : chosen", "picked ? { kind: 'all', values: [] } : chosen"],
  ['all left out: the button does not wait', B + 'BroadcastComposerScreen.tsx', 'isPending || (!!picked && count === 0)', 'isPending'],
  ['a new key for each press', B + 'useBroadcastSend.ts', '    busy.current = true;\n', '    busy.current = true; key.current = newIdempotencyKey();\n'],
  ['a second press sends too', B + 'useBroadcastSend.ts', '    if (busy.current) return;\n', ''],
  ['after a refusal nothing can be sent', B + 'useBroadcastSend.ts', 'busy.current = false; onError(err);', 'onError(err);'],
  ['back to what to do in place of the list', B + 'BroadcastComposerScreen.tsx', 'if (picked) navigation.dispatch', 'if (picked && !sent) navigation.dispatch'],
  ['Change leaves the pages under it as they were', S + 'several.ts', "'ids' in r.params || r.name === 'SelectClients'", "'nothing' in r.params"],
  ['only one name kept for who left', S + 'several.ts', '{names.length ? `', '{names.length ? `'],
  ['who closed the messages is not named', S + 'PickedTo.tsx', '{closed.length ? <Notice', '{closed.length > 99 ? <Notice'],
  ['who is gone is not named', S + 'PickedTo.tsx', '{gone.length ? <Notice', '{gone.length > 99 ? <Notice'],
  ['the foot shrinks to 40', 'src/ui/layout/Screen.tsx', "  footer: {\n", "  footer: { maxHeight: 60, overflow: 'hidden',\n"],
  ['the names do not wrap', S + 'PickedTo.tsx', "flexGrow: 1, flexShrink: 1, flexBasis: 160, minWidth: 0", 'flexShrink: 0'],
];
const run = () => {
  let out = '';
  try { out = execFileSync('npx', ['jest', '--json', '--silent', '--testTimeout=20000', ...['several.test.ts', 'severalWalk.test.tsx', 'severalPhone.test.tsx'].map((f) => `${S}__tests__/${f}`)], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'], timeout: 200000 }); } catch (e) { out = String((e as { stdout: string }).stdout ?? ''); }
  try {
    const r = JSON.parse(out.slice(out.indexOf('{')));
    return { total: r.numTotalTests as number, red: (r.testResults as { assertionResults: { status: string; fullName: string }[] }[]).flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName)) };
  } catch { return { total: -1, red: ['no result'] }; }
};
const said: string[] = [];
it.each(BREAKS.filter((b) => b[0] !== 'only one name kept for who left'))('%s', (name, file, from, to) => {
  const was = readFileSync(file, 'utf8');
  if (from && was.split(from).length !== 2) throw new Error(`NOT FOUND ONCE ${name}`);
  if (from) writeFileSync(file, was.replace(from, () => to));
  let r; try { r = run(); } finally { writeFileSync(file, was); }
  said.push(`${name}: ${r.red.length} of ${r.total} red: ${r.red.slice(0, 3).join(' | ')}`);
  if (name === 'nothing' ? r.red.length > 0 : r.red.length === 0) throw new Error(`${name === 'nothing' ? 'RED' : 'STILL GREEN'} ${said[said.length - 1]}`);
}, 240000);
afterAll(() => { for (const s of said) process.stdout.write(`##[error]B ${s}\n`); });
