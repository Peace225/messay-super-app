const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const actor=id(1),company=id(2),gare=id(3),code=id(4),ticket=id(5);
const payload='MESSAY:BUS:V1:'+code;
function load(file,deps={}){
 const js=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 const m={exports:{}};new Function('module','exports','require',js)(m,m.exports,n=>{if(!Object.hasOwn(deps,n))throw Error('Unexpected import '+n);return deps[n];});return m.exports;
}
const format=load('services/messayBilletQrFormat.ts');
const access={userId:actor,company_id:company,role:'AGENT_EMBARQUEMENT',gare_ids:[gare]};
const body={gareId:gare,qrPayload:payload};
const today=new Date().toISOString().slice(0,10);
const row={id:ticket,passager:'Test',dateDepart:today,statut:'PAYE'};
async function invoke({route='controle',a=access,b=body,enabled=true,rows=[row],error}={}){
 const handlers={},queries=[];
 const db={$queryRaw:async q=>{queries.push(q);if(error)throw error;return rows;}};
 load('routes/messayEmbarquement.routes.ts',{'express':{Router:()=>({post:(p,h)=>{handlers[p]=h;}})},'@prisma/client':{Prisma:{sql:(s,...values)=>({sql:s.join('?'),values})}},'../config/database':{default:db},'../services/messayBilletQrFormat':format});
 const old=process.env.MESSAY_EMBARQUEMENT_ENABLED;
 process.env.MESSAY_EMBARQUEMENT_ENABLED=String(enabled);
 try{return await new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(Error('No route response')),1000);
 const headers={};let status=200;
 const res={setHeader:(k,v)=>{headers[k]=v;},vary:()=>{},status:n=>{status=n;return res;},json:data=>{clearTimeout(timer);resolve({status,data,queries,headers});}};
 handlers['/embarquement/'+route]({messay:a,body:b},res,e=>{clearTimeout(timer);reject(e);});
 });}finally{if(old===undefined)delete process.env.MESSAY_EMBARQUEMENT_ENABLED;else process.env.MESSAY_EMBARQUEMENT_ENABLED=old;}
}
for(const route of ['controle','confirmer']){
 for(const [name,opts,status,expected] of [
 ['disabled',{enabled:false},503,'EMBARQUEMENT_DESACTIVE'],['missing session',{a:null},401,'EMBARQUEMENT_SESSION_INVALIDE'],['invalid actor',{a:{...access,userId:'bad'}},401,'EMBARQUEMENT_SESSION_INVALIDE'],['forbidden role',{a:{...access,role:'AGENT_CAISSE'}},403,'EMBARQUEMENT_ROLE_INTERDIT'],['invalid gare',{b:{...body,gareId:'bad'}},400,'EMBARQUEMENT_GARE_INVALIDE'],['foreign gare',{b:{...body,gareId:id(9)}},403,'EMBARQUEMENT_GARE_INTERDITE'],['demo QR',{b:{...body,qrPayload:'MESSAY:BUS:DEMO:V1:'+code}},400,'EMBARQUEMENT_QR_INVALIDE']]){
 test(route+' '+name,async()=>{const r=await invoke({route,...opts});assert.equal(r.status,status);assert.equal(r.data.code,expected);assert.equal(r.queries.length,0);assert.equal(r.headers['Cache-Control'],'private, no-store');});
 }
}
test('preview uses trusted company and gare, no mutation',async()=>{const r=await invoke({b:{...body,company_id:id(9),userId:id(9)}});assert.equal(r.status,200);assert.equal(r.data.validationPossible,true);assert.deepEqual(r.queries[0].values,[gare,code,company]);assert.match(r.queries[0].sql,/^\s*SELECT/i);assert.doesNotMatch(r.queries[0].sql,/\b(UPDATE|INSERT|DELETE)\b/i);});
for(const rows of [[],[row,row],[{...row,statut:'ANNULE'}]])test('preview unavailable '+JSON.stringify(rows),async()=>{const r=await invoke({rows});assert.equal(r.status,404);});
test('used ticket cannot be validated in preview',async()=>{const r=await invoke({rows:[{...row,statut:'UTILISE'}]});assert.equal(r.data.validationPossible,false);});
test('old departure cannot be validated in preview',async()=>{const r=await invoke({rows:[{...row,dateDepart:'2000-01-01'}]});assert.equal(r.data.validationPossible,false);});
test('confirm uses trusted actor and company',async()=>{const r=await invoke({route:'confirmer',b:{...body,userId:id(9),company_id:id(9)},rows:[{resultat:'EMBARQUEMENT_VALIDE',billet_id:ticket,embarque_le:null}]});assert.equal(r.status,200);assert.equal(r.data.billetId,ticket);assert.deepEqual(r.queries[0].values,[code,company,gare,actor]);assert.match(r.queries[0].sql,/messay_interurbain_valider_embarquement/);});
for(const [rows,status,expected] of [[[],503,'EMBARQUEMENT_REPONSE_INVALIDE'],[[{resultat:'DEJA_UTILISE'}],409,'DEJA_UTILISE'],[[{resultat:'REFUSE'}],409,'EMBARQUEMENT_REFUSE']])test('confirm outcome '+expected,async()=>{const r=await invoke({route:'confirmer',rows});assert.equal(r.status,status);assert.equal(r.data.code,expected);});
test('confirm SQL error hides details',async()=>{const r=await invoke({route:'confirmer',error:Error('SECRET_FAKE')});assert.equal(r.status,503);assert.equal(r.data.code,'EMBARQUEMENT_TEMPORAIREMENT_INDISPONIBLE');assert.doesNotMatch(JSON.stringify(r.data),/SECRET_FAKE/);});
