const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
function load(name){const file=path.join(__dirname,'../src/services',name+'.ts');const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;const m={exports:{}};new Function('module','exports','require',code)(m,m.exports,()=>{throw Error('Unexpected dependency')});return m.exports;}
const {billetQrPayload,lireBilletQrPayload}=load('messayBilletQrFormat');
const {examinerPaiementInterurbain:decide}=load('messayInterurbainPaymentPolicy');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const now=Date.parse('2026-12-19T12:00:00Z');
const expiry='2026-12-19T12:10:00Z';
function fixture(){return {intent:{id:id(1),companyId:id(2),affectationId:id(3),holdId:id(4),actorUserId:id(5),requestId:id(6),amountXof:5000,providerReference:'test-ref',checkoutState:'READY',financialStatus:'PENDING',issuanceStatus:'NOT_ISSUED',holdExpiresAt:expiry},hold:{id:id(4),companyId:id(2),affectationId:id(3),actorUserId:id(5),requestId:id(6),status:'EN_ATTENTE',expiresAt:expiry},departure:{id:id(3),companyId:id(2),status:'PROGRAMME',departsAt:'2026-12-19T13:00:00Z'},provider:{reference:'test-ref',environment:'live',currency:'XOF',amount:5000,status:'completed',metadata:{order_id:id(1),company_id:id(2)}}};}
test('QR LIVE round trip',()=>assert.equal(lireBilletQrPayload(billetQrPayload(id(1))),id(1)));
test('QR normalise uppercase',()=>assert.equal(lireBilletQrPayload(billetQrPayload('AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA')),'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'));
for(const value of ['MESSAY:BUS:DEMO:V1:'+id(1),id(1),'MESSAY:BUS:V1:bad','MESSAY:BUS:V1:'+id(1)+'x',null])test('QR refuse '+value,()=>assert.throws(()=>lireBilletQrPayload(value)));
test('QR refuse invalid raw',()=>assert.throws(()=>billetQrPayload('bad')));
const cases=[['valid',()=>{},'CANDIDAT_TRANSACTION'],['pending',s=>s.provider.status='pending','ATTENDRE'],['processing',s=>s.provider.status='processing','ATTENDRE'],['refunded',s=>s.provider.status='refunded','RAPPROCHER'],['wrong amount',s=>s.provider.amount=1,'RAPPROCHER'],['wrong currency',s=>s.provider.currency='USD','RAPPROCHER'],['demo',s=>s.provider.environment='test','RAPPROCHER'],['wrong reference',s=>s.provider.reference='other','RAPPROCHER'],['wrong metadata',s=>s.provider.metadata.company_id=id(9),'RAPPROCHER'],['wrong owner',s=>s.hold.actorUserId=id(9),'RAPPROCHER'],['wrong company',s=>s.hold.companyId=id(9),'RAPPROCHER'],['wrong departure',s=>s.departure.id=id(9),'RAPPROCHER'],['expired',s=>s.hold.expiresAt=s.intent.holdExpiresAt='2026-12-19T11:59:00Z','RAPPROCHER'],['cancelled hold',s=>s.hold.status='ANNULEE','RAPPROCHER'],['closed departure',s=>s.departure.status='ANNULE','RAPPROCHER'],['checkout not ready',s=>s.intent.checkoutState='NEW','RAPPROCHER'],['already issued',s=>Object.assign(s.intent,{financialStatus:'SUCCEEDED',issuanceStatus:'ISSUED',ticketId:id(7)}),'DEJA_TRAITE'],['issued without ticket',s=>Object.assign(s.intent,{financialStatus:'SUCCEEDED',issuanceStatus:'ISSUED'}),'RAPPROCHER']];
for(const [name,mutate,expected] of cases)test('payment '+name,()=>{const s=fixture();mutate(s);assert.equal(decide(s,now).action,expected);});
