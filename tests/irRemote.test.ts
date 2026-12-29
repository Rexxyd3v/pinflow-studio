import {solveDC} from '../src/electronics/dc.ts';
import {emptyBench,parseBench} from '../src/circuit/bench.ts';
import {remoteKeys} from '../src/electronics/irRemote.ts';
import assert from 'node:assert/strict';
const layout=emptyBench();
layout.parts.uno={x:-100,z:0};
layout.parts.infrared={x:0,z:0};
layout.parts.irRemote={x:90,z:0};
for(const [a,b] of [['D2','OUT'],['GND 1','GND'],['5V','VCC']])
  layout.wires.push({a,b:'VS1838B '+b,color:'#231123'});
const scan=(...held:string[])=>solveDC(layout,0,0,new Set(),{},new Set(held)).digital;
import {test} from 'node:test';
import {timedSensors} from '../src/electronics/sensorSignals.ts';

test('IR remote survives save and drives the powered receiver on D2',()=>{
  assert.ok(parseBench(layout).parts.irRemote);
  assert.equal(new Set(remoteKeys.map(k=>k[1])).size,21);
  for(const [key,command] of remoteKeys){
    const line=scan('irRemote:'+key).sensors![0];
    assert.equal(line.pin,2);
    assert.deepEqual(line.values,[0,command]);
  }
  assert.equal(scan('irRemote2:1').sensors![0].remote,undefined);
  const unplugged=structuredClone(layout);
  unplugged.wires=unplugged.wires.slice(0,2);
  assert.equal(solveDC(unplugged,0,0,new Set(),{},new Set(['irRemote:1'])).digital.sensors?.length??0,0);
});

test('held key sends a NEC frame and repeats until released',()=>{
  let now=0;
  const events:{at:number,fn:()=>void}[]=[];
  const edges:number[]=[];
  const bus=timedSensors(()=>now,(us,fn)=>events.push({at:now+us,fn}),()=>edges.push(now));
  function advance(end:number){
    while(events.length){
      events.sort((a,b)=>a.at-b.at);
      if(events[0].at>end)break;
      const {at,fn}=events.shift()!;
      now=at;fn();
    }
    now=end;
  }
  bus.update(scan('irRemote:1').sensors!);
  advance(100000);
  assert.equal(edges.length,68);
  assert.equal(edges[1]-edges[0],9000);
  assert.equal(edges[2]-edges[1],4500);
  const bytes=[0,0,0,0];
  for(let i=0;i<32;i++)if(edges[4+i*2]-edges[3+i*2]>1000)bytes[i>>3]|=1<<(i%8);
  assert.deepEqual(bytes,[0,255,12,243]);
  advance(130000);
  assert.equal(edges.length,72);
  bus.update(scan().sensors!);
  advance(400000);
  assert.equal(edges.length,72);
});
