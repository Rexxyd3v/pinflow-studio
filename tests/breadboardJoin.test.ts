import {test} from 'node:test';
import assert from 'node:assert/strict';
import {breadboardSeats,emptyBench,net,parseBench,place,removePart,separateBreadboard} from '../src/circuit/bench.ts';
import {extendBreadboard,snapBreadboard} from '../src/circuit/breadboardJoin.ts';
import {duplicateSelection,selectionSet,transformSelection} from '../src/circuit/selection.ts';
import {connectedNet,solveDC} from '../src/electronics/dc.ts';

for(const kind of ['breadboard','halfboard','fullboard']){
  test(kind+' snaps along each of four edges including rotated boards',()=>{
    for(const turn of [0,1,2,3]){
      const layout=place(emptyBench(),kind,{x:3,z:-7},turn)!;
      const key=kind+'2';
      for(const at of breadboardSeats(kind,layout.parts[kind])){
        const next=snapBreadboard(layout,key,{x:at.x+2,z:at.z-3})!;
        assert.ok(next);
        assert.ok(!layout.parts[kind].clips);
        assert.deepEqual(next.parts[key],{...at,turn,clips:[kind]});
        assert.deepEqual(parseBench(JSON.parse(JSON.stringify(next))).parts[kind].clips,[key]);
        assert.deepEqual([...selectionSet(next,[key])],[key,kind]);
      }
    }
  });
}
test('Different sizes, perfboards, crosswise boards and occupied seats do not join',()=>{
  const layout=place(emptyBench(),'breadboard',{x:0,z:0})!;
  const near={x:47,z:0};
  for(const key of ['halfboard','fullboard','perfGreenM'])assert.equal(snapBreadboard(layout,key,near),undefined);
  assert.equal(snapBreadboard(layout,'breadboard2',{x:60,z:0}),undefined);
  const rotated=place(layout,'breadboard2',{x:100,z:0},1)!;
  assert.equal(snapBreadboard(rotated,'breadboard2',near),undefined);
  const obstacle=place(layout,'led',near)!;
  assert.equal(snapBreadboard(obstacle,'breadboard2',near),undefined);
  const fill=extendBreadboard(obstacle,'breadboard')!;
  assert.ok(fill.layout.parts[fill.key].x<0);
  const boundary=place({...emptyBench(),matSize:'60x40'},'breadboard',{x:270,z:0})!;
  assert.ok(extendBreadboard(boundary,'breadboard')!.layout.parts.breadboard2.x<270);
});
test('Clips are mechanical only. Distinct rail and signal nets need explicit jumpers',()=>{
  const layout=extendBreadboard(place(emptyBench(),'halfboard',{x:0,z:0})!,'halfboard')!.layout;
  assert.notEqual(net('BBH A1'),net('BBH2 A1'));
  const left='BBH T+25',right='BBH2 T+1';
  assert.ok(!connectedNet(solveDC(layout).links,left).has(net(right)));
  layout.wires=[{a:left,b:right,color:'#ff0000'}];
  assert.ok(connectedNet(solveDC(parseBench(layout)).links,left).has(net(right)));
  assert.ok(!connectedNet(solveDC(layout).links,left).has(net('BBH2 B+1')));
});
test('Joined populated boards move, rotate and duplicate with independent contacts',()=>{
  let layout=place(emptyBench(),'breadboard',{x:0,z:0})!;
  layout=place(layout,'breadboard2',{x:110,z:0})!;
  layout=place(layout,'led',{x:110,z:-10.16})!;
  layout=snapBreadboard(layout,'breadboard2',{x:49,z:0},['breadboard2','led'])!;
  layout.wires=[{a:'BB A1',b:'BB2 A1',color:'#ffaa00',bends:[{x:21,z:26}]}];
  const moved=transformSelection(layout,['breadboard'],31,-40)!;
  assert.equal(moved.parts.led.x,layout.parts.led.x+31);
  const bend=moved.wires[0].bends![0];
  assert.ok(Math.hypot(bend.x-52,bend.z+14)<1e-7);
  const turned=transformSelection(moved,['breadboard2'],0,0,1)!;
  assert.ok(parseBench(turned));
  const copy=duplicateSelection(turned,['breadboard'])!.layout;
  assert.deepEqual(copy.parts.breadboard3.clips,['breadboard4']);
  assert.equal(copy.wires[1].b,'BB4 A1');
  assert.ok(parseBench(copy));
  const detached=separateBreadboard(copy,'breadboard4');
  assert.ok(!detached.parts.breadboard3.clips);
  assert.equal(detached.wires.length,2);
  assert.equal(selectionSet(detached,['breadboard']).size,3);
});
test('Extending, unclipping and removing the middle of a run leave valid independent ends',()=>{
  const one=place(emptyBench(),'breadboard',{x:0,z:0})!;
  const two=extendBreadboard(one,'breadboard')!.layout;
  const three=extendBreadboard(two,'breadboard2')!.layout;
  assert.equal(selectionSet(three,['breadboard3']).size,3);
  const split=separateBreadboard(three,'breadboard2');
  assert.equal(selectionSet(split,['breadboard']).size,1);
  assert.ok(parseBench(split));
  assert.ok(parseBench(removePart(three,'breadboard2')));
  assert.equal(selectionSet(three,['breadboard']).size,3);
  const bad=structuredClone(three);
  bad.parts.breadboard2.z+=2;
  assert.throws(()=>parseBench(bad));
  assert.throws(()=>parseBench({...two,parts:{...two.parts,breadboard:one.parts.breadboard}}));
});
