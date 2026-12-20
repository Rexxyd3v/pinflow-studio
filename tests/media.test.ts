import test from 'node:test';
import assert from 'node:assert/strict';
import {place,emptyBench,getSockets,parseBench,removePart} from '../src/circuit/bench.ts';
import {duplicateSelection} from '../src/circuit/selection.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {buzzerStates} from '../src/electronics/buzzer.ts';
import {csvRows,planUpload,cardCapacity} from '../src/storage/cardStorage.ts';

test('card insertion, motion, duplication and ejection retain separate volumes',()=>{
  const board=place(emptyBench(),'sdModule',{x:0,z:0})!;
  const loaded=place(board,'microSd',{x:-12,z:0})!;
  assert.equal(loaded.parts.microSd.reader,'sdModule');
  assert.equal(place(loaded,'microSd2',{x:-12,z:0}),undefined);
  const moved=place(loaded,'sdModule',{x:5,z:40},1)!;
  const saved=parseBench(JSON.parse(JSON.stringify(moved)));
  assert.equal(saved.parts.microSd.cardId,loaded.parts.microSd.cardId);
  const copy=duplicateSelection(saved,['sdModule'])!.layout;
  assert.notEqual(copy.parts.microSd.cardId,copy.parts.microSd2.cardId);
  assert.equal(copy.parts.microSd2.reader,'sdModule2');
  assert.equal(getSockets(copy).filter(s=>s.part==='sdModule2').length,6);
  assert.equal(removePart(copy,'sdModule').parts.microSd.reader,undefined);
  parseBench(copy);
});
test('speaker requires a changing signal, SD module measures supply',()=>{
  const pos={x:0,z:0};
  const layout={parts:{uno:pos,speaker:pos,sdModule:pos},wires:[['5V','SD VCC'],['GND','SD GND'],['D8','SPK +'],['GND 1','SPK −']].map(([a,b])=>({a,b,color:'#000000'}))};
  getSockets(layout);
  const phase=(pin:number,high:boolean)=>solveDC(layout,high?1<<pin:0,1<<8);
  const result=phase(8,true);
  assert.ok(result.readers[0].volts>4.8);
  assert.equal(buzzerStates(result,true,{},phase)[0].hz,0);
  assert.equal(buzzerStates(result,true,{8:{hz:440,duty:.5}},phase)[0].hz,440);
});
test('non-destructive uploads and quoted CSV',()=>{
  const f={name:'A.mp3',size:3};
  assert.deepEqual(planUpload([],[f,f]),['A.mp3','A (1).mp3']);
  assert.throws(()=>planUpload([],[f,{...f,size:cardCapacity}]));
  assert.deepEqual(csvRows('a,"b,c"\r\n1,2'),[['a','b,c'],['1','2']]);
});
