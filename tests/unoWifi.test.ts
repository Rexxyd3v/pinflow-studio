import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyBench,getSockets,pin,parseBench} from '../src/circuit/bench.ts';
import {boards,isAvr} from '../src/boards/boards.ts';
import {boardFor} from '../src/editor/sketchTabs.ts';
import {matrixPacket,r4Channels,r4Signals,r4SimulationSource,r4Pins} from '../src/boards/unoWifi.ts';
import {solveDC,connectedNet} from '../src/electronics/dc.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';
import {boardFrame} from '../src/simulation/simulationFrame.ts';

test('R4 shield sockets, independent boards and 5V supply',()=>{
  const l=emptyBench();
  l.parts.unoWifi={x:0,z:0};
  l.parts.unoWifi2={x:100,z:0,usb:false};
  assert.equal(boardFor('unoWifi2'),'unoWifi');
  assert.equal(isAvr('unoWifi'),false);
  assert.equal(boards.unoWifi.fqbn,'arduino:renesas_uno:unor4wifi');
  const pins=getSockets(l).filter(s=>s.part.startsWith('unoWifi'));
  assert.equal(new Set(pins.map(p=>p.id)).size,74);
  assert.ok(pins.some(s=>s.id===pin('unoWifi2','D13')));
  const result=solveDC(parseBench(l));
  assert.equal(result.uno.find(b=>b.key==='unoWifi')?.limit,8);
  assert.equal(result.uno.find(b=>b.key==='unoWifi')?.volts,5);
  assert.equal(result.uno.find(b=>b.key==='unoWifi2')?.enabled,false);
  assert.ok(connectedNet(result.links,'R4 SDA').has('R4 A4'));
  assert.ok(connectedNet(result.links,'R4 ICSP SCK').has('R4 D13'));
});
test('R4 QEMU compatibility remaps GPIO, ADC and PWM without changing hardware sketch',()=>{
  assert.equal(new Set(r4Pins).size,20);
  const l=emptyBench();
  l.parts.unoWifi={x:0,z:0};
  getSockets(l);
  l.wires=[{a:'R4 5V',b:'R4 A0',color:'#ff0000'},{a:'R4 GND',b:'R4 D2',color:'#111111'}];
  const cpu=espFirmware('unoWifi');
  const {esp}=cpu.receive(['mode 18 2 0 0','gpio 18 1','mode 2 5 0 0']);
  const state={...r4Signals(esp.gpio),ms:1};
  assert.equal(state.outputs,8192);
  assert.equal(state.pullups,4);
  assert.deepEqual(r4Channels({26:.5}),{9:.5});
  const {drives}=boardFrame([{key:'unoWifi',state}]);
  const result=solveDC(l,0,0,undefined,{},undefined,{},undefined,undefined,undefined,undefined,drives);
  const {input}=cpu.exchange(result);
  assert.match(input,/sensor 32 3300 /);
  assert.match(input,/sensor 2 0 1 /);
  const code=readFileSync('examples/UnoR4WiFi/UnoR4WiFi.ino','utf8');
  assert.match(code,/<WiFiS3.h>/);
  assert.match(r4SimulationSource(code),/PinFlowR4.h/);
  // Resetting the line number before a global array can make Arduino's
  // auto-generated function prototypes land inside its initializer.
  assert.doesNotMatch(r4SimulationSource(code),/^#line/m);
});
test('R4 LED frames preserve all 96 bits and do not consume network traffic',()=>{
  const frame='8abcdeff0123456789000001';
  assert.equal(matrixPacket('radio '+Buffer.from('r4led|'+frame).toString('hex')),frame);
  assert.equal(matrixPacket('radio 1234'),undefined);
  assert.equal(boardFrame([{key:'unoWifi',state:{matrix:frame,ms:0,driven:0,outputs:0}}]).drives[0].matrix,frame);
});
