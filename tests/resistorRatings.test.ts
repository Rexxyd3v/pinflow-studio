import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,parseBench,resizeResistor,snapMount,topOf} from '../src/circuit/bench.ts';
import {resistorPackages} from '../src/electronics/componentValues.ts';
import {solveDC} from '../src/electronics/dc.ts';

function load() {
  const layout=emptyBench();
  layout.parts.uno={x:-50,z:0};
  layout.parts.resistor={x:15,z:0,resistance:82};
  layout.wires=[{a:'5V',b:'R1 A',color:'#ff3322'},{a:'GND 1',b:'R1 B',color:'#303239'}];
  return layout;
}

test('Power rating changes heating and overload without changing ohms or current',()=>{
  const layout=load();
  assert.equal(solveDC(parseBench(layout)).resistors[0].rating,.25);
  let previous=Infinity;
  for(const {watts} of resistorPackages){
    const next=resizeResistor(layout,'resistor',watts)!;
    const saved=parseBench(JSON.parse(JSON.stringify(next)));
    const result=solveDC(saved,0,0,undefined,{},undefined,{},{},120);
    const reading=result.resistors[0];
    assert.equal(reading.rating,watts);
    assert.ok(Math.abs(reading.watts-25/82)<1e-6);
    assert.equal(reading.overloaded,watts<=.25);
    assert.ok(reading.temperature<previous);
    previous=reading.temperature;
    assert.equal(!!result.charges['resistor:burned'],watts===.125);
  }
  assert.equal(layout.parts.resistor.resistorWatts,undefined);
  assert.throws(()=>parseBench({...layout,parts:{...layout.parts,resistor:{x:0,z:0,resistorWatts:-1}}}));
  assert.throws(()=>parseBench({...layout,parts:{...layout.parts,uno:{x:0,z:0,resistorWatts:.5}}}));
});

test('Resizing keeps the same holes and rejects a body that would overlap its neighbour',()=>{
  const layout=emptyBench();
  layout.parts.breadboard={x:0,z:0};
  const mounted=snapMount(layout,'resistor',{x:0,z:7.62})!;
  const original=mounted.parts.resistor;
  let height=0;
  for(const {watts} of resistorPackages){
    const next=parseBench(resizeResistor(mounted,'resistor',watts));
    const part=next.parts.resistor;
    assert.deepEqual(part.holes,original.holes);
    assert.equal(part.resistorWatts,watts);
    const top=topOf('resistor',part);
    assert.ok(top>height);
    height=top;
    const moved=snapMount(next,'resistor',{x:original.x,z:original.z+2.54})!;
    assert.equal(moved.parts.resistor.resistorWatts,watts);
  }
  const crowded=snapMount(mounted,'resistor2',{x:original.x,z:original.z+2.54})!;
  assert.equal(resizeResistor(crowded,'resistor',.5),undefined);
  assert.equal(resizeResistor(crowded,'resistor',1),undefined);
  assert.deepEqual(resizeResistor(crowded,'resistor',.125)?.parts.resistor.holes,original.holes);
});
