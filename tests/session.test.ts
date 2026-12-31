import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject, saveSession, startSession,previousSession} from '../src/app/session.ts';
import {prepareSession} from '../src/app/session.ts';

test('unavailable archive warns before edits replace the local fallback',async t=>{
  const values=memory(t);
  saveSession({...blankProject(),name:'Fallback'},false);
  values.set('pinflow.session.archive','3');
  await prepareSession();
  const recovered=startSession();
  values.delete('pinflow.session.archive');
  await prepareSession();
  assert.equal(recovered.project.name,'Fallback');
  assert.equal(recovered.dirty,true);
  assert.match(recovered.warning!,/archived/i);
  assert.equal(startSession().warning,undefined);
});
import {rememberBench, partCount, recoveryBench} from '../src/circuit/bench.ts';
import {cppWorkspace} from '../src/editor/cppImport.ts';
import {carExample} from '../src/robotics/car.ts';
import {unpackSession,packSession} from '../src/app/packSession.ts';
test('large snapshots round trip Unicode and small snapshots stay compatible',()=>{
  const json=JSON.stringify({code:'// µs °C '.repeat(310000)});
  const packed=packSession(json);
  assert.ok(packed.length<json.length);
  assert.equal(unpackSession(packed),json);
  assert.equal(packSession('{}'),'{}');
  assert.throws(()=>unpackSession('pfz1:*'));
  const corrupted=Buffer.from(packed.slice(5),'base64');
  corrupted[corrupted.length-1]^=1;
  assert.throws(()=>unpackSession('pfz1:'+corrupted.toString('base64')),/Damaged autosave/);
});

function memory(t: import('node:test').TestContext) {
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const values=new Map<string,string>();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:(key:string)=>values.get(key)??null,
    setItem:(key:string,value:string)=>values.set(key,value),
    removeItem:(key:string)=>values.delete(key),
  }});
  t.after(()=>{
    if(previous) Object.defineProperty(globalThis,'localStorage',previous);
    else Reflect.deleteProperty(globalThis,'localStorage');
  });
  return values;
}

test('a new session is empty even if an older app left a car layout behind',t=>{
  memory(t);
  const {circuit}=carExample('carTwo');
  rememberBench(circuit);
  const {project}=startSession();
  assert.equal(project.name,'Untitled');
  assert.equal(partCount(project.circuit),0);
  assert.equal(project.circuit.wires.length,0);
  assert.equal(partCount(recoveryBench()!),partCount(circuit));
});

test('restart preserves car wiring, prior blocks, code draft and second board sketch together',t=>{
  memory(t);
  const {circuit,code,name}=carExample('carTwo');
  const project={...blankProject(),name,circuit,activePart:'uno',workspace:cppWorkspace(code),
    code:code+'\n// Work in progress',view:'code' as const,
    sketches:{nano:{code:'void loop() {}',workspace:blankProject('nano').workspace}}};
  saveSession(project,true);
  const restored=startSession();
  assert.equal(restored.warning,undefined);
  assert.equal(restored.dirty,true);
  for(const key of ['name','view','circuit','code','workspace','activePart','sketches'] as const)
    assert.deepEqual(restored.project[key],JSON.parse(JSON.stringify(project[key])));
  saveSession(blankProject('nano'),false);
  assert.equal(startSession().project.board,'nano');
  assert.equal(partCount(startSession().project.circuit),0);
});

test('invalid autosave is kept intact and never paired with unrelated wiring',t=>{
  const values=memory(t);
  saveSession(blankProject(),false);
  const key=[...values.keys()][0];
  values.set(key,'{broken');
  const restored=startSession();
  assert.ok(restored.warning);
  assert.equal(partCount(restored.project.circuit),0);
  assert.equal(values.get(key),'{broken');
});

test('Invalid wheel links cannot replace either recoverable snapshot',t=>{
  memory(t);
  const {circuit}=carExample('carTwo');
  const good={...blankProject(),name:'Rover',circuit};
  saveSession(good,true);
  rememberBench(circuit);
  const broken=structuredClone(good);
  broken.circuit.parts.wheel.x+=200;
  assert.throws(()=>saveSession(broken,true),/invalid circuit layout/);
  rememberBench(broken.circuit);
  assert.equal(startSession().project.circuit.parts.wheel.x,circuit.parts.wheel.x);
  assert.equal(recoveryBench()!.parts.wheel.x,circuit.parts.wheel.x);
});

test('Closing, changing tabs and a malformed latest autosave retain the previous version',t=>{
  const values=memory(t);
  const one={...blankProject(),name:'Rover',code:'void setup() {}'};
  saveSession(one,true);
  const key=[...values.keys()][0];
  const two={...one,code:'void setup() { delay(10); }'};
  saveSession(two,true);
  saveSession({...two,view:'blocks',metadata:{...two.metadata,updatedAt:new Date().toISOString()}},false);
  assert.equal(previousSession()?.project.code,one.code);
  values.set(key,'{broken');
  const restored=startSession();
  assert.ok(restored.warning);
  assert.ok(restored.dirty);
  assert.equal(restored.project.code,one.code);
});

test('A missing main record still recovers the previous circuit, blocks and sketch',t=>{
  const values=memory(t);
  const project={...blankProject(),name:'Rover',code:'void loop(){}'};
  saveSession(project,true);
  saveSession({...project,name:'Edited'},true);
  values.delete('pinflow.session.1');
  const restored=startSession();
  assert.equal(restored.dirty,true);
  assert.match(restored.warning!,/missing/);
  assert.deepEqual(restored.project.workspace,project.workspace);
  assert.deepEqual(restored.project.circuit,project.circuit);
  assert.equal(restored.project.code,project.code);
});

test('A full storage quota cannot discard the only good copy when retry fails',t=>{
  const values=memory(t);
  const one={...blankProject(),name:'First'};
  saveSession(one,true);
  const key=[...values.keys()][0];
  saveSession({...one,name:'Second'},true);
  values.set(key,'{broken');
  localStorage.setItem=(id,json)=>{
    if(id===key)throw new DOMException('Storage full','QuotaExceededError');
    values.set(id,json);
  };
  assert.throws(()=>saveSession({...one,name:'Third'},true),/Storage full/);
  assert.equal(startSession().project.name,'First');
});
