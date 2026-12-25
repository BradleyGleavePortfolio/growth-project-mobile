// throwaway: breaks one thing at a time and looks that a guard turns red
const fs = require('fs'); const { spawnSync } = require('child_process');
const CI='.github/workflows/ci.yml', ON='.github/workflows/all-switches-on.yml', COL='.github/ci-parts/collect.js', SW='.github/all-switches-on/switches.js';
const M=[
 ['collector without always()',[CI,ON],'    if: ${{ always() }}\n    runs-on','    runs-on'],
 ['collector if: success()',[CI,ON],'    if: ${{ always() }}\n    runs-on','    if: ${{ success() }}\n    runs-on'],
 ['tests left out of needs',[CI,ON],', tests]',']'],
 ['needs step without always()',[CI,ON],'        if: ${{ always() }}\n        env','        env'],
 ['skipped counts as good',[CI,ON],'.result == "success")','.result == "success" or .result == "skipped")'],
 ['cancelled counts as good',[CI,ON],'.result == "success")','.result != "failure")'],
 ['any in place of all',[CI,ON],"'all(.[];","'any(.[];"],
 ['jq without -e',[CI,ON],'jq -e ','jq '],
 ['collect.js not run',[CI,ON],'run: node .github/ci-parts/collect.js parts','run: echo parts'],
 ['no shard',[CI,ON],' --shard=${{ matrix.part }}/${{ strategy.job-total }}',''],
 ['wrong N',[CI,ON],'/${{ strategy.job-total }}','/5'],
 ['a part missing',[CI,ON],'part: [1, 2, 3, 4]','part: [1, 3, 4]'],
 ['fail-fast on',[CI,ON],'fail-fast: false','fail-fast: true'],
 ['tests may fail',[CI,ON],'  tests:\n','  tests:\n    continue-on-error: true\n'],
 ['a part skipped on dispatch',[CI,ON],'  tests:\n',"  tests:\n    if: github.event_name != 'workflow_dispatch'\n"],
 ['name of the check',[CI,ON],/    name: (Typecheck, lint, test|All switches on)\n/,'    name: Collected\n'],
 ['token may write',[CI,ON],'  contents: read','  contents: write'],
 ['no dispatch',[CI,ON],'  workflow_dispatch:\n',''],
 ['no type check',[CI,ON],'run: npx tsc --noEmit','run: echo'],
 ['no lint',[CI],'run: npm run lint --if-present','run: echo'],
 ['a guard gone',[CI],'run: npm run guard:vendors','run: echo'],
 ['release step gone',[CI],'        run: npm run validate:release\n','        run: echo\n'],
 ['find step gone from the parts',[ON],/(  tests:[\s\S]*?)run: node .github\/all-switches-on\/switches.js find/,'$1run: echo'],
 ['proof step gone',[ON],/run: npx jest --ci --testMatch.*/,'run: echo'],
 ['report step gone',[ON],/run: node .github\/all-switches-on\/switches.js report.*/,'run: echo'],
 ['missing file passes',[COL],"if (!ran.has(f)) problems",'if (false) problems'],
 ['double file passes',[COL],'if (n > 1) problems','if (false) problems'],
 ['unknown file passes',[COL],'if (!listed.includes(f)) problems','if (false) problems'],
 ['empty list passes',[COL],'if (!listed.length) problems','if (false) problems'],
 ['collect always ends 0',[COL],'process.exit(problems.length ? 1 : 0)','process.exit(0)'],
 ['report reads one part',[SW],'files.map(readJson)','files.slice(0, 1).map(readJson)'],
 ['a block for the whole workflow',[CI,ON],'\njobs:\n',"\nconcurrency:\n  group: again-${{ github.ref }}\n  cancel-in-progress: ${{ github.event_name == 'pull_request' }}\njobs:\n"],
 ['parts share one group',[CI,ON],/(group: .*)-tests-\$\{\{ matrix.part \}\}/,'$1-tests'],
 ['old parts not cancelled',[CI,ON],/cancel-in-progress: .*/,'cancel-in-progress: false'],
];
const cases=M.flatMap(([n,fs_,a,b])=>fs_.map(f=>[n,f,a,b]));
const run=()=>{const r=spawnSync('npx',['jest','--ci','-i','--json','scripts/__tests__/ciParts.test.js','scripts/__tests__/prRunSupersede.test.js','scripts/__tests__/allSwitchesOnRequired.test.js'],{encoding:'utf8',maxBuffer:1e8,env:{...process.env,JEST_WORKER_ID:undefined}});
 const j=JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));return [r.status,j.numTotalTests,j.testResults.flatMap(t=>t.assertionResults.filter(a=>a.status==='failed').map(a=>a.title))];};
it('nothing broken: green',()=>{const r=run();console.log('BASE '+JSON.stringify(r));expect(r[0]).toBe(0);},60000);
it.each(cases)('%s in %s',(n,f,a,b)=>{const o=fs.readFileSync(f,'utf8');const m=o.replace(a,b);expect(m).not.toBe(o);
 try{fs.writeFileSync(f,m);const r=run();process.stderr.write(`● KILL ${r[0]?'red':'GREEN'} | ${n} | ${f} | ${r[2].length} red: ${r[2][0]}\n`);expect(r[0]).not.toBe(0);expect(r[2].length).toBeGreaterThan(0);}finally{fs.writeFileSync(f,o);}},60000);
