import test from 'node:test';
import assert from 'node:assert/strict';
import {buildStage} from '../src/app/buildStage.ts';

test('Arduino build stages follow the compiler and ignore diagnostic text',()=>{
  assert.deepEqual(buildStage('Waiting for the compiler…\n'),{phase:'waiting',percent:5});
  assert.deepEqual(buildStage('Checking arduino:avr…\n'),{phase:'checking',percent:10});
  assert.deepEqual(buildStage('Compiling arduino:avr:uno (core 1.8.8)…\n'),{phase:'compiling',percent:25});
  assert.deepEqual(buildStage('Sketch uses 1524 bytes (4%) of program storage space.'),{phase:'finishing',percent:90});
  assert.equal(buildStage('example.ino:2:3: error: Compiling failed'),undefined);
});

test('simulation builds report the compiler, linker and image packer separately',()=>{
  for(const line of ['Compiling ESP32 simulation firmware…','Compiling with verified ESP32 core…',
    'Compiling UNO R4 WiFi compatibility simulation (QEMU)…']){
    assert.equal(buildStage(line)?.phase,'compiling');
  }
  assert.equal(buildStage('Linking simulation firmware… (compile 320 ms)')?.phase,'linking');
  assert.equal(buildStage('Packing simulation image… (link 810 ms)')?.phase,'packing');
  assert.equal(buildStage('Firmware compiled in 37558 ms\n')?.phase,'finishing');
  assert.equal(buildStage('Firmware cache hit (18 ms)'),undefined);
});
