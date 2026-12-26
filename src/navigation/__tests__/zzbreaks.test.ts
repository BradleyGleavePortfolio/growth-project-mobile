// @ts-nocheck
/** Throwaway: each new condition undone once; the cases that turn red are printed. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const N = 'src/navigation/CoachNavigator.tsx', B = 'src/navigation/coachInbox.ts', H = 'src/screens/community/CoachSpacesHomeScreen.tsx', T = 'src/screens/coach/InboxTitle.tsx', E = 'src/screens/coach/CommunityEntry.tsx';
const POP = "navigation.dispatch?.({ type: 'POP_TO_TOP', target: community.key });";
const BREAKS = [
  ['nothing', B, '', ''],
  ['1 the row stands over the gray bars', H, '  if (loading) {\n    body = (\n      <View accessible', '  if (loading) {\n    body = (<>{clientMessages}\n      <View accessible', '        ))}\n      </View>\n    );\n  } else if (cohorts.data', '        ))}\n      </View></>\n    );\n  } else if (cohorts.data'],
  ['1 with an error there is no row', H, '        {clientMessages}\n        {rows}', '        {failed ? null : clientMessages}\n        {rows}'],
  ['2 no read when the home comes to the front', H, 'useFocusEffect(useCallback(() => readUnreadAgain(), []));', ''],
  ['2 no read on the pull', H, '    readUnreadAgain();\n  };', '  };'],
  ['3 every call is a request', N, '      if (Math.abs(Date.now() - wanted) < 1000) return;\n', ''],
  ['3 an older answer takes the place of a newer one', N, '|| mine < shown', ''],
  ['3 the call from outside stays after a block', N, '      onUnreadWanted.delete(again);\n', ''],
  ['4 no arrow', T, 'return chatOpensSpaces() ?', 'return false ?'],
  ['4 the half left open stays', B, '  onMessagesTap.forEach((showSpaces) => showSpaces());\n', ''],
  ['4 and 5 the list stays in the history', B, 'if (tabs?.key && history &&', 'if (false && tabs?.key && history &&'],
  ['5 the button opens Community anew', E, 'if (chatOpensSpaces()) openSpaces(navigation);\n        else ', ''],
  ['4 to 6 no pop', B, POP, 'undefined;'],
  ['6 a nested navigate in place of the pop', B, POP, "navigation.navigate('CommunityStack', { screen: 'CoachCommunityHome', pop: true });"],
  ["7 Android's Back is not the arrow's", T, '        openSpaces(navigation);\n        return true;', '        return false;'],
  ["7 Android's Back is taken on other pages too", T, 'useFocusEffect(', 'React.useEffect('],
  ['8 the arrow with the switches off', T, 'return chatOpensSpaces() ?', 'return true ?'],
  ['8 the button with the switches off', E, 'if (chatOpensSpaces()) openSpaces(navigation);\n        else navigation', 'openSpaces(navigation);\n        if (false) navigation'],
  ['8 a read with the switches off', B, 'if (chatOpensSpaces()) onUnreadWanted', 'onUnreadWanted'],
  ['9 the title never goes under the arrow', T, "flexWrap: 'wrap', ", ''],
  ['9 the title is not fitted', T, '<FitText room={(w) => w - 2 * layout.gutter} style={inboxB.title}>Messages</FitText>', '<Text style={inboxB.title}>Messages</Text>'],
  ['9 no widest', T, ", maxWidth: '100%'", ''],
];
it.each(BREAKS)('%s', (name, file, ...swaps) => {
  const was = readFileSync(file, 'utf8');
  let now = was;
  for (let i = 0; i < swaps.length; i += 2) { if (swaps[i] && now.split(swaps[i]).length !== 2) throw new Error('not once: ' + swaps[i]); if (swaps[i]) now = now.replace(swaps[i], () => swaps[i + 1]); }
  writeFileSync(file, now);
  try {
    spawnSync('npx', ['jest', '--ci', 'src/navigation/__tests__/chatCommunityM.test.tsx', '--json', '--outputFile=/tmp/out.json', '--silent', ...(name === 'nothing' ? [] : ['-t', 't12|t10|t6|t4|t8'])], { stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined } });
    const out = JSON.parse(readFileSync('/tmp/out.json', 'utf8'));
    const red = out.testResults.flatMap((f) => f.assertionResults).filter((a) => a.status === 'failed').map((a) => [...a.ancestorTitles.slice(-1), a.title].join(' > '));
    process.stderr.write(`\nBREAK ${name} :: ran ${out.numPassedTests + out.numFailedTests} red ${red.length}\n${red.map((x) => `BREAKRED ${name} :: ${x}`).join('\n')}\n`);
    if (out.testResults.some((f) => f.message && !f.assertionResults.length)) process.stderr.write(`BREAKRED ${name} :: SUITE DID NOT RUN\n`);
    if (name === 'nothing' ? red.length : !red.length) throw new Error(`${name}: red ${red.length}`);
  } finally { writeFileSync(file, was); }
}, 200000);
