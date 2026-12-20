import {CPU,spiConfig,portBConfig} from 'avr8js';
import {installSpi} from '../src/boards/avr/avrSpi.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProject} from '../src/app/projects.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {SpiHub,spiBus,spiCommand,spiEvent,type SpiCall,type SpiCommand,type SpiTarget} from '../src/simulation/spi.ts';
import type {BoardDrive} from '../src/boards/boardSignals.ts';

const avr={sck:13,mosi:11,miso:12,cs:10,mode:0,lsb:false};
const esp={sck:18,mosi:23,miso:19,cs:5,mode:0,lsb:false};
function setup(variant='avr'){
  const layout=parseProject(readFileSync('examples/spi-'+variant+'.pinflow.json','utf8')).circuit!;
  const source=variant==='avr'?'uno':'espDev';
  const dest=variant==='avr'?'nano':variant==='esp'?'espDev2':'uno';
  const boards:BoardDrive[]=[source,dest].map(key=>({key,outputs:0,driven:0,
    esp:key.startsWith('esp')?{key,sda:21,scl:22,gpio:{}}:undefined}));
  const pins=variant==='avr'?avr:esp;
  const call:SpiCall={...pins,id:1,hz:500000,byte:40,low:[pins.cs]};
  const targets=new Map<string,SpiTarget>([[dest,variant==='esp'?esp:avr]]);
  const bus=()=>spiBus(solveDC(layout,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,boards).spi);
  const check=()=>bus()(source,call,targets);
  return {layout,source,dest,call,targets,boards,bus,check};
}

test('SPI examples use real pin nets and require CS low and common ground',()=>{
  for(const name of ['avr','hybrid','esp']){
    const {dest,call,check,layout}=setup(name);
    assert.equal(check().to,dest);
    assert.equal(check().issue,'');
    const saved=call.low;
    call.low=[];
    assert.equal(check().to,undefined);
    call.low=saved;
    layout.wires=layout.wires.filter(w=>!w.b.includes('GND'));
    assert.match(check().issue,/GND/);
  }
});
test('SPI checks the Uno MISO divider and rejects overvoltage on an ESP input',()=>{
  const {check,layout}=setup('hybrid');
  layout.parts.resistor2.resistance=10000;
  assert.match(check().issue,/overvoltage/);
  layout.parts.resistor2.resistance=200;
  assert.match(check().issue,/too low/);
});
test('SPI validates MOSI, SCK, clock rate, data mode, shorts and MISO return',()=>{
  const {check,layout,call}=setup();
  call.hz=8000000;assert.match(check().issue,/fast/);
  call.hz=500000;call.mode=3;assert.match(check().issue,/mode/);
  call.mode=0;
  layout.wires.push({a:'D11',b:'D13',color:'#111111'});
  assert.match(check().issue,/short/);
  layout.wires.pop();
  layout.wires=layout.wires.filter(w=>w.a!=='D12');
  assert.equal(check().noReturn,true);
  layout.wires=layout.wires.filter(w=>w.a!=='D11');
  assert.match(check().issue,/MOSI/);
  layout.wires=layout.wires.filter(w=>w.a!=='D13');
  assert.match(check().issue,/SCK/);
});
test('SPI can choose one of two targets and refuses contention',()=>{
  const {check,layout,call,targets,boards}=setup();
  layout.parts.uno2={x:25,z:90};
  boards.push({key:'uno2',driven:0,outputs:0});
  targets.set('uno2',avr);
  for(const name of ['D11','D12','D13','GND','D10'])
    layout.wires.push({a:name==='D10'?'D9':name,b:'U2 '+name,color:'#000000'});
  assert.equal(check().to,'nano');
  call.low=[9];assert.equal(check().to,'uno2');
  call.low=[9,10];assert.match(check().issue,/multiple targets/);
});
test('SPI reverses bits on both lines, ignores stale answers and releases stopped peers',()=>{
  const {call,bus}=setup();
  const messages:[string,SpiCommand][]=[];
  const hub=new SpiHub((key,msg)=>messages.push([key,msg]));
  hub.receive('nano',{target:avr},bus());
  call.lsb=true;call.byte=1;
  hub.receive('uno',{call},bus());
  assert.deepEqual(messages.pop(),['nano',{shift:{id:1,byte:128}}]);
  hub.receive('other',{reply:{id:1,byte:1}},bus());
  assert.equal(messages.length,0);
  hub.receive('nano',{reply:{id:1,byte:64}},bus());
  assert.deepEqual(messages.pop(),['uno',{result:{id:1,byte:2}}]);
  hub.receive('uno',{call},bus());
  hub.remove('nano');
  assert.deepEqual(messages.pop(),['uno',{result:{id:1,byte:255}}]);
  hub.receive('nano',{reply:{id:2,byte:3}},bus());
  assert.equal(messages.length,1);
});
test('QEMU SPI messages decode custom pins, mode and CS above GPIO31',()=>{
  const pins=(5<<24)|(18<<16)|(19<<8)|23;
  assert.deepEqual(spiEvent('spi-target 1 0 '+pins+' 0'),{target:esp});
  const event=spiEvent('spi-call 5 42 '+pins+' 7 1000000 32 2');
  assert.ok(event&&'call' in event);
  assert.deepEqual(event.call.low,[5,33]);
  assert.equal(event.call.mode,3);
  assert.equal(event.call.lsb,true);
  assert.equal(spiCommand({result:{id:5,byte:0}}),'spi-result 5 0\n');
  assert.equal(spiEvent('spi-reply 1 256'),undefined);
});

test('AVR target holds the original MISO byte while firmware loads the next response',()=>{
  const cpu=new CPU(new Uint16Array(64));
  const replies:number[]=[];
  const port:import('../src/simulation/spi.ts').SpiPort={send:e=>{if('reply' in e)replies.push(e.reply.byte);}};
  installSpi(cpu,port,()=>[]);
  cpu.data[portBConfig.DDR]=0x10;
  cpu.writeData(spiConfig.SPCR,0x40);
  cpu.writeData(spiConfig.SPDR,7);
  port.receive!({shift:{id:1,byte:40}});
  assert.equal(cpu.readData(spiConfig.SPDR),40);
  assert.deepEqual(replies,[]);
  cpu.writeData(spiConfig.SPDR,41);
  cpu.cycles+=512;cpu.tick();
  assert.deepEqual(replies,[7]);
  port.receive!({shift:{id:2,byte:0}});
  cpu.cycles+=512;cpu.tick();
  assert.deepEqual(replies,[7,41]);
});
