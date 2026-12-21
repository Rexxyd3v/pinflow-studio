import {readFileSync} from 'node:fs';
import {parseProject,serializeProject} from '../src/app/projects.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {colors,emptyBench} from '../src/circuit/bench.ts';
import {baudMatches,combined,partner} from '../src/simulation/hybrid.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';


for(const key of ['espDev','nodeMcu'])for(const avr of ['uno','nano']){
  test(avr+' ↔ '+key+' UART requires ground, crossed wires and voltage conversion',()=>{
    const layout=emptyBench();
    const add=(a:string,b:string)=>layout.wires.push({a,b,color:colors.Red});
    layout.parts[key]={x:60,z:0};
    layout.parts[avr]={x:0,z:0};
    const [gnd,rx,tx]=avr==='uno'?['GND','D0','D1']:['NANO GND1','NANO RX0','NANO TX1'];
    const [ground,input,output]=key==='espDev'?['ESP GND1','ESP RX0','ESP TX0']:['MCU GND1','MCU RX','MCU TX'];
    assert.equal(partner(layout,avr),key==='espDev'?'esp32':'nodemcu');
    const cpu=espFirmware(key);
    const route=()=>cpu.circuit(layout,new Set(),false,undefined,{key:avr,firmware:true,outputs:0,driven:0}).uart!;
    add(rx,output);
    assert.equal(route().toAvr,false);
    add(gnd,ground);
    assert.equal(route().toAvr,true);
    add(tx,input);
    assert.match(route().status,/overvoltage/);
    assert.equal(route().toEsp,false);
    layout.wires.pop();
    layout.parts.resistor={x:0,z:40,resistance:1000};
    layout.parts.resistor2={x:20,z:40,resistance:2000};
    add(tx,'R1 A');add('R1 B',input);
    assert.equal(route().toEsp,false);
    add('R2 A',input);add('R2 B',gnd);
    assert.equal(route().toEsp,true);
    layout.parts.resistor2.resistance=330;
    assert.equal(route().toEsp,false);
    add(input,output);
    assert.equal(route().toAvr,false);
  });
}
test('hybrid GPIO follows live voltage on a common ground in both directions',()=>{
  const layout=emptyBench();
  layout.parts.uno={x:0,z:0};layout.parts.espDev={x:60,z:0};
  const cpu=espFirmware('espDev');
  const run=(bit:number)=>cpu.circuit(layout,new Set(),false,undefined,{key:'uno',firmware:true,outputs:bit<<5,driven:1<<5});
  layout.wires=[['D4','ESP D23'],['D5','R1 A'],['R1 B','ESP D21'],['R2 A','ESP D21'],['R2 B','GND']].map(([a,b])=>({a,b,color:colors.Red}));
  layout.parts.resistor={x:0,z:40,resistance:1000};
  layout.parts.resistor2={x:20,z:40,resistance:2000};
  cpu.receive(['gpio 23 1','direction 23 1']);
  assert.ok(!run(0).digital.nets.some(n=>n.pins.includes(4)&&n.level));
  layout.wires.push({a:'GND',b:'ESP GND2',color:colors.Red});
  assert.ok(run(1).digital.nets.some(n=>n.pins.includes(4)&&n.level));
  assert.ok(run(1).levels.includes(21));
  assert.ok(!run(0).levels.includes(21));
  cpu.receive(['gpio 23 0']);
  assert.ok(run(0).digital.nets.some(n=>n.pins.includes(4)&&n.level===false));
});
test('UART tolerates clock rounding and actuator channels stay separate',()=>{
  assert.ok(baudMatches(117647,115942));
  assert.ok(baudMatches(117647,115200)); // Uno double-speed UART and the 2WD USB controller
  assert.ok(!baudMatches(9600,115200));
  assert.ok(!baudMatches(0,0));
  assert.deepEqual(combined({9:1200},{9:1700}),{9:1200,73:1700});
});

test('hybrid example restores both sketches and its actual breadboard UART wiring',()=>{
  const raw=readFileSync(new URL('../examples/hybrid-uno-esp32.pinflow.json',import.meta.url),'utf8');
  const project=parseProject(raw);
  const copy=parseProject(serializeProject({...project,circuit:project.circuit!,view:'circuit'}));
  assert.deepEqual(copy.hybrid,project.hybrid);
  assert.match(copy.hybrid!.code,/PING/);
  assert.match(copy.code!,/ECHO:/);
  const {uart}=espFirmware('espDev').circuit(copy.circuit!,new Set(),false,undefined,
    {key:'uno',firmware:true,outputs:0,driven:0});
  assert.ok(uart?.toEsp && uart.toAvr);
  assert.throws(()=>parseProject(JSON.stringify({...copy,hybrid:{...copy.hybrid,board:'nodemcu'}})),/hybrid/);
});
