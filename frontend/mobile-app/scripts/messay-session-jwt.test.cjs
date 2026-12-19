const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.env.MESSAY_MOBILE_ROOT || path.resolve(__dirname, '..');
const ts = require(require.resolve('typescript', {paths:[root]}));
const deferred = () => { let resolve, reject; const promise = new Promise((a,b)=>{resolve=a;reject=b}); return {promise,resolve,reject}; };
function setup(){
 const storage = new Map(); let gate; let state; let request, response; const refreshes=[], retries=[];
 const store = {getState:()=>state};
 const client = async config => { retries.push(request(config)); return {data:'ok'}; };
 client.interceptors={request:{use(fn){request=fn}},response:{use(_,fn){response=fn}}};
 const axios={create:()=>client,isAxiosError:e=>e?.isAxiosError===true,post(){const d=deferred();refreshes.push(d);return d.promise}};
 const mocks={zustand:{create:()=>{}},'@react-native-async-storage/async-storage':{async multiSet(entries){if(gate){const g=gate;gate=null;await g.promise;}for(const [k,v] of entries)storage.set(k,v)},async setItem(k,v){storage.set(k,v)},async multiRemove(keys){keys.forEach(k=>storage.delete(k))},async multiGet(keys){return keys.map(k=>[k,storage.get(k)??null])}},'../services/tricycleBackgroundGps':{stopTricycleBackgroundGps:async()=>{}},'../services/pushDeviceApi':{revokePushDeviceOnLogout:async()=>{}},axios,'../store/authStore':{useAuthStore:store}};
 mocks.zustand.create=init=>{state=init(p=>{state={...state,...p}},()=>state);return store};
 function load(file){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,{exports,require:n=>{if(!(n in mocks))throw Error(n);return mocks[n]},URL,console,__DEV__:false,process:{env:{EXPO_PUBLIC_API_URL:'https://messay-api-staging.onrender.com/api',EXPO_PUBLIC_MESSAY_TARGET_ENV:'staging'}}});return exports;}
 load('src/store/authStore.ts');load('src/services/api.ts');
 const login=(id='a')=>state.setSession({user:{id,nom:'Test',telephone:'000',role:'USER',isVerified:true},accessToken:'access-'+id,refreshToken:'refresh-'+id});
 const config=()=>request({url:'/courses',headers:{}});
 const fail=(c,status=401)=>response({isAxiosError:true,config:c,response:{status}});
 return {login,config,fail,refreshes,retries,storage,get:()=>state,block:()=>{gate=deferred();return gate}};
}
const rotated={data:{accessToken:'new-access',refreshToken:'new-refresh'}};
test('JWT-01 rotation conserve epoch et rejoue avec nouveau token',async()=>{const s=setup();await s.login();const epoch=s.get().sessionEpoch;const p=s.fail(s.config());s.refreshes[0].resolve(rotated);await p;assert.equal(s.get().sessionEpoch,epoch);assert.equal(s.retries[0].headers.Authorization,'Bearer new-access')});
test('JWT-02 deux 401 partagent un refresh',async()=>{const s=setup();await s.login();const a=s.fail(s.config()),b=s.fail(s.config());assert.equal(s.refreshes.length,1);s.refreshes[0].resolve(rotated);await Promise.all([a,b]);assert.equal(s.retries.length,2)});
for(const mode of ['logout','same','other'])test('JWT session obsolete: '+mode,async()=>{const s=setup();await s.login();const p=s.fail(s.config());const rejected=assert.rejects(p);await s.get().logout();if(mode!=='logout')await s.login(mode==='same'?'a':'b');s.refreshes[0].resolve(rotated);await rejected;assert.equal(s.retries.length,0);assert.notEqual(s.get().accessToken,'new-access')});
test('JWT panne reseau conserve session',async()=>{const s=setup();await s.login();const p=s.fail(s.config());const rejected=assert.rejects(p);s.refreshes[0].reject({isAxiosError:true});await rejected;assert.equal(s.get().isAuthenticated,true)});
test('JWT refus refresh deconnecte',async()=>{const s=setup();await s.login();const p=s.fail(s.config());const rejected=assert.rejects(p);s.refreshes[0].reject({isAxiosError:true,response:{status:401}});await rejected;assert.equal(s.get().isAuthenticated,false);assert.equal(s.storage.size,0)});
test('JWT logout pendant ecriture: stockage final vide',async()=>{const s=setup();await s.login();const g=s.block();const p=s.get().setTokens('new','refresh-new');await Promise.resolve();const logout=s.get().logout();g.resolve();await Promise.all([p,logout]);assert.equal(s.storage.size,0);assert.equal(s.get().isAuthenticated,false)});
test('JWT logout invalide immediatement meme si stockage bloque',async()=>{const s=setup();await s.login();const g=s.block();const p=s.get().setTokens('new','refresh-new');await Promise.resolve();const logout=s.get().logout();try{assert.equal(s.get().isAuthenticated,false)}finally{g.resolve();await Promise.allSettled([p,logout])}});
