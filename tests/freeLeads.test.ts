import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {
  available,byId,emptyBench,fitsLeadChange,getSockets,parseBench,place,snapMount,
  socketPoint,worldPoint,type Point
} from '../src/circuit/bench.ts';
import {leadShape,leadTypes,type LeadPart} from '../src/circuit/freeLeads.ts';
import {fitFreeLeads} from '../src/circuit/scene/freeLeadMesh.ts';
import {wireEnd} from '../src/circuit/flatWires.ts';
import {solveDC} from '../src/electronics/dc.ts';

test('Every loose component has a metal tip at each selectable contact across rotations and bend angles',()=>{
  for(const kind of Object.keys(leadTypes) as LeadPart[]){
    const group=new T.Group();
    group.add(new T.Group());
    const layout=emptyBench();
    layout.parts[kind]={x:0,z:0};
    const sockets=getSockets(layout).filter(s=>s.part===kind);
    assert.equal(sockets.length,leadTypes[kind].pins.length);
    for(const angle of [0,31,90])for(const turn of [0,1,2,3]){
      const p:Point={x:7,z:-15,turn,leadBends:sockets.map((_,i)=>i%2?90-angle:angle)};
      layout.parts[kind]=p;
      fitFreeLeads(group,kind,p,true);
      const mesh=group.getObjectByName('Free leads') as T.Mesh;
      const positions=mesh.geometry.getAttribute('position');
      const shape=leadShape(kind,p,true);
      for(const [i,s] of sockets.entries()){
        const tip=socketPoint(p,s,true);
        const {x,z}=worldPoint(p,shape.pins[i].tip);
        assert.ok(Math.hypot(tip.x-x,tip.z-z)<1e-6&&tip.y>=.899);
        const wire={a:s.id,b:'GND 1',color:'#333333'};
        const end=wireEnd(layout,wire,s.id)!;
        assert.ok(end.bare);
        assert.equal(end.seat.x,tip.x);
        assert.equal(end.seat.z,tip.z);
        assert.equal(end.seat.y,tip.y);
        let nearest=Infinity;
        for(let j=0;j<positions.count;j++){
          const vertex=worldPoint(p,{x:positions.getX(j),z:positions.getZ(j)});
          nearest=Math.min(nearest,Math.hypot(vertex.x-tip.x,vertex.z-tip.z,positions.getY(j)+mesh.position.y-tip.y));
        }
        assert.ok(nearest<1e-4,kind+' '+s.id);
      }
    }
    fitFreeLeads(group,kind,{x:0,z:0,holes:['mounted']},false);
    assert.equal(group.getObjectByName('Free leads')!.visible,false);
    assert.equal(group.children[0].position.y,leadTypes[kind].seated);
  }
});

test('Direct LED and resistor connections keep their polarity, current and bends on reload',()=>{
  const l=emptyBench();
  l.parts.uno={x:-80,z:0};
  l.parts.led={x:50,z:0};
  l.parts.resistor={x:0,z:0};
  l.wires=[['5V','R1 A'],['R1 B','LED +'],['LED −','GND 1']].map(([a,b])=>({a,b,color:'#aa2233'}));
  const current=solveDC(l).readings[0].ma;
  assert.ok(current>10&&current<16);
  l.parts.led.leadBends=[30,90];
  l.parts.resistor.leadBends=[0,45];
  const next=parseBench(JSON.parse(JSON.stringify(l)));
  assert.equal(solveDC(next).readings[0].ma,current);
  assert.deepEqual(next.parts.led.leadBends,[30,90]);
  assert.deepEqual(next.wires,l.wires);
  for(const bad of [[-1,90],[90],[20,91],[30,NaN]]){
    l.parts.led.leadBends=bad;
    assert.throws(()=>parseBench(l));
  }
});

test('Breadboard mounting straightens loose pins and preserves their settings for removal',()=>{
  const l=emptyBench();
  l.parts.breadboard={x:0,z:0};
  l.parts.led={x:70,z:0,leadBends:[15,65]};
  const m=snapMount(l,'led',{x:0,z:7.62})!;
  assert.ok(!available(m,byId.get('LED +')!));
  for(const [i,id] of ['LED +','LED −'].entries()){
    const tip=socketPoint(m.parts.led,byId.get(id)!);
    const hole=byId.get(m.parts.led.holes![i])!;
    assert.ok(Math.hypot(tip.x-hole.x,tip.z-hole.z)<1e-5);
  }
  const free=place(m,'led',{x:70,z:0})!;
  assert.deepEqual(free.parts.led.leadBends,[15,65]);
  assert.ok(available(free,byId.get('LED +')!));
  const near=place(free,'led2',{x:57,z:0})!;
  assert.equal(fitsLeadChange(near,'led',{leadBends:[90,90]}),false);
});
