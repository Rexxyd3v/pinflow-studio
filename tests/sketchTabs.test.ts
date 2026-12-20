import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProject,serializeProject} from '../src/app/projects.ts';
import {boardFor,tabKeys,tabLabel} from '../src/editor/sketchTabs.ts';
import {emptyBench} from '../src/circuit/bench.ts';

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
