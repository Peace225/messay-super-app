'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '../src/config/messayTricycleAccess.ts');
const source = fs.readFileSync(file, 'utf8');
let code;
try {
  const ts = require('typescript');
  code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022
  }}).outputText;
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
  // Native TypeScript on Node 24, only for this pure policy module.
  const { stripTypeScriptTypes } = require('node:module');
  code = stripTypeScriptTypes(source).replace(/\bexport function /g, 'function ')
    .replace(/\bexport async function /g, 'async function ') +
    '\nObject.assign(exports, {multiTricycle,multiDriverIds,multiPassengerWhere,multiCourseWhere,stagingPassengerWhere,multiActorAllowed});';
}

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const [a,b,c,d,e,f,g,h,i,j] = Array.from({length:10}, (_, n) => id(n+1));
const env = {
  MESSAY_DEPLOY_ENV: 'staging',
  MESSAY_STAGING_TRICYCLE_MULTI_TESTERS_ENABLED: 'true',
  MESSAY_STAGING_PERSISTENT_ACCESS_ENABLED: 'true',
  MESSAY_DEMO_ENABLED: 'true',
  MESSAY_STAGING_TEST_USER_IDS: [c,d,e,f].join(','),
  MESSAY_STAGING_TRICYCLE_DRIVER_USER_IDS: [d,e,g].join(','),
};
function policy(overrides={}) {
  const m = {exports:{}};
  new Function('module','exports','process',code)(m,m.exports,{env:{...env,...overrides}});
  return m.exports;
}

const now = Date.now();
const active = { grantedAt: new Date(now-60000), expiresAt: new Date(now+60000), revokedAt:null };
const users = new Map([
  [a,{role:'USER', grant:active}], [b,{role:'USER',grant:active}],
  [c,{role:'USER',grant:null}], [d,{role:'CONDUCTEUR',verified:true,grant:null}],
  [e,{role:'CONDUCTEUR',verified:false,grant:null}], [f,{role:'USER',grant:{...active,revokedAt:new Date()}}],
  [g,{role:'CONDUCTEUR',verified:true,grant:null}], [h,{role:'USER',blocked:true,grant:active}],
  [i,{role:'USER',grant:{...active,expiresAt:new Date(now-1000)}}],
  [j,{role:'USER',grant:null}],
]);
const db = {
  user:{findFirst:async ({where:w})=>{
    const u=users.get(w.id);
    if (!u || u.role!==w.role || Boolean(u.blocked)!==w.isBlocked) return null;
    const [persistent, legacy] = w.OR;
    const grant = persistent.stagingTesterAccess.is;
    return (u.grant ? u.grant.revokedAt===grant.revokedAt &&
      u.grant.grantedAt<=grant.grantedAt.lte && u.grant.expiresAt>grant.expiresAt.gt :
      legacy.stagingTesterAccess.is===null && legacy.id.in.includes(w.id)) ? {id:w.id}:null;
  }},
  conducteur:{findFirst:async ({where:w})=>{
    const u=users.get(w.userId);
    return u?.role===w.user.role && u.verified===w.isVerified &&
      Boolean(u.blocked)===w.user.isBlocked && u.grant===null ? {id:w.userId}:null;
  }},
};
test('deux passagers invités indépendants et ancien testeur explicite',async()=>{
  const p=policy();
  for(const u of [a,b,c]) assert.equal(await p.multiActorAllowed(db,u,'USER'),true);
});
test('révocation prioritaire, expiration, blocage et absence de grant',async()=>{
  const p=policy();
  for(const u of [f,h,i,j]) assert.equal(await p.multiActorAllowed(db,u,'USER'),false);
});
test('conducteur vérifié, inscrit dans les deux listes; rôle strict',async()=>{
  const p=policy();
  assert.deepEqual(p.multiDriverIds(),[d,e]);
  assert.equal(await p.multiActorAllowed(db,d,'CONDUCTEUR'),true);
  for(const u of [a,e,g]) assert.equal(await p.multiActorAllowed(db,u,'CONDUCTEUR'),false);
  assert.equal(await p.multiActorAllowed(db,d,'ADMIN'),false);
  assert.equal(await p.multiActorAllowed(db,d,'USER'),false);
});
test('mode opt-in staging et dépendances obligatoires',async()=>{
  for(const override of [{MESSAY_DEPLOY_ENV:'production'},{MESSAY_STAGING_TRICYCLE_MULTI_TESTERS_ENABLED:'false'},
    {MESSAY_DEMO_ENABLED:'false'},{MESSAY_STAGING_PERSISTENT_ACCESS_ENABLED:'false'}]){
    const p=policy(override);
    assert.deepEqual(p.multiDriverIds(),[]);
    assert.equal(await p.multiActorAllowed(db,a,'USER'),false);
  }
});
test('filtre course: marqueur + droits du passager, sans ID fixe',()=>{
  const p=policy();
  const w=p.multiCourseWhere();
  assert.equal(w.departAdresse.startsWith,'MESSAY-STAGING-TRICYCLE-TEST:');
  assert.equal(w.user.is.role,'USER');
  assert.equal(w.user.is.isBlocked,false);
  assert.equal(w.user.is.OR[1].stagingTesterAccess.is,null);
  assert.equal(w.userId,undefined);
});
test('mode historique conservé et conducteur historique de secours',()=>{
  const p=policy({MESSAY_STAGING_TRICYCLE_DRIVER_USER_IDS:undefined,MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID:d});
  assert.deepEqual(p.multiDriverIds(),[d]);
  const legacy=policy({MESSAY_STAGING_TRICYCLE_MULTI_TESTERS_ENABLED:'false',MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID:a});
  assert.equal(legacy.multiTricycle(),false);
  assert.equal(legacy.stagingPassengerWhere().userId,a);
});
test('panne base: aucun droit accordé',async()=>{
  const p=policy();
  await assert.rejects(p.multiActorAllowed({user:{findFirst:async()=>{throw Error('DB');}}},a,'USER'));
});
