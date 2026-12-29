import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as Blockly from 'blockly';
import {colors,emptyBench,parseBench} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {restartMotion} from '../src/robotics/robotMotion.ts';
import {boards,pinError,supportedBoards} from '../src/boards/boards.ts';
import {setPinTarget} from '../src/editor/blocks.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';
import {peripheralHeaders} from '../src/boards/esp/peripheralHeaders.ts';
import {directoryChildren} from '../src/storage/sdBridge.ts';
import {motionBudget} from '../src/circuit/scene/motionQuality.ts';

for(const shared of ['isolated','ground','both'])test('Simulated U2 short with '+shared+' supply connections',()=>{
  const layout=emptyBench();
  Object.assign(layout.parts,{uno:{x:0,z:0},uno2:{x:300,z:0},servo:{x:-80,z:0}});
  const wire=(a:string,b:string)=>layout.wires.push({a,b,color:colors.Red});
  wire('D9','SERVO SIG');wire('5V','SERVO VCC');wire('GND','SERVO GND');
  if(shared!=='isolated')wire('GND 1','U2 GND 1');
  const run=()=>solveDC(parseBench(layout),0,0,undefined,{},undefined,{},{},undefined,undefined,undefined,
    [{key:'uno',outputs:512,driven:512},{key:'uno2',outputs:0,driven:0}]);
  assert.equal(run().servos[0].volts,5);
  if(shared==='both')wire('IOREF','U2 IOREF');
  wire('U2 5V','U2 GND');
  const r=run();
  assert.match(r.fault,/Short circuit/);
  if(shared!=='both')assert.equal(r.faultSource,'uno2');
  assert.equal(r.solverFault,'');
  assert.equal(r.ports.get('uno2')?.digital.avcc,0);
  assert.equal(r.ports.get('uno')?.digital.avcc,shared==='both'?0:5);
  assert.equal(r.servos[0].volts,shared==='both'?0:5);
  layout.wires.pop();
  assert.equal(run().fault,'');
  assert.equal(run().ports.get('uno2')?.digital.avcc,5);
});

test('Conflicting 3.3 and 5 V rails do not take down a third controller',()=>{
  const l=emptyBench();
  Object.assign(l.parts,{uno:{x:0,z:0},uno2:{x:100,z:0},uno3:{x:200,z:0}});
  for(const [a,b] of [['5V','U2 3V3'],['GND','U2 GND'],['GND 1','U3 GND']])l.wires.push({a,b,color:colors.Red});
  const r=solveDC(parseBench(l));
  assert.match(r.fault,/Short circuit/);
  assert.deepEqual(r.uno.map(p=>p.power),[false,false,true]);
});

test('Editing another component preserves vehicle motion until the pose no longer fits',()=>{
  const a=emptyBench(),b=emptyBench();
  a.parts.chassisTwo={x:0,z:0};b.parts.chassisTwo={x:0,z:0};
  b.parts.led={x:200,z:80};
  const pose={x:410,z:-200,angle:.3};
  assert.equal(restartMotion(a,b,'chassisTwo',pose),false);
  b.matSize='180x120';
  assert.equal(restartMotion(a,b,'chassisTwo',pose),false);
  b.matSize='60x40';
  assert.equal(restartMotion(a,b,'chassisTwo',pose),true);
  b.matSize='full';b.parts.chassisTwo.turn=1;
  assert.equal(restartMotion(a,b,'chassisTwo',pose),true);
});

test('Busy scenes lower moving resolution only after sustained load, and recover',()=>{
  const budget=motionBudget(1,false);
  assert.equal(budget(true,240,true),1);
  for(let i=0;i<24;i++)budget(true,50,true);
  assert.ok(budget(true,51,true)<.75);
  assert.equal(budget(false,80,true),1);
});

test('Serial text does not trigger an ESP panic without a crash report',()=>{
  const cpu=espFirmware('espDev');
  const send=(text:string)=>cpu.receive([...Buffer.from(text)].map(c=>'serial '+c.toString(16).padStart(2,'0')));
  assert.equal(send('Test: Guru Meditation Error: 0 errors\n').panic,false);
  assert.equal(send("Guru Meditation Error: Core  1 panic'ed (LoadProhibited).\n").panic,false);
  assert.equal(send("Core  1 register dump:\n").panic,true);
});

test('Inactive first include cannot hide active ESP SD or camera declarations',()=>{
  const output=peripheralHeaders('#if 0\n#include <SD.h>\n#include <esp_camera.h>\n#else\n#include <SD_MMC.h>\n#include <esp_camera.h>\n#endif','storage','sensor');
  for(const part of output.split('#else')){
    assert.ok(part.includes('storage')&&part.includes('sensor'));
    assert.match(part,/#ifndef PINFLOW_SIM_STORAGE_INCLUDED/);
    assert.match(part,/#ifndef PINFLOW_SIM_CAMERA_INCLUDED/);
  }
});

test('SD enumerates empty folders, inferred parents and regular files without skipping siblings',()=>{
  const entries=[{name:'empty',directory:true},{name:'data/sub/a.txt'},{name:'Data/B.txt'},{name:'last.txt'}];
  assert.deepEqual(directoryChildren(entries,''),['empty','data','last.txt']);
  assert.deepEqual(directoryChildren(entries,'data'),['data/sub','data/B.txt']);
  assert.deepEqual(directoryChildren(entries,'DATA/sub'),['DATA/sub/a.txt']);
  assert.deepEqual(directoryChildren(entries,'empty'),[]);
});

test('Block pin dropdowns start valid for every board while invalid imports remain visible',()=>{
  const w=new Blockly.Workspace();
  try{
    for(const id of supportedBoards){
      setPinTarget(w,id);
      for(const [type,use] of [['pf_pwm','pwm'],['pf_high','output'],['pf_analog','analog']] as const){
        const b=w.newBlock(type);
        const f=b.getField('PIN') as Blockly.FieldDropdown;
        assert.equal(pinError(boards[id],f.getValue()!,use),undefined);
        for(const [,pin] of f.getOptions(false))assert.equal(pinError(boards[id],pin,use),undefined);
      }
      const sonar=w.newBlock('pf_distance');
      assert.notEqual(sonar.getFieldValue('TRIG'),sonar.getFieldValue('ECHO'));
    }
    setPinTarget(w,'esp32cam');
    const bus=w.newBlock('pf_lcd_bus');
    assert.deepEqual(['SDA','SCL'].map(n=>bus.getFieldValue(n)),['13','14']);
    const pwm=w.newBlock('pf_pwm');
    pwm.setFieldValue('9','PIN');
    assert.equal(pwm.getFieldValue('PIN'),'9');
  }finally{w.dispose();}
});
