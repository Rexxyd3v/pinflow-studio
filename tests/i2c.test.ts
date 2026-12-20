import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProject} from '../src/app/projects.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {WireHub,wireCommand,wireEvent,type WireCommand} from '../src/simulation/i2c.ts';
import type {BoardDrive} from '../src/boards/boardSignals.ts';

function setup(variant='avr'){
  const l=parseProject(readFileSync('examples/i2c-'+variant+'.pinflow.json','utf8')).circuit!;
  const avr={key:'uno',driven:0,outputs:0,pullups:3<<18};
  const esp={key:'espDev',gpio:{21:'up',22:'up'} as const,sda:21,scl:22};
  const boards:BoardDrive[]=[avr,variant==='avr'?{...avr,key:'nano',address:18}:{key:'espDev',driven:0,outputs:0,esp,address:18}];
  const run=()=>solveDC(l,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,boards).wireLinks;
  return {l,boards,run};
}
test('Wire follows Uno SDA/SCL aliases, requires GND and rejects swapped pins',()=>{
  const {l,run}=setup();
  l.wires[0].a='SDA';l.wires[1].a='SCL';
  assert.deepEqual(run(),[{from:'uno',to:'nano',address:18,issue:''}]);
  [l.wires[0].b,l.wires[1].b]=[l.wires[1].b,l.wires[0].b];
  assert.match(run()[0].issue,/swapped/);
  l.wires.pop();
  assert.match(run()[0].issue,/common GND/);
});
test('ESP Wire follows custom pins and detects unsafe pull-up voltage',()=>{
  const {l,boards,run}=setup('reverse');
  assert.equal(run()[0].issue,'');
  boards[1].esp!.sda=19;
  assert.match(run()[0].issue,/check SDA/);
  boards[1].esp!.sda=21;
  l.wires=l.wires.filter(w=>w.a!=='ESP 3V3');
  assert.match(run()[0].issue,/overvoltage/);
});
test('duplicate target address and output contention do not silently select a device',()=>{
  const {l,boards,run}=setup();
  l.parts.uno2={x:42,z:70};boards.push({...boards[0],key:'uno2',address:18});
  for(const pad of ['A4','A5','GND'])l.wires.push({a:pad,b:'U2 '+pad,color:'#111111'});
  assert.match(run().find(r=>r.from==='uno')!.issue,/duplicate/);
  boards[0].driven=1<<18;
  assert.match(run()[0].issue,/driving/);
});
test('I²C transactions reject stale replies, incorrect targets and missing addresses',()=>{
  const messages:[string,WireCommand][]=[];
  const hub=new WireHub((key,msg)=>messages.push([key,msg]));
  const call={id:7,address:18,read:1,data:[40]};
  hub.receive('uno',{call});
  assert.deepEqual(messages.pop(),['uno',{result:{id:7,data:null}}]);
  hub.update(setup().run());
  hub.receive('uno',{call});
  assert.deepEqual(messages.pop(),['nano',{serve:{...call,id:1}}]);
  hub.receive('other',{reply:{id:1,data:[5]}});
  assert.equal(messages.length,0);
  hub.receive('nano',{reply:{id:1,data:[41,42]}});
  assert.deepEqual(messages.pop(),['uno',{result:{id:7,data:[41]}}]);
  hub.receive('uno',{call});hub.remove('nano');
  assert.deepEqual(messages.pop(),['uno',{result:{id:7,data:null}}]);
  hub.receive('nano',{reply:{id:2,data:[77]}});
  assert.equal(messages.length,1);
});
test('QEMU mailbox preserves binary bytes, empty acknowledgements and NACKs',()=>{
  const call={id:9,address:18,read:3,data:[0,128,255]};
  assert.equal(wireCommand({serve:call}),'wire-serve 9 18 3 0080ff\n');
  assert.deepEqual(wireEvent('wire-call 9 18 3 0080ff'),{call});
  assert.deepEqual(wireEvent('wire-reply 9 -'),{reply:{id:9,data:[]}});
  assert.deepEqual(wireEvent('wire-reply 9 nack'),{reply:{id:9,data:null}});
});
