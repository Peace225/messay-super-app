const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const actor=id(1), departure=id(2), request=id(3), hold=id(4), ticket=id(5);
const reservation={affectation_id:departure,request_id:request};
const billet={reservation_id:hold,passenger_name:' Test ',passenger_phone:'+2250700000000'};
const holdRow={reservation_id:hold,expire_le:new Date(),statut:'EN_ATTENTE'};
const ticketRow={billet_id:ticket,qr_payload:'MESSAY:BUS:DEMO:V1:'+ticket,montant_indicatif_xof:5000,statut:'TEST'};
const js=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/routes/messayDemoLocal.routes.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
async function invoke({method='post',route='reservations',body=reservation,query={},user={id:actor,role:'USER'},env={},rows=[],neon=true}={}){
 const routes={},queries=[];const next=(_q,_s,n)=>n();
 const deps={express:{Router:()=>Object.fromEntries(['get','post'].map(m=>[m,(p,...h)=>{routes[m+p]=h;}]))},'express-rate-limit':{rateLimit:()=>next},'@prisma/client':{Prisma:{sql:(s,...values)=>({sql:s.join('?'),values})}},'../config/database':{default:{$queryRaw:async q=>{queries.push(q);const r=rows[queries.length-1];if(r instanceof Error)throw r;assert.ok(r!==undefined,'Unexpected SQL');return r;}}},'../config/messayStaging.guard':{isMessayStagingNeon:()=>neon},'../middleware/auth':{authenticate:(q,s,n)=>q.user?n():s.status(401).json({}),authorize:role=>(q,s,n)=>q.user?.role===role?n():s.status(403).json({})}};
 const settings={NODE_ENV:'production',MESSAY_DEPLOY_ENV:'staging',RENDER:'true',MESSAY_DEMO_ENABLED:'true',MESSAY_DEMO_WRITES_ENABLED:'true',MESSAY_DEMO_REMOTE_TEST_ENABLED:'true',MESSAY_DEMO_TEST_USER_IDS:actor,MESSAY_STAGING_PERSISTENT_ACCESS_ENABLED:'false',MESSAY_LOCAL_HTTP_TEST:'false',...env};
 const old=Object.fromEntries(Object.keys(settings).map(k=>[k,process.env[k]]));Object.assign(process.env,settings);
 try{const m={exports:{}};new Function('module','exports','require',js)(m,m.exports,n=>{assert.ok(Object.hasOwn(deps,n),n);return deps[n];});
 let status=200;const headers={};let result;const res={status:n=>{status=n;return res;},setHeader:(k,v)=>{headers[k]=v;},vary:()=>{},json:data=>{result={status,data,queries,headers};return res;}};
 const handlers=routes[method+'/mobile/demo/'+route];const req={user,body,query};let i=0;const run=async()=>{if(i>=handlers.length)throw Error('No response');await handlers[i++](req,res,run);};
 // Middleware may call next without returning its promise.
 let pending;const step=()=>{const h=handlers[i++];if(!h)throw Error('No response');const p=h(req,res,step);if(p&&typeof p.then==='function')pending=p;return p;};step();await pending;assert.ok(result);return result;
 }finally{for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
}
for(const route of ['reservations','billets'])for(const [name,opts,status] of [['disabled',{env:{MESSAY_DEMO_ENABLED:'false'}},404],['production',{env:{MESSAY_DEPLOY_ENV:'production'}},404],['wrong database',{neon:false},404],['anonymous',{user:null},401],['role',{user:{id:actor,role:'ADMIN'}},403],['writes disabled',{env:{MESSAY_DEMO_WRITES_ENABLED:'false'}},503],['remote disabled',{env:{MESSAY_DEMO_REMOTE_TEST_ENABLED:'false'}},503],['foreign user',{user:{id:id(9),role:'USER'}},503]])test(route+' '+name,async()=>{const r=await invoke({route,...opts});assert.equal(r.status,status);assert.equal(r.queries.length,0);});
for(const body of [{...reservation,actor_user_id:id(9)},{...reservation,request_id:'bad'},null])test('invalid reservation '+JSON.stringify(body),async()=>{const r=await invoke({body});assert.equal(r.status,400);assert.equal(r.queries.length,0);});
test('non DEMO departure',async()=>{const r=await invoke({rows:[[{is_demo:false}]]});assert.equal(r.status,409);assert.equal(r.queries.length,1);});
test('reservation SQL rejection',async()=>{const r=await invoke({rows:[[{is_demo:true}],Error('full')]});assert.equal(r.status,409);});
test('reservation trusted actor and price',async()=>{const r=await invoke({rows:[[{is_demo:true}],[holdRow],[{montant_xof:5000}]]});assert.equal(r.status,201);assert.deepEqual(r.queries[1].values,[departure,actor,request]);assert.equal(r.data.montant_indicatif_xof,5000);assert.equal(r.data.paiement_actif,false);assert.equal(r.data.billet_emis,false);});
test('invalid reserved tariff',async()=>{const r=await invoke({rows:[[{is_demo:true}],[holdRow],[{montant_xof:-1}]]});assert.equal(r.status,503);});
for(const body of [{...billet,amount:0},{...billet,passenger_phone:'bad'},{...billet,reservation_id:'bad'}])test('invalid ticket '+JSON.stringify(body),async()=>{const r=await invoke({route:'billets',body});assert.equal(r.status,400);assert.equal(r.queries.length,0);});
test('ticket SQL rejection',async()=>{const r=await invoke({route:'billets',body:billet,rows:[Error('expired or foreign')]});assert.equal(r.status,409);});
test('ticket DEMO only, trusted actor',async()=>{const r=await invoke({route:'billets',body:billet,rows:[[ticketRow]]});assert.equal(r.status,201);assert.deepEqual(r.queries[0].values,[hold,actor,'Test',billet.passenger_phone]);assert.match(r.queries[0].sql,/messay_demo\.finaliser_billet_test/);assert.equal(r.data.montant_paye_xof,0);assert.equal(r.data.valable_pour_voyager,false);assert.equal(r.data.paiement_simule,true);});
test('reject LIVE QR',async()=>{const r=await invoke({route:'billets',body:billet,rows:[[{...ticketRow,qr_payload:'MESSAY:BUS:V1:'+ticket}]]});assert.equal(r.status,503);});
test('list scoped to actor',async()=>{const r=await invoke({method:'get',route:'billets',rows:[[]]});assert.equal(r.status,200);assert.deepEqual(r.queries[0].values,[actor]);assert.match(r.queries[0].sql,/WHERE actor_user_id/);});
