import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,available,byId,net,parseBench,rotatePart,snapMount,socketPoint,worldPoint,topOf} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {dhtFrame} from '../src/electronics/sensorSignals.ts';

for(const board of ['breadboard','halfboard','fullboard']){
  test('DHT11 plugs into '+board+' with three accessible independent strips',()=>{
    for(const turn of [0,1,2,3]){
      const layout=emptyBench();
      const base={x:0,z:0,turn};
      layout.parts[board]=base;
      layout.parts.uno={x:-144,z:0};
      const mounted=snapMount(layout,'dhtBlue',worldPoint(base,{x:0,z:10.16}))!;
      const p=mounted.parts.dhtBlue;
      p.sense=[27,64];
      const holes=p.holes!;
      assert.equal(new Set(holes.map(net)).size,3);
      assert.ok(topOf('dhtBlue',p)>38);
      const flipped=rotatePart(mounted,'dhtBlue')!;
      assert.deepEqual(flipped.parts.dhtBlue.holes,[...holes].reverse());
      assert.equal(parseBench(flipped).parts.dhtBlue.sense?.[1],64);
      for(const [i,id] of holes.entries()){
        assert.equal(available(mounted,byId.get(id)!),false);
        const socket=byId.get('DHT11 '+['DOUT','GND','VCC'][i])!;
        const hole=worldPoint(base,byId.get(id)!);
        const tip=socketPoint(p,socket);
        assert.ok(Math.hypot(hole.x-tip.x,hole.z-tip.z)<.001&&tip.y===8);
        const free=id.replace(' H',' F');
        assert.equal(available(mounted,byId.get(free)!),true);
        mounted.wires.push({a:['D2','GND 1','5V'][i],b:free,color:'#ff6600'});
      }
      const saved=parseBench(JSON.parse(JSON.stringify(mounted)));
      const line=solveDC(saved).digital.sensors![0];
      assert.equal(line.pin,2);
      assert.deepEqual(dhtFrame(line),[64,0,27,0,91]);
      saved.wires.pop();
      assert.equal(solveDC(saved).digital.sensors,undefined);
    }
  });
}
test('DHT11 refuses a rail, occupied pins or a module still carrying a plug',()=>{
  const l=emptyBench();
  l.parts.fullboard={x:0,z:0};
  assert.equal(snapMount(l,'dhtBlue',{x:0,z:24}),undefined);
  const m=snapMount(l,'dhtBlue',{x:0,z:12.7})!;
  assert.equal(snapMount(m,'dhtBlue2',m.parts.dhtBlue),undefined);
  l.parts.dhtBlue={x:0,z:60};
  l.wires.push({a:'DHT11 GND',b:'BBF H30',color:'#000000'});
  assert.equal(snapMount(l,'dhtBlue',{x:0,z:12.7}),undefined);
});
