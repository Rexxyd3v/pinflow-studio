import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,parseBench,snapMount,getSockets,byId,available,net,jumperSeat,socketPoint,rotatePart} from '../src/circuit/bench.ts';
import {stripPin} from '../src/circuit/pinStrip.ts';
import {sizeStrip,stripModel} from '../src/circuit/scene/pinStripModel.ts';
import {Box3} from 'three';
import {solveDC,connectedNet} from '../src/electronics/dc.ts';
import {solderGuide} from '../src/circuit/solderGuide.ts';


for(const kind of ['maleHeader','femaleHeader'] as const){
  test(kind+' geometry follows selected pin count and stays centred',()=>{
    const group=stripModel(kind);
    for(const n of [1,9,40,2]){
      sizeStrip(group,n);
      const box=new Box3().setFromObject(group);
      assert.ok(Math.abs(box.max.x-n*1.27)<.001&&Math.abs(box.min.x+n*1.27)<.001);
    }
  });
  for(const n of [1,4,40])test(kind+' × '+n+' breadboard fit, polarity, wiring and restore',()=>{
    const l=emptyBench();
    l.parts.fullboard={x:0,z:0};
    l.parts.uno={x:140,z:0};
    l.parts[kind]={x:0,z:60,pinCount:n};
    const placed=snapMount(l,kind,{x:0,z:10})!;
    const pins=getSockets(placed).filter(s=>s.part===kind);
    const p=placed.parts[kind];
    assert.equal(pins.length,n);
    assert.equal(p.holes!.length,n);
    for(const [i,s] of pins.entries()){
      assert.ok(available(placed,s));
      assert.equal(jumperSeat(p,s).female,kind==='maleHeader');
      const actual=socketPoint(p,s),hole=byId.get(p.holes![i])!;
      assert.ok(Math.hypot(actual.x-hole.x,actual.z-hole.z)<.001);
      assert.ok(!available(placed,hole));
    }
    placed.wires.push({a:'5V',b:pins[0].id,color:'#aa2222'});
    const saved=parseBench(JSON.parse(JSON.stringify(placed)));
    const linked=connectedNet(solveDC(saved).links,'5V');
    assert.ok(linked.has(net(p.holes![0])));
    for(const other of p.holes!.slice(1))assert.ok(!linked.has(net(other)));
    assert.ok(parseBench(rotatePart(saved,kind)!));
    saved.parts[kind].pinCount=41;
    assert.throws(()=>parseBench(saved));
  });
  test(kind+' copy on perfboard with soldered pair',()=>{
    const l=emptyBench(),key=kind+'2';
    l.parts.perfGreenM={x:0,z:0};
    l.parts[key]={x:100,z:0,pinCount:3};
    const placed=snapMount(l,key,{x:0,z:0})!;
    getSockets(placed);
    const [a,b]=solderGuide(placed,'perfGreenM').mounts[0].leads;
    placed.parts.perfGreenM.solder=[[a.index,b.index]];
    const links=solveDC(parseBench(placed)).links;
    const ids=getSockets(placed).filter(s=>s.part===key).map(s=>s.id);
    assert.equal(ids.length,3);
    assert.notEqual(ids[0],stripPin(kind,0));
    assert.ok(connectedNet(links,ids[0]).has(ids[1]));
    assert.ok(!connectedNet(links,ids[0]).has(ids[2]));
  });
}
