const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const code = ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname,'../src/hooks/useConducteurRoadRoute.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const pickup={latitude:5.389,longitude:-3.984}, target={latitude:5.352,longitude:-3.970}, origin={latitude:5.38,longitude:-3.98};
const course={id:'course-1',conducteurId:'driver-1',statut:'ACCEPTEE',departLatitude:pickup.latitude,departLongitude:pickup.longitude,destinationLatitude:target.latitude,destinationLongitude:target.longitude};
function setup(){
 let now=100000, cursor=0, slots=[], effects=[], timers=new Set(), calls=[], listeners=new Set();
 let session={isAuthenticated:true,accessToken:'test',user:{id:'user-1',role:'CONDUCTEUR'}};
 const app={currentState:'active',addEventListener(_,fn){listeners.add(fn);return {remove(){listeners.delete(fn)}}}};
 const react={useRef(v){const i=cursor++;return slots[i]??(slots[i]={current:v})},useState(v){const i=cursor++;if(!(i in slots))slots[i]=v;return [slots[i],n=>{slots[i]=typeof n==='function'?n(slots[i]):n}]},useEffect(fn,deps){const i=cursor++;const old=slots[i];if(!old||deps.some((d,j)=>!Object.is(d,old.deps[j]))){effects.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:fn()}})}}};
 const auth=fn=>fn(session);auth.getState=()=>session;
 const exports={};let fail=false, pending=false, resolve;
 const route={coordinates:[origin,pickup],distanceMeters:1000,durationSeconds:120};
 const modules={react,'react-native':{AppState:app},'../store/authStore':{useAuthStore:auth},'../services/roadRouteService':{isRoadCoordinate:p=>!!p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180,roadRouteService:{async getRoute(o,d,signal){calls.push({o,d,signal});if(fail)throw Error('offline');if(pending)return new Promise(r=>{resolve=r});return route}}}};
 vm.runInNewContext(code,{exports,require:n=>{assert.ok(n in modules,n);return modules[n]},process:{env:{EXPO_PUBLIC_MESSAY_TARGET_ENV:'staging'}},Date:{now:()=>now},AbortController,setInterval:fn=>{timers.add(fn);return fn},clearInterval:fn=>timers.delete(fn)});
 const flush=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve()};
 let args=[course,origin,'driver-1'];
 function render(...next){if(next.length)args=next;cursor=0;const result=exports.useConducteurRoadRoute(...args);const jobs=effects;effects=[];jobs.forEach(f=>f());return result}
 return {calls,route,render,flush,async advance(ms){now+=ms;for(const f of [...timers])f();await flush();return render()},background(){app.currentState='background';listeners.forEach(f=>f('background'))},logout(){session={isAuthenticated:false,user:null,accessToken:null}},fail(){fail=true},hold(){pending=true},release(){resolve(route)},dispose(){slots.forEach(s=>s?.cleanup?.())}};
}
test('pickup puis destination',async()=>{const s=setup();s.render();await s.flush();assert.equal(s.calls[0].d.latitude,pickup.latitude);s.render({...course,statut:'EN_COURS'},origin,'driver-1');await s.advance(30000);assert.equal(s.calls[1].d.latitude,target.latitude);s.dispose()});
test('conducteur different et GPS absent',()=>{const s=setup();s.render(course,origin,'other');s.render(course,null,'driver-1');assert.equal(s.calls.length,0);s.dispose()});
test('intervalle et mouvement minimal',async()=>{const s=setup();s.render();await s.flush();s.render(course,{...origin,latitude:5.3815},'driver-1');await s.advance(29999);assert.equal(s.calls.length,1);await s.advance(1);assert.equal(s.calls.length,2);await s.advance(30000);assert.equal(s.calls.length,2);s.dispose()});
test('arrivee supprime le trace sans attendre 30 secondes',async()=>{const s=setup();s.render();await s.flush();assert.ok(s.render().route);s.render(course,pickup,'driver-1');const result=await s.advance(5000);assert.equal(result.route,null);assert.equal(s.calls.length,1);s.dispose()});
test('arriere plan annule et masque',async()=>{const s=setup();s.hold();s.render();s.background();assert.equal(s.render().route,null);assert.equal(s.calls[0].signal.aborted,true);s.release();await s.advance(30000);assert.equal(s.calls.length,1);s.dispose()});
test('course terminee ignore reponse tardive',async()=>{const s=setup();s.hold();s.render();s.render({...course,statut:'TERMINEE'},origin,'driver-1');assert.equal(s.calls[0].signal.aborted,true);s.release();await s.flush();assert.equal(s.render().route,null);s.dispose()});
test('deconnexion masque le trace',async()=>{const s=setup();s.render();await s.flush();s.logout();assert.equal(s.render().route,null);s.dispose()});
test('erreur reseau sans trace fictif',async()=>{const s=setup();s.fail();s.render();await s.flush();const r=s.render();assert.equal(r.route,null);assert.ok(r.error);s.dispose()});
