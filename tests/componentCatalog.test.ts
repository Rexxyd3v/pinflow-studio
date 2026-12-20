import test from 'node:test';
import assert from 'node:assert/strict';
import {statSync} from 'node:fs';
import {allParts,categories,categoryOf,matches,names,thumbnail} from '../src/circuit/componentCatalog.ts';

test('Each supported part is browsable once and has a local thumbnail',()=>{
  assert.equal(categories.length,9);
  assert.equal(allParts.length,new Set(allParts).size);
  assert.deepEqual([...allParts].sort(),Object.keys(names).filter(key=>key!=='nodeWifi').sort());
  for(const item of allParts){
    assert.ok(categoryOf(item));
    const image=thumbnail(item);
    assert.ok(statSync(new URL(image.startsWith('/')?'../public'+image:image,import.meta.url)).size>0,item);
  }
});

test('Search includes group names, part numbers, and common aliases',()=>{
  const search=(s:string)=>allParts.filter(id=>matches(id,s));
  assert.deepEqual(search(' MICROCONTROLLER '),['uno','nano','espDev','nodeMcu']);
  assert.deepEqual(search('servo'),['servo']);
  assert.deepEqual(search('10K pot'),['trimmer']);
  assert.deepEqual(search('speaker'),['speaker']);
  assert.deepEqual(search('ultrasonic'),['sonar']);
  assert.deepEqual(search('power rail'),['halfboard','fullboard']);
  assert.deepEqual(search('unavailable part'),[]);
});
