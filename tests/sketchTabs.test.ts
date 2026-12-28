import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProject,serializeProject} from '../src/app/projects.ts';
import {blankSketch,boardFor,defaultKey,firstController,hasSketch,tabKeys,tabLabel} from '../src/editor/sketchTabs.ts';
import {supportedBoards} from '../src/boards/boards.ts';
import {emptyBench} from '../src/circuit/bench.ts';
import {replacementController} from '../src/editor/sketchTabs.ts';

test('removed board focuses another instance before the peer without losing offline tabs',()=>{
  const before=emptyBench();
  for(const k of ['led','nano','espDev','uno','uno2'])before.parts[k]={x:0,z:0};
  const after=structuredClone(before);
  delete after.parts.uno;
  assert.equal(replacementController(before,after,'uno','espDev'),'uno2');
  after.parts.uno2.hidden=true;
  assert.equal(replacementController(before,after,'uno','espDev'),'espDev');
  assert.equal(replacementController(before,after,'uno'),'nano');
  assert.equal(replacementController(after,after,'uno'),undefined);
  assert.equal(replacementController(before,emptyBench(),'uno'),undefined);
});

test('First controller selects its own sketch target even if a breadboard is already on the mat',()=>{
  const before=emptyBench();
  before.parts.halfboard={x:0,z:0};
  for(const board of supportedBoards){
    const key=defaultKey(board);
    const placed=structuredClone(before);
    placed.parts[key]={x:100,z:0};
    assert.deepEqual(firstController(before,placed),{board,key});
    assert.equal(firstController(placed,placed),undefined);
    const pair=structuredClone(placed);
    pair.parts.nano2={x:160,z:0};
    assert.equal(firstController(placed,pair),undefined);
    assert.equal(firstController(before,pair),undefined);
  }
});

test('An Uno sketch with only LED_BUILTIN needs firmware even without external wires',()=>{
  assert.equal(hasSketch(blankSketch),false);
  assert.equal(hasSketch('#include <Arduino.h>\n// new project\n'+blankSketch),false);
  assert.equal(hasSketch('void setup(){pinMode(LED_BUILTIN,OUTPUT);} void loop(){digitalWrite(LED_BUILTIN,HIGH);}'),true);
});

test('tabs distinguish controller instances and skip breadboards, hidden parts and sensors',()=>{
  const layout=emptyBench();
  for(const key of ['uno','uno2','espDev','nodeMcu2','breadboard','led'])layout.parts[key]={x:0,z:0};
  const keys=tabKeys(layout,'uno2',['uno','nano']);
  assert.deepEqual(new Set(keys),new Set(['uno','uno2','espDev','nodeMcu2','nano']));
  assert.equal(boardFor('nodeMcu2'),'nodemcu');
  assert.equal(boardFor('espDev12'),'esp32');
  assert.equal(boardFor('uno1'),undefined);
  assert.notEqual(tabLabel('uno'),tabLabel('uno2'));
  assert.deepEqual(tabKeys(layout,'uno',['uno2','nano']),keys);
});
test('sketch tabs retain independent blocks and draft text without overwriting the active board',()=>{
  const project=parseProject(readFileSync(new URL('../examples/hybrid-uno-esp32.pinflow.json',import.meta.url),'utf8'));
  const sketches={uno:{code:project.hybrid!.code},uno2:{workspace:project.workspace,code:'// draft'}};
  const saved=serializeProject({...project,activePart:'espDev',sketches,circuit:project.circuit!,view:'code'});
  const reopened=parseProject(saved);
  assert.deepEqual(reopened.sketches,sketches);
  assert.equal(reopened.activePart,'espDev');
  assert.throws(()=>parseProject(JSON.stringify({...reopened,activePart:'uno'})),/active sketch/);
  assert.throws(()=>parseProject(JSON.stringify({...reopened,sketches:{led:{code:''}}})),/board sketch/);
});
