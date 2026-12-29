import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,editProbe,getSockets,parseBench,place,placementExtent,localPoint,worldPoint,contactBoxes} from '../src/circuit/bench.ts';
import {probeObstacles,probePaths} from '../src/circuit/scene/probeCable.ts';
import {probeParts} from '../src/electronics/sensors.ts';
import {solveDC} from '../src/electronics/dc.ts';

for(const kind of ['rainPlate','soilProbe'] as const){
  test(kind+' raises both leads over a breadboard and lowers them once it moves',()=>{
    for(const turn of [0,1,2,3]){
      const l=emptyBench();
      const base={x:8,z:11,turn};
      l.parts[kind]=base;
      l.parts.breadboard=worldPoint(base,{x:0,z:-70});
      const moved=editProbe(l,kind,{probeBends:[{x:0,z:-70}]})!;
      const paths=()=>probePaths(kind,moved.parts[kind],probeObstacles(moved,kind)).paths;
      for(const wire of paths()){
        const onBoard=wire.filter(pt=>{
          const {x,z}=worldPoint(base,pt);
          return Math.abs(x-l.parts.breadboard.x)<24.72&&Math.abs(z-l.parts.breadboard.z)<19.72;
        });
        assert.ok(onBoard.length>0);
        assert.ok(onBoard.every(pt=>pt.y>8.72));
        assert.equal(wire[0].y,3.79);
      }
      moved.parts.breadboard={x:300,z:190};
      assert.ok(paths().every(wire=>wire.some(pt=>pt.z<-68&&pt.y<3)));
    }
  });
  test(kind+' probe moves without rewiring or disturbing its comparator',()=>{
    const l=emptyBench(),id=kind==='rainPlate'?'FC37':'FC28';
    l.parts[kind]={x:10,z:0,sense:[75,50]};
    l.parts.uno={x:150,z:0};
    l.wires=[{a:'5V',b:id+' VCC',color:'#ff0000'},{a:'GND 1',b:id+' GND',color:'#000000'}];
    const next=editProbe(l,kind,{probeOffset:{x:-22,z:13},probeBends:[{x:-5,z:-51},{x:17,z:-37}]})!;
    assert.ok(next);
    assert.deepEqual(solveDC(l).sensorReadings,solveDC(next).sensorReadings);
    assert.deepEqual(getSockets(l),getSockets(next));
    assert.equal(contactBoxes(kind,next.parts[kind])[2].x,-24);
    assert.equal(l.parts[kind].probeOffset,undefined);
    const saved=parseBench(JSON.parse(JSON.stringify(next)));
    for(let turn=0;turn<4;turn++){
      const moved=place(saved,kind,{x:0,z:0},turn)!;
      const p=moved.parts[kind];
      assert.deepEqual(p.probeBends,next.parts[kind].probeBends);
      assert.deepEqual(p.probeOffset,next.parts[kind].probeOffset);
      assert.deepEqual(localPoint(p,worldPoint(p,p.probeOffset!)),p.probeOffset);
      assert.ok(placementExtent(kind,p).w>0);
    }
    assert.equal(editProbe(l,kind,{probeOffset:{x:kind==='soilProbe'?28.5:45,z:0}}),undefined);
    assert.equal(editProbe({...l,matSize:'60x40'},kind,{probeBends:[{x:410,z:0}]}),undefined);
    assert.throws(()=>parseBench({...l,parts:{...l.parts,[kind]:{x:0,z:0,probeBends:[{x:0,z:Infinity}]}}}));
  });

  test(kind+' paired leads follow bends and stay seated in both plugs',()=>{
    const opts={probeOffset:{x:-18,z:14},probeBends:[{x:2,z:-39},{x:30,z:-34}]};
    const {paths,indices}=probePaths(kind,opts);
    const {x,z,bx,bz}=probeParts(kind,opts);
    for(const i of [0,1]){
      const path=paths[i],sign=i===0?-1:1;
      const a=path[0],b=path.at(-1)!;
      assert.ok(Math.hypot(a.x-x-sign*1.27,a.y-3.79,a.z-z+11.71)<1e-6);
      assert.ok(Math.hypot(b.x-bx+sign*1.27,b.y-3.79,b.z-bz+11.71)<1e-6);
    }
    for(const [i,j] of indices.entries()){
      const mid=paths[0][j].clone().lerp(paths[1][j],.5);
      assert.ok(Math.hypot(mid.x-opts.probeBends[i].x,mid.z-opts.probeBends[i].z)<1e-6);
    }
    assert.ok(paths[0].every((pt,i)=>pt.y>.72&&pt.distanceTo(paths[1][i])>2.5));
  });
}
