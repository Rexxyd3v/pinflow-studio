import test from 'node:test';
import assert from 'node:assert/strict';
import {statSync} from 'node:fs';
import {allParts,catalogItems,categories,categoryOf,matches,names,thumbnail} from '../src/circuit/componentCatalog.ts';

test('Component search respects favorites, category order and the recent placement order',()=>{
  const list={query:'esp32',favorites:['espCam','espDev','servo'],recent:['nodeMcu','led','espDev'],sort:'Category'} as const;
  assert.deepEqual(catalogItems({...list,filter:'Favorites'}),['espDev','espCam']);
  assert.deepEqual(catalogItems({...list,filter:'Favorites',query:'led'}),[]);
  assert.deepEqual(catalogItems({...list,filter:'Recent',sort:'Name · A to Z'}),['nodeMcu','espDev']);
  assert.deepEqual(catalogItems({...list,filter:'Favorites',query:'',sort:'Name · A to Z'}),['espDev','espCam','servo']);
  assert.deepEqual(catalogItems({...list,filter:'All',query:''}),allParts);
});

test('Each supported part is browsable once and has a local thumbnail',()=>{
  assert.equal(categories.length,14);
  assert.equal(categoryOf('router').name,'Networking');
  assert.ok(matches('router','wifi'));
  assert.equal(categoryOf('sn74hc00n').name,'Logic gates');
  assert.ok(matches('sn74hc04n','inverter'));
  assert.ok(matches('cd74hc30e','74HC30 8-input'));
  assert.ok(!matches('sn74hc00n','AND'));
  assert.equal(categoryOf('parcel').name,'Props');
  assert.ok(matches('parcel','box'));
  assert.equal(allParts.length,new Set(allParts).size);
  assert.deepEqual([...allParts].sort(),Object.keys(names).sort());
  for(const item of allParts){
    assert.ok(categoryOf(item));
    const image=thumbnail(item);
    assert.ok(statSync(new URL(image.startsWith('/')?'../public'+image:image,import.meta.url)).size>0,item);
  }
});

test('Search includes group names, part numbers, and common aliases',()=>{
  const search=(s:string)=>allParts.filter(id=>matches(id,s));
  assert.deepEqual(search(' MICROCONTROLLER '),['uno','unoWifi','nano','mega','espDev','nodeMcu','wroomU','espCam','camMb','ovLens']);
  assert.deepEqual(search('servo'),['servo','pcaPwm']);
  assert.deepEqual(search('irrigation'),['waterPump','waterBottle','waterTank','waterHose']);
  assert.deepEqual(search('rectangular container'),['waterTank']);
  assert.deepEqual(search('ST7735'),['tft']);
  assert.deepEqual(search('L298N'),['lBridge']);
  assert.deepEqual(search('TB6612FNG'),['tbBridge']);
  assert.deepEqual(search('10K pot'),['trimmer']);
  assert.deepEqual(search('speaker'),['speaker']);
  assert.deepEqual(search('ultrasonic'),['sonar']);
  assert.deepEqual(search('power rail'),['halfboard','fullboard']);
  assert.deepEqual(search('unavailable part'),[]);
});
