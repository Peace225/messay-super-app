const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const actor=id(1), ticket=id(2), company=id(3), code=id(4);
const payload='MESSAY:BUS:V1:'+code;
function load(name,deps={}){
 const file=path.join(__dirname,'../src/services',name+'.ts');
 const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 const m={exports:{}};
 new Function('module','exports','require',js)(m,m.exports,n=>{if(!Object.hasOwn(deps,n))throw Error('Unexpected import '+n);return deps[n];});return m.exports;
}
const format=load('messayBilletQrFormat');
function fixture({billet={id:ticket},rows=[]}={}){
 const queries=[], reads=[];
 const db={$queryRaw:async q=>{queries.push(q);return rows;}};
 const deps={'@prisma/client':{Prisma:{sql:(strings,...values)=>({strings:[...strings],values})}},'./messayBilletQrFormat':format,'./messayNouveauxBilletsLecture.service':{lireNouveauBilletEmisParId:async(...args)=>{reads.push(args);return billet;}}};
 const {lireQRCodeBilletPassager:read}=load('messayBilletQrPassager.service',deps);
 const {verifierBilletQrPourCompagnie:scan}=load('messayBilletQrControle.service',deps);
 return {db,queries,reads,read,scan};
}
for(const [a,t] of [['bad',ticket],[actor,'bad']])test('passager refuse identifiant invalide '+a+'/'+t,async()=>{const f=fixture();await assert.rejects(f.read(f.db,a,t),/PARAMETRES_INVALIDES/);assert.equal(f.reads.length,0);assert.equal(f.queries.length,0);});
test('passager lecture proprietaire sans resultat',async()=>{const f=fixture({billet:null});assert.equal(await f.read(f.db,actor,ticket),null);assert.deepEqual(f.reads,[[f.db,actor,ticket]]);assert.equal(f.queries.length,0);});
test('passager relecture sans resultat',async()=>{const f=fixture();assert.equal(await f.read(f.db,actor,ticket),null);assert.equal(f.queries.length,1);});
for(const rows of [[{qr_code:null}],[{qr_code:code},{qr_code:code}]])test('passager refuse QR incoherent '+JSON.stringify(rows),async()=>{const f=fixture({rows});await assert.rejects(f.read(f.db,actor,ticket),/QR_INCOHERENT/);});
test('passager QR invalide',async()=>{const f=fixture({rows:[{qr_code:'bad'}]});await assert.rejects(f.read(f.db,actor,ticket),/QR_CODE_INVALIDE/);});
test('passager QR valide et parametres transmis',async()=>{const f=fixture({rows:[{qr_code:code}]});assert.deepEqual(await f.read(f.db,actor,ticket),{id:ticket,qrPayload:payload});assert.deepEqual(f.queries[0].values,[ticket,actor]);});
const row={id:ticket,companyId:company,affectationId:id(5),passager:'Test',dateDepart:'2026-12-19',statut:'PAYE'};
test('controle compagnie invalide',async()=>{const f=fixture();await assert.rejects(f.scan(f.db,'bad',payload),/COMPAGNIE_INVALIDE/);assert.equal(f.queries.length,0);});
test('controle QR DEMO refuse avant requete',async()=>{const f=fixture();await assert.rejects(f.scan(f.db,company,'MESSAY:BUS:DEMO:V1:'+code),/QR_FORMAT_INVALIDE/);assert.equal(f.queries.length,0);});
test('controle billet absent',async()=>{const f=fixture();assert.equal(await f.scan(f.db,company,payload),null);});
test('controle doublon QR',async()=>{const f=fixture({rows:[row,row]});await assert.rejects(f.scan(f.db,company,payload),/QR_AMBIGU/);});
for(const change of [{companyId:id(9)},{id:'bad'},{affectationId:'bad'},{passager:' '},{dateDepart:'bad'},{statut:'UTILISE'}])test('controle incoherent '+JSON.stringify(change),async()=>{const f=fixture({rows:[{...row,...change}]});await assert.rejects(f.scan(f.db,company,payload),/QR_BILLET_INCOHERENT/);});
test('controle valide sans mutation et parametres transmis',async()=>{const f=fixture({rows:[row]});assert.deepEqual(await f.scan(f.db,company,payload),row);assert.equal(f.queries.length,1);assert.deepEqual(f.queries[0].values,[code,company]);});
