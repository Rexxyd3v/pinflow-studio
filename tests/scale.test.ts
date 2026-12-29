import { test } from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,getSockets,parseBench,scaleExample,stackPart,topOf,worldPoint,removePart} from '../src/circuit/bench.ts';
import {boxMass,cellValues,panLoad,scaleKit} from '../src/circuit/scaleKit.ts';
import {transformSelection} from '../src/circuit/selection.ts';
import {flatRouter,jumperCurve,jumperPath} from '../src/circuit/flatWires.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {timedSensors} from '../src/electronics/sensorSignals.ts';

test('Acrylic kit indexes both ends of the beam, turns as a unit, and keeps cables below the pan',()=>{
  const l=scaleExample();
  assert.equal(l.parts.scalePan.support,'loadCell');
  assert.equal(l.parts.loadCell.support,'scaleBase');
  assert.equal(l.parts.hxAmp.support,'scaleBase');
  assert.equal(stackPart(l,'scalePan2','scaleBase',l.parts.scaleBase),undefined);
  for(let turn=0;turn<4;turn++){
    const layout=parseBench(transformSelection(l,['scaleBase'],100,0,turn));
    const {scaleBase,scalePan,loadCell,hxAmp}=layout.parts;
    for(const [part,offset] of [[loadCell,scaleKit.cell],[hxAmp,scaleKit.amplifier],[scalePan,{x:0,z:0}]] as const){
      const p=worldPoint(scaleBase,offset);
      assert.ok(Math.hypot(p.x-part.x,p.z-part.z)<1e-6);
    }
    getSockets(layout);
    const router=flatRouter(layout);
    for(const w of layout.wires){
      const path=jumperPath(layout,w,router);
      for(const p of jumperCurve(path.points).getPoints(225)){
        if(Math.hypot(p.x-scalePan.x,p.z-scalePan.z)<scaleKit.radius+.5){
          assert.ok(p.y+.5<topOf('scalePan',scalePan)-scaleKit.acrylic,w.a);
          assert.ok(p.y>scaleKit.feet+scaleKit.acrylic+.5);
        }
      }
    }
  }
  const detached=parseBench(removePart(l,'scalePan'));
  assert.equal(detached.wires.length,8);
  assert.ok(stackPart(detached,'scalePan','loadCell',detached.parts.loadCell));
  const loose=emptyBench();
  loose.parts.scaleBase={x:0,z:0};
  assert.equal(stackPart(loose,'scalePan','scaleBase',loose.parts.scaleBase),undefined);
  assert.equal(stackPart(loose,'scaleBase','scaleBase',loose.parts.scaleBase),undefined);
});

test('HX711 senses bridge excitation, signed differential voltage and rated load',()=>{
  const layout=scaleExample();
  const read=()=>solveDC(parseBench(layout)).digital.sensors?.[0];
  assert.equal(read()?.pin,2);
  assert.equal(read()?.second,3);
  for(const kg of [1,5,10,20]){
    layout.parts.loadCell.sense=[0,kg];
    assert.equal(read()!.values[0],0);
    layout.parts.loadCell.sense=[kg*500,kg];
    const [a,b,half]=read()!.values;
    assert.ok(Math.abs(a-1073742)<10);
    assert.equal(b,8388607);
    assert.ok(Math.abs(a-2*half)<2);
    layout.parts.loadCell.sense=[kg*1050,kg];
    assert.match(solveDC(layout).sensorReadings.find(r=>r.key==='loadCell')!.issue,/capacity/);
  }
  layout.parts.loadCell.sense=[1250,5];
  const normal=read()!.values[0];
  const [neg,pos]=layout.wires.slice(2,4);
  [neg.b,pos.b]=[pos.b,neg.b];
  assert.equal(read()!.values[0],-normal);
  neg.b='HX711 B+';pos.b='HX711 B-';
  const [a,b]=read()!.values;
  assert.equal(a,8388607);
  assert.ok(Math.abs(b*4+normal)<3);
  layout.wires=layout.wires.filter(w=>w.b!=='HX711 VCC');
  assert.equal(read(),undefined);
});

test('Boxes stacked on the clear weighing pan load the load cell and remain saved with their mass',()=>{
  const layout=scaleExample();
  const pan=layout.parts.scalePan;
  const first=stackPart(layout,'parcel','scalePan',{x:pan.x,z:pan.z});
  assert.ok(first);
  first.parts.parcel.massGrams=430;
  assert.equal(boxMass(first,'parcel'),430);
  assert.equal(panLoad(first,'loadCell'),430);
  assert.equal(cellValues(first,'loadCell')[0],1680);
  const reading=solveDC(first).digital.sensors?.[0];
  assert.ok(reading?.values[0]!==solveDC(layout).digital.sensors?.[0].values[0]);
  const second=stackPart(first,'parcel2','parcel',first.parts.parcel);
  assert.ok(second);
  second.parts.parcel2.massGrams=170;
  assert.equal(panLoad(second,'loadCell'),600);
  assert.equal(cellValues(second,'loadCell')[0],1850);
  const loaded=parseBench(JSON.parse(JSON.stringify(second)));
  assert.equal(loaded.parts.parcel2.massGrams,170);
  const moved=parseBench(transformSelection(loaded,['scaleBase'],80,-22,1));
  assert.equal(panLoad(moved,'loadCell'),600);
  assert.equal(panLoad(removePart(moved,'scalePan'),'loadCell'),0);
});

test('HX711 shifts a latched signed word, applies gain to the next sample and wakes from power-down',()=>{
  let t=0;
  const pending:{at:number;fn:()=>void}[]=[];
  const bus=timedSensors(()=>t,(us,fn)=>pending.push({at:t+us,fn}),()=>{});
  function advance(us:number){
    const end=t+us;
    pending.sort((a,b)=>a.at-b.at);
    while(pending.length&&pending[0].at<=end){const e=pending.shift()!;t=e.at;e.fn();}
    t=end;
  }
  function data(){const pins:boolean[]=[];bus.levels(pins);return pins[2];}
  const line={key:'hxAmp',kind:'hxAmp' as const,values:[-118,164,788],pin:2,second:3,press:0};
  bus.update([line]);
  function read(pulses:number){
    assert.equal(data(),false);
    let value=0;
    for(let i=0;i<pulses;i++){
      bus.edge(3,false);advance(2);
      if(i<24)value=value*2+Number(data());
      bus.edge(3,true);advance(2);
    }
    assert.equal(data(),true);
    return value<<8>>8;
  }
  advance(399999);assert.equal(data(),true);
  advance(1);
  bus.update([{...line,values:[99,164,788]}]);
  assert.equal(read(26),-118);
  advance(100000);assert.equal(data(),true);
  advance(300000);assert.equal(read(27),164);
  advance(400000);assert.equal(read(27),788);
  advance(100000);assert.equal(data(),false);
  bus.edge(3,false);advance(65);assert.equal(data(),true);
  bus.edge(3,true);advance(400000);assert.equal(read(25),99);
  bus.update([]);advance(500000);assert.equal(data(),undefined);
});
