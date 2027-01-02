// Before the server: nothing leaves this machine. fetch to an outside address goes to the stand-in (/__ext/<host>/...), every other socket is refused. Both are written to state/out.log.
const net=require('net'),fs=require('fs');const LOCAL=new Set(['127.0.0.1','localhost','::1']);
const log=(x)=>{try{fs.appendFileSync(process.env.RP+'/state/out.log',new Date().toISOString()+' '+x+'\n')}catch{}};
const oc=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...a){let o=a[0];if(Array.isArray(o))o=o[0];const h=(o&&typeof o==='object')?(o.path?'127.0.0.1':(o.host||'127.0.0.1')):(typeof a[1]==='string'?a[1]:'127.0.0.1');
 if(!LOCAL.has(h)){log('REFUSED '+h);const e=Object.assign(new Error('rig: no way out to '+h),{code:'ECONNREFUSED'});process.nextTick(()=>this.destroy(e));return this}return oc.apply(this,a)};
const of=globalThis.fetch;
globalThis.fetch=async function(u,i){const url=typeof u==='string'?u:(u.url||String(u));const x=new URL(url);if(LOCAL.has(x.hostname))return of(u,i);
 let body=i?.body;if(!body&&typeof u==='object'&&u.text&&u.method&&u.method!=='GET')body=await u.clone().text();
 log('OUTSIDE '+(i?.method||u.method||'GET')+' '+x.hostname+x.pathname);
 return of('http://127.0.0.1:'+process.env.RP_SUP+'/__ext/'+x.hostname+x.pathname+x.search,{method:i?.method||u.method||'GET',headers:{'content-type':'application/json'},body:typeof body==='string'?body:undefined,signal:i?.signal})};
// The database engine is loaded with RTLD_DEEPBIND, which would give it the real clock: without that flag it follows the rig's.
const dl=process.dlopen;const DEEP=require('os').constants.dlopen.RTLD_DEEPBIND||8;process.dlopen=function(m,f,fl){return fl===undefined?dl.call(process,m,f):dl.call(process,m,f,fl&~DEEP)};
// The server's own timers follow the rig's clock: when it jumps forward, each timer that came due in between runs once, as after a pause.
const {CronJob}=require(process.env.RP_W+'/node_modules/cron');const jobs=new Set();const st=CronJob.prototype.start;
CronJob.prototype.start=function(){jobs.add(this);const r=st.call(this);try{this.__due=this.cronTime.sendAt().toMillis()}catch{this.__due=Infinity}return r};
const drift=()=>Date.now()-Number(process.hrtime.bigint()/1000000n);let was=drift();
setInterval(()=>{const d=drift();if(Math.abs(d-was)<3000)return;const fwd=d>was;was=d;let n=[];for(const j of jobs){if(!j._isActive)continue;const due=fwd&&j.__due<=Date.now();clearTimeout(j._timeout);j._isActive=false;j.start();if(due){n.push(j.name||j.cronTime.source);Promise.resolve(j.fireOnTick()).catch(()=>{})}}
 try{fs.appendFileSync(process.env.RP+'/state/timers.log',new Date().toISOString()+' ran '+n.length+': '+n.join(', ')+'\n')}catch{}},400).unref();
