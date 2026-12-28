import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,parseBench,snapMount,net,byId,socketPoint,worldPoint,rotatePart} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {a4988Id,microsteps,phaseCurrents} from '../src/electronics/a4988.ts';

const wire=(a:string,b:string)=>({a,b,color:'#2288cc'});
function fixture(){
  const l=emptyBench(),id=a4988Id;
  l.parts.uno={x:-80,z:0};
  l.parts.batteryTriple={x:70,z:0};
  l.parts.stepStick={x:0,z:0};
  l.wires=[wire('5V',id('VDD')),wire('GND',id('GND')),wire('TRIPLE +',id('VMOT')),
    wire('TRIPLE −',id('GND2')),wire('5V',id('RESET')),wire('D2',id('STEP')),wire('D3',id('DIR'))];
  return l;
}
test('A4988 microstep modes and sinusoidal translator',()=>{
  assert.deepEqual([0,1,2,3,4,5,6,7].map(n=>microsteps(!!(n&1),!!(n&2),!!(n&4))),[1,2,4,8,1,1,1,16]);
  const [a,b]=phaseCurrents(8);
  assert.ok(Math.abs(a-Math.SQRT1_2)<1e-9&&Math.abs(b-Math.SQRT1_2)<1e-9);
});
test('A4988 needs both supplies and reset, counts rising edges, reverses and sleeps',()=>{
  const l=fixture();
  let memory:Record<string,number>={};
  function step(word:number){
    const r=solveDC(l,word<<2,12,undefined,undefined,undefined,undefined,memory);
    assert.equal(r.fault,'');
    memory=r.charges;
    return r.steppers[0];
  }
  assert.equal(step(2).phase,8);
  assert.ok(step(2).enabled);
  assert.equal(step(3).phase,24);
  assert.equal(step(3).phase,24);
  assert.equal(step(0).phase,24);
  assert.equal(step(1).phase,8);
  l.wires.push(wire('5V',a4988Id('EN')));
  assert.equal(step(0).enabled,false);
  l.wires.pop();
  l.wires=l.wires.filter(w=>w.b!==a4988Id('RESET'));
  assert.equal(step(0).enabled,false);
});
test('A4988 counts sampled firmware pulses between display frames',()=>{
  const l=fixture();
  let memory:Record<string,number>={};
  const step=(rises:number)=>{
    const r=solveDC(l,8,12,undefined,undefined,undefined,undefined,memory,undefined,undefined,undefined,
      [{key:'uno',outputs:8,driven:12,rises:{2:rises}}]);
    assert.equal(r.fault,'');memory=r.charges;return r.steppers[0];
  };
  step(0);
  assert.equal(step(3).phase,56);
  assert.equal(step(3).phase,56);
  assert.equal(step(4).phase,8);
});
test('A4988 limits a connected winding load according to VREF',()=>{
  const l=fixture();
  l.parts.resistor={x:35,z:0,resistance:4.7};
  l.wires.push(wire(a4988Id('1A'),'R1 A'),wire(a4988Id('1B'),'R1 B'));
  let memory:Record<string,number>={};
  function current(wiper:number){
    l.parts.stepStick.wiper=wiper;
    const r=solveDC(l,8,12,undefined,undefined,undefined,undefined,memory);
    assert.equal(r.fault,'');memory=r.charges;
    return Math.sqrt(r.resistors[0].watts/4.7);
  }
  current(16);
  assert.ok(Math.abs(current(16)-Math.SQRT1_2)<.02);
  assert.ok(Math.abs(current(8)-Math.SQRT1_2/2)<.02);
});
test('A4988 mounts with all 16 pins and survives rotation and reload',()=>{
  for(const board of ['halfboard','perfGreenM'])for(const turn of [0,1,2,3]){
    const l=emptyBench();l.parts[board]={x:0,z:0,turn};
    const mounted=snapMount(l,'stepStick',{x:0,z:0})!;
    assert.ok(mounted,board);
    for(const view of [mounted,rotatePart(mounted,'stepStick')!]){
      const p=parseBench(structuredClone(view)).parts.stepStick;
      assert.equal(new Set(p.holes!.map(net)).size,16);
      p.holes!.forEach((hole,i)=>{
        const name=i<8?i:i; // Row ordering follows the physical header.
        const socket=byId.get(a4988Id([...('EN MS1 MS2 MS3 RESET SLEEP STEP DIR VMOT GND2 2B 2A 1A 1B VDD GND'.split(' '))][name]))!;
        const actual=socketPoint(p,socket),target=worldPoint(l.parts[board],byId.get(hole)!);
        assert.ok(Math.hypot(actual.x-target.x,actual.z-target.z)<.01);
      });
    }
  }
});
