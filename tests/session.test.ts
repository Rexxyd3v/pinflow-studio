import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject, saveSession, startSession} from '../src/app/session.ts';
import {rememberBench, partCount, recoveryBench} from '../src/circuit/bench.ts';
import {cppWorkspace} from '../src/editor/cppImport.ts';
import {carExample} from '../src/robotics/car.ts';

function memory(t: import('node:test').TestContext) {
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const values=new Map<string,string>();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:(key:string)=>values.get(key)??null,
    setItem:(key:string,value:string)=>values.set(key,value),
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
