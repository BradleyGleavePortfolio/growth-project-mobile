const ts=require(process.env.RP_W+'/node_modules/typescript');const fs=require('fs'),p=require('path');
const W=process.env.RP_W,OUT=p.join(W,'dist');
const cfg=ts.readConfigFile(p.join(W,'tsconfig.json'),ts.sys.readFile).config.compilerOptions;
const o=ts.convertCompilerOptionsFromJson({...cfg,sourceMap:false,inlineSourceMap:false,declaration:false,incremental:false},W).options;
let n=0;(function walk(d,rel){for(const e of fs.readdirSync(d,{withFileTypes:true})){const s=p.join(d,e.name),r=p.join(rel,e.name);
 if(e.isDirectory())walk(s,r);else if(e.name.endsWith('.ts')&&!e.name.endsWith('.d.ts')){const x=ts.transpileModule(fs.readFileSync(s,'utf8'),{compilerOptions:o,fileName:s}).outputText;const t=p.join(OUT,r.replace(/\.ts$/,'.js'));fs.mkdirSync(p.dirname(t),{recursive:true});fs.writeFileSync(t,x);n++}
 else if(!e.name.endsWith('.ts')){const t=p.join(OUT,r);fs.mkdirSync(p.dirname(t),{recursive:true});fs.copyFileSync(s,t)}}})(p.join(W,'src'),'');
console.log(n,'files');
