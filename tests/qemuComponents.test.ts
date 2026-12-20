import test from 'node:test';
import assert from 'node:assert/strict';
import {boardFixture} from './espBoardFixture.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';
import {withDrive} from '../src/boards/esp/espSketch.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {colors,emptyBench} from '../src/circuit/bench.ts';

for(const key of ['espDev','nodeMcu'] as const){
  test(key+' ESP32 GPIO routing keeps RGB, servo and buzzers independent',()=>{
    const board=boardFixture(key);
    const cpu=espFirmware(key);
    const sample=cpu.receive(['mode 25 3 1000 524288','mode 32 3 1000 262144','mode 33 3 1000 786432',
      'mode 23 3 50 78643','mode 26 3 440 524288','gpio 27 1','direction 27 1']);
    const run=()=>solveDC(withDrive(board,sample.esp),0,0,undefined,{},new Set(),{}, {},undefined,sample.esp);
    const r=run();
    assert.deepEqual(r.buzzers.map(b=>b.pins),[[26],[]]);
    assert.deepEqual(r.readings.filter(l=>l.channel).map(l=>r.esp[0].contacts.find(c=>c.id===l.source)?.gpio),[25,32,33]);
    assert.equal(r.servos[0].pin,23);
    assert.equal(Math.round(sample.servoPulseUs[23]),1500);
    board.wires=board.wires.filter(w=>w.b!=='SERVO GND');
    assert.equal(run().servos[0].pin,undefined);
    const off=cpu.receive(['mode 23 0 0 0','mode 26 0 0 0']);
    assert.deepEqual(off.servoPulseUs,{});
    assert.equal(off.tones[26],undefined);
  });
  test(key+' missing LCD supply, echo divider and sonar target produce no reply',()=>{
    const board=boardFixture(key);
    const cpu=espFirmware(key);
    const poll=()=>cpu.circuit(board,new Set(),false,{distances:{sonar:null},charge:{},failed:new Set()}).input;
    assert.match(poll(),/sensor 19 0 1 1179648/);
    board.wires=board.wires.filter(w=>w.b!=='LCD VCC'&&w.b!=='R2 A');
    const input=poll();
    assert.match(input,/bus 5398 0/);
    assert.match(input,/sensor 19 0 0 0/);
    assert.deepEqual(cpu.receive(['lcd 303430']).lcd,{});
    const esp=cpu.receive([]).esp;
    const r=solveDC(board,0,0,undefined,{},new Set(),{}, {},undefined,esp);
    assert.match(r.sonars[0].issue,/overvoltage/);
    assert.equal(r.digital.sonar.length,0);
  });
}

test('buck current limiting reduces the terminal voltage at 1 ohm',()=>{
  const l=emptyBench();
  for(const k of ['batteryQuad','buck','resistor'])l.parts[k]={x:0,z:0};
  l.parts.resistor.resistance=1;
  l.wires=[['QUAD +','BUCK IN+'],['QUAD −','BUCK IN−'],['BUCK OUT+','R1 A'],['BUCK OUT−','R1 B']]
    .map(([a,b])=>({a,b,color:colors.Red}));
  const result=solveDC(l);
  assert.equal(result.fault,'');
  const buck=result.devices[1];
  assert.match(buck.issue,/Current limited/);
  assert.ok(Math.abs(buck.ma-3000)<1);
  assert.ok(Math.abs(buck.output!-3)<.001);
});
