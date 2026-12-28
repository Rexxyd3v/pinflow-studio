import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {gestureFilter} from '../src/boards/esp/gestureFilter.ts';
import {motionBudget} from '../src/circuit/scene/motionQuality.ts';
import {wireClearance} from '../src/circuit/scene/wireClearance.ts';
import {bridgeLoad,coilResistance} from '../src/electronics/speaker.ts';
import {rcWindow} from '../src/electronics/scope.ts';
import {emptyBench,parseBench} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';

test('adaptive resolution ignores one hitch and restores native resolution when motion ends',()=>{
  const budget=motionBudget(2,false);
  assert.equal(budget(true,250),1.25);
  for(let i=0;i<23;i++)assert.equal(budget(true,45),1.25);
  assert.ok(budget(true,45)<1);
  assert.equal(budget(false,50),2);
  assert.equal(budget(true,16),1.25);
});
test('gesture votes bridge an uncertain frame, reject isolated noise and clear stale poses',()=>{
  const detect=gestureFilter();
  for(const pose of ['Closed_Fist','ILoveYou']){
    assert.equal(detect(pose,.95),'None');
    assert.equal(detect('None',.97),'None');
    assert.equal(detect(pose,.60),'None');
    assert.equal(detect(pose,.87),pose);
    for(let i=0;i<4;i++)detect('None',0);
    assert.equal(detect('None',0),'None');
  }
});
test('long diagonals and vertical leads distinguish physical overlap from a safe crossing',()=>{
  const wire=(...points:Vector3[])=>({points,radius:.55});
  for(const n of [-2000,2000]){
    const a=wire(new Vector3(-n,5,-n),new Vector3(n,5,n));
    const b=wire(new Vector3(-n,7,n),new Vector3(n,7,-n));
    const c=wire(new Vector3(.6,0,0),new Vector3(.6,9,0));
    assert.deepEqual(wireClearance(a,[b,c]),{crossings:1,overlaps:1});
  }
});
test('amplifier current folds back before shutdown and follows squared voltage for power',()=>{
  const signal={rms:.6,amps:.15,watts:.09};
  const cold=bridgeLoad(signal,25),hot=bridgeLoad(signal,125);
  assert.deepEqual(cold,signal);
  assert.ok(hot.amps<cold.amps);
  assert.ok(Math.abs(hot.watts/cold.watts-(hot.rms/cold.rms)**2)<1e-6);
  assert.equal(bridgeLoad(signal,150).watts,0);
  assert.ok(coilResistance(8,100)>coilResistance(8,25));
});
test('RC probe reconstructs ripple at the actual PWM rate and reverses polarity',()=>{
  const l=emptyBench();
  l.parts.uno={x:0,z:0};l.parts.resistor={x:90,z:0};l.parts.capacitor={x:120,z:0,uf:1};
  l.wires=[['D9','R1 A'],['R1 B','CAP +'],['CAP −','GND']].map(([a,b])=>({a,b,color:'red'}));
  const drive={key:'uno',outputs:512,driven:512,tones:{9:{hz:5000,duty:.4}}};
  const meter=solveDC(l,0,0,undefined,{},undefined,{}, {},.1,undefined,undefined,[drive],{9:.4}).instruments();
  const rc=meter.filtered('CAP +','GND')!;
  assert.equal(rc.hz,5000);
  const points=rcWindow(rc,1).map(p=>p.v);
  assert.ok(Math.abs(Math.max(...points)-Math.min(...points)-rc.pp)<1e-6);
  assert.equal(meter.filtered('GND','CAP +')?.sign,-1);
  assert.equal(rcWindow(rc,1000).length,0);
});
test('Mega D44 and WROOM GPIO23 stay separate with shared ground after reload',()=>{
  const circuit=emptyBench();
  circuit.parts.mega={x:0,z:0};circuit.parts.wroomU={x:130,z:0};
  circuit.wires=[{a:'MEGA GND 4',b:'WROOM GND1',color:'#28292b'}];
  const l=parseBench(JSON.parse(JSON.stringify(circuit)));
  const extended=Array(38).fill(0);extended[44-32]=2;
  const avr={key:'mega',outputs:0,driven:0,extended,tones:{44:{hz:490,duty:.3}}};
  const cpu=espFirmware('wroomU');
  const sample=cpu.receive(['mode 23 2 1000 262144','direction 34 1','gpio 34 1']);
  assert.equal(sample.esp.gpio[34],undefined);
  const esp={key:'wroomU',outputs:0,driven:0,esp:sample.esp,tones:sample.tones};
  const meter=solveDC(l,0,0,undefined,{},undefined,{}, {},.1,undefined,undefined,[avr,esp]).instruments();
  assert.deepEqual(meter.pulse('MEGA D44','WROOM GND1'),avr.tones[44]);
  assert.deepEqual(meter.pulse('WROOM IO23','MEGA GND 4'),{hz:1000,duty:.25});
});
