// throwaway of seat LS: breaks one thing at a time and prints whether a guard test turns red; then collect.js and real jest results
const fs = require('fs'); const os = require('os'); const path = require('path'); const { spawnSync } = require('child_process');
const CI='.github/workflows/ci.yml', ON='.github/workflows/all-switches-on.yml', COL='.github/ci-parts/collect.js', SW='.github/all-switches-on/switches.js';
const COUNT='      - name: Every test file ran in exactly one part\n        if: ${{ !cancelled() }}';
const M=[
 ['the line that asks each part for its result is gone',[CI,ON],/\n +jq -e 'all[^\n]*/,''],
 ['asks one part only',[CI,ON],'NEEDS: ${{ toJSON(needs) }}','NEEDS: ${{ toJSON(needs.tests) }}'],
 ['the asking ends with or true',[CI,ON],/(jq -e 'all[^\n]*)/,'$1 || true'],
 ['missing result counts as good',[CI,ON],'.result == "success")','.result | IN("success","") )'],
 ['the asking is the second step',[CI,ON],'      - name: Every part ended with success','      - run: echo first\n\n      - name: Every part ended with success'],
 ['a new part that nobody needs',[CI,ON],'\njobs:\n','\njobs:\n  extra:\n    name: Extra\n    runs-on: ubuntu-latest\n    steps:\n      - run: exit 1\n'],
 ['the collecting job has a group',[CI,ON],'    if: ${{ always() }}\n    runs-on','    if: ${{ always() }}\n    concurrency: one\n    runs-on'],
 ['the count ends with or true',[CI,ON],'run: node .github/ci-parts/collect.js parts','run: node .github/ci-parts/collect.js parts || true'],
 ['the count only after a failure (if)',[CI,ON],COUNT,COUNT.replace('!cancelled()','failure()')],
 ['the count never (if false)',[CI,ON],COUNT,COUNT.replace('${{ !cancelled() }}','false')],
 ['the count gets another folder',[CI,ON],'          path: parts\n          merge-multiple','          path: other\n          merge-multiple'],
 ['jest ends with or true',[CI,ON],/( +run: npm test [^\n]*)/,'$1 || true'],
 ['jest gets a narrower pattern',[CI,ON],' --passWithNoTests',' --passWithNoTests --testPathPattern=src/lib'],
 ['the list is cut short',[CI,ON],'npx jest --listTests >','npx jest --listTests | head -5 >'],
 ['a lost result is no error',[CI,ON],/if-no-files-found: error\n( +# A part)/,'if-no-files-found: ignore\n$1'],
 ['second try cannot replace a result',[CI,ON],/( +# A part that[^\n]*\n) +overwrite: true\n/,'$1'],
 ['all parts hand over under one name',[CI,ON],'          name: tests-${{ matrix.part }}\n','          name: tests\n'],
 ['lint never (if false)',[CI],'      - name: Lint\n','      - name: Lint\n        if: false\n'],
 ['type check never (if false)',[CI],'      - name: Typecheck\n','      - name: Typecheck\n        if: false\n'],
 ['type check never (if false)',[ON],/(      - name: Typecheck\n) +if: [^\n]*\n/,'$1        if: false\n'],
 ['proof step never',[ON],'      - name: Prove the switches read on\n','      - name: Prove the switches read on\n        if: false\n'],
 ['no pull requests from docs',[CI,ON],'  pull_request:\n',"  pull_request:\n    paths-ignore: ['docs/**']\n"],
 ['a fifth part',[CI,ON],'[1, 2, 3, 4]','[1, 2, 3, 4, 5]'],
 ['collect: a part that is not green passes',[COL],/ +if \(!r\.success\)[^\n]*\n/,''],
 ['collect: a failed file passes',[COL],/ +if \(s\.status === 'failed'\)[^\n]*\n/,''],
 ['collect: reads part 1 only',[COL],'/^tests-.*\\.json$/','/^tests-1\\.json$/'],
];
const cases=M.flatMap(([n,fs_,a,b])=>fs_.map(f=>[n,f,a,b]));
const say=(x)=>process.stderr.write(`● LS ${x}\n`);
const env={...process.env}; delete env.JEST_WORKER_ID; delete env.GITHUB_STEP_SUMMARY;
const jest=(...a)=>spawnSync('npx',['jest','--ci',...a],{encoding:'utf8',maxBuffer:1e8,env,timeout:55000});
const run=()=>{const r=jest('-i','--json','scripts/__tests__/ciParts.test.js','scripts/__tests__/prRunSupersede.test.js','scripts/__tests__/allSwitchesOnRequired.test.js');
 const j=JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));return [r.status,j.numTotalTests,j.testResults.flatMap(t=>t.assertionResults.filter(a=>a.status==='failed').map(a=>a.title))];};
it('nothing broken: green',()=>{const r=run();say('BASE '+JSON.stringify(r));expect(r[0]).toBe(0);},60000);
it.each(cases)('%s in %s',(n,f,a,b)=>{const o=fs.readFileSync(f,'utf8');const m=o.replace(a,b);expect(m).not.toBe(o);
 try{fs.writeFileSync(f,m);const r=run();say(`BREAK ${r[0]?'red  ':'GREEN'} | ${n} | ${path.basename(f)} | ${r[2].length} red: ${r[2][0]||''}`);}finally{fs.writeFileSync(f,o);}},60000);

describe('collect.js on odd folders',()=>{
 let d; beforeEach(()=>{d=fs.mkdtempSync(path.join(os.tmpdir(),'ls-'));}); afterEach(()=>fs.rmSync(d,{recursive:true,force:true}));
 const w=(f,x)=>fs.writeFileSync(path.join(d,f),x); const go=()=>{const r=spawnSync(process.execPath,[COL,d],{encoding:'utf8',env});return [r.status,(r.stdout+r.stderr).split('\n').filter(l=>/::error|Together|Error/.test(l)).join(' / ').slice(0,260)];};
 const part=(names,over={})=>JSON.stringify({success:true,numTotalTestSuites:names.length,numTotalTests:names.length,numPassedTests:names.length,numFailedTests:0,numPendingTests:0,numTodoTests:0,testResults:names.map(n=>({name:n,status:'passed',assertionResults:[]})),...over});
 const T=[
  ['no list file',()=>w('tests-1.json',part(['/a']))],
  ['no part at all',()=>w('test-files.txt','/a\n')],
  ['a result cut in the middle',()=>{w('test-files.txt','/a\n');w('tests-1.json',part(['/a']).slice(0,60));}],
  ['an empty result file',()=>{w('test-files.txt','/a\n');w('tests-1.json','');}],
  ['a result without testResults',()=>{w('test-files.txt','/a\n');w('tests-1.json','{"success":true}');}],
  ['success true, one file failed',()=>{w('test-files.txt','/a\n/b\n');w('tests-1.json',part([],{testResults:[{name:'/a',status:'passed'},{name:'/b',status:'failed'}]}));}],
  ['success false, no file failed',()=>{w('test-files.txt','/a\n');w('tests-1.json',part(['/a'],{success:false}));}],
  ['one part of two lost',()=>{w('test-files.txt','/a\n/b\n');w('tests-1.json',part(['/a']));}],
  ['a line in the list that is no file',()=>{w('test-files.txt','npm notice\n/a\n');w('tests-1.json',part(['/a']));}],
  ['the same part twice under two names',()=>{w('test-files.txt','/a\n');w('tests-1.json',part(['/a']));w('tests-2.json',part(['/a']));}],
 ];
 it.each(T)('%s: red',(n,f)=>{f();const r=go();say(`COLLECT ${r[0]?'red  ':'GREEN'} | ${n} | ${r[1]}`);expect(r[0]).not.toBe(0);});
 it('two good parts: green',()=>{w('test-files.txt','/a\n/b\n');w('tests-1.json',part(['/a']));w('tests-2.json',part(['/b']));const r=go();say(`COLLECT ${r[0]?'red  ':'GREEN'} | control | ${r[1]}`);expect(r[0]).toBe(0);});
});

describe('real jest results into collect.js',()=>{
 const X={ 'throws when it loads':"throw new Error('at load');\nit('a',()=>{});", 'does not parse':"it('a', () => {", 'holds no test':"const a = 1;\nmodule.exports = a;", 'leaves the process with 0':"it('a',()=>{process.exit(0);});\nit('b',()=>{expect(1).toBe(2);});", 'fails in afterAll':"afterAll(()=>{throw new Error('after');});\nit('a',()=>{});", 'fails':"it('a',()=>{expect(1).toBe(2);});", 'only skipped (control, green as today)':"it.skip('a',()=>{});" };
 it.each(Object.entries(X))('a file that %s',(n,src)=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'ls-'));const z=fs.mkdtempSync(path.join(process.cwd(),'zzls-'));const p=path.basename(z);
  try{fs.writeFileSync(path.join(z,'good.test.js'),"it('ok',()=>{});");fs.writeFileSync(path.join(z,'odd.test.js'),src);fs.writeFileSync(path.join(z,'fine.test.js'),"it('ok',()=>{});");
  const l=jest('--listTests',p);fs.writeFileSync(path.join(d,'test-files.txt'),l.stdout);
  const j=jest('--maxWorkers=2','--passWithNoTests','--json',`--outputFile=${path.join(d,'tests-1.json')}`,p);const made=fs.existsSync(path.join(d,'tests-1.json'));
  const c=spawnSync(process.execPath,[COL,d],{encoding:'utf8',env});say(`REAL | ${n} | listed ${l.stdout.trim().split('\n').length} | jest ends ${j.status} ${j.signal||''} result file ${made} | collect ends ${c.status} | ${c.stdout.split('\n').filter(x=>/::error/.test(x)).map(x=>x.replace(process.cwd(),'')).join(' / ').slice(0,160)}`);
  if(!/control/.test(n)) expect([j.status===0&&made, c.status]).not.toEqual([true,0]);
  }finally{fs.rmSync(z,{recursive:true,force:true});fs.rmSync(d,{recursive:true,force:true});}},120000);
});
