import test from 'node:test';
import assert from 'node:assert/strict';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';
import {emptyBench} from '../src/circuit/bench.ts';

for(const key of ['espDev','nodeMcu','wroomU']) test(key+' firmware GPIO and UART bridge',()=>{
  const board=emptyBench();
  board.parts[key]={x:0,z:0};
  const cpu=espFirmware(key);
  const sample=cpu.receive(['gpio 11 1','direction 11 1','gpio 23 1','direction 23 1','baud 115942','serial 4f','serial 4b']);
  assert.deepEqual(sample.esp.gpio,{'23':'high'});
  assert.equal(sample.text,'OK');
  assert.equal(sample.baud,115942);
  cpu.writeBytes(Uint8Array.of(0,255,10));
  const state=cpu.circuit(board,new Set());
  assert.ok(state.levels.includes(23));
  assert.ok(state.input.endsWith('00ff0a\n'));
  assert.equal(cpu.circuit(board,new Set()).input,'');
  assert.deepEqual(cpu.receive(['direction 23 0']).esp.gpio,{});
  board.parts[key].usb=false;
  assert.throws(()=>cpu.circuit(board,new Set()),/power/);
});

import {hasLegacyEsp} from '../src/circuit/bench.ts';
import {supportedBoards} from '../src/boards/boards.ts';
test('Only AVR and ESP32 targets are available and legacy detection ignores hidden parts',()=>{
  assert.deepEqual(supportedBoards,['uno','nano','mega','esp32','nodemcu','wroom32u','esp32cam']);
  const l=emptyBench();
  l.parts.nodeWifi={x:0,z:0,hidden:true};
  assert.equal(hasLegacyEsp(l),false);
  l.parts.nodeWifi2={x:40,z:10};
  assert.equal(hasLegacyEsp(l),true);
  assert.equal(hasLegacyEsp(undefined),false);
});
