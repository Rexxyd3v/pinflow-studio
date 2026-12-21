import test from 'node:test';
import assert from 'node:assert/strict';
import {CatmullRomCurve3} from 'three';
import {byId,colors,emptyBench,getSockets,net,parseBench,rotatePart,setWireHeight,type Wire,type Layout} from '../src/circuit/bench.ts';
import {flatRouter,wireEnd,plugConflict} from '../src/circuit/flatWires.ts';

test('Side-entry leads roll up before the perfboard edge, including manually bent and rotated cables',()=>{
  for(const solid of [false,true])for(const raised of [false,true])for(const gap of [6,14,17,19,24]){
    for(const turn of [0,1]){
      const wire:Wire={a:'LCD GND',b:'PGM E6',solid,color:colors.Red};
      if(turn)wire.bends=[{x:6,z:8}];
      const layout:Layout={wires:[wire],parts:{
        perfGreenM:{x:0,z:0,turn},
        lcd:turn?{x:0,z:35+gap+41.9,turn}:{x:35+gap+41.9,z:0,turn}
      }};
      const a=wireEnd(layout,wire,wire.a)!,b=wireEnd(layout,wire,wire.b)!;
      assert.equal(a.bare,false);
      assert.equal(a.length,13.4);
      if(gap<14.95){
        assert.match(plugConflict(layout)!,/LCD GND.*mm/);
        assert.equal(plugConflict(layout,layout),undefined);
        continue;
      }
      assert.equal(plugConflict(layout),undefined);
      const {points}=flatRouter(layout)(wire,a.tip,b.tip,raised);
      const radius=solid ? .54 : .735;
      for(const p of new CatmullRomCurve3(points).getPoints(420)){
        if(Math.abs(turn?p.z:p.x)<35+radius&&p.distanceTo(b.tip)>1)
          assert.ok(p.y>=8+radius-.01,'wire must clear the laminate');
      }
    }
  }
});

test('Solid core uses exposed short conductors at both boards and preserves its bends and net after reload',()=>{
  const l=emptyBench();
  l.parts.perfBrownS={x:52,z:0};l.parts.breadboard={x:-52,z:0};
  getSockets(l);
  const wire:Wire={a:'BB C12',b:'PBS D3',solid:true,color:colors.Blue,bends:[{x:0,z:18}]};
  l.wires.push(wire);
  const a=wireEnd(l,wire,wire.a)!,b=wireEnd(l,wire,wire.b)!;
  assert.ok(a.bare&&b.bare);
  assert.ok(a.tip.y>8&&a.tip.y<9&&b.tip.y===a.tip.y);
  const route=flatRouter(l)(wire,a.tip,b.tip);
  assert.equal(route.knots.length,1);
  assert.ok(route.points[route.knots[0]].z>17);
  const saved=parseBench(JSON.parse(JSON.stringify(setWireHeight(rotatePart(l,'perfBrownS')!,false))));
  assert.deepEqual(saved.wires[0],wire);
  assert.equal(saved.flat,false);
  assert.equal(net(saved.wires[0].a),net('BB A12'));
  assert.equal(byId.get(saved.wires[0].b)?.part,'perfBrownS');
  assert.throws(()=>parseBench({...l,wires:[{...wire,solid:'false'}]}));
});

test('Short solid-core patch on adjacent perfboard pads lies close to the PCB and avoids duplicate plugs',()=>{
  const wire:Wire={a:'PGM C12',b:'PGM C13',solid:true,color:colors.Red};
  const l:Layout={parts:{perfGreenM:{x:0,z:0}},wires:[wire]};
  const a=wireEnd(l,wire,wire.a)!,b=wireEnd(l,wire,wire.b)!;
  const {points}=flatRouter(l)(wire,a.tip,b.tip);
  assert.ok(points.every(p=>p.y>=8.54&&p.y<9.5));
  assert.equal(wireEnd(l,{...wire,solid:false},wire.a)!.length,13.4);
});
