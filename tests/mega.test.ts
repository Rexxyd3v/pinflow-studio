import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {boards} from '../src/boards/boards.ts';
import {decodeUno} from '../src/boards/avr/uno.ts';
import {boardFrame} from '../src/simulation/simulationFrame.ts';
import {createProject,parseProject,serializeProject} from '../src/app/projects.ts';
import {getSockets,emptyBench,initial,colors,parseBench,pin,type Layout} from '../src/circuit/bench.ts';
import {connectedNet,solveDC} from '../src/electronics/dc.ts';
import {boardIndicatorOn,signals,type BoardDrive} from '../src/boards/boardSignals.ts';
import {boardFor} from '../src/editor/sketchTabs.ts';

const drive:BoardDrive={key:'mega',outputs:0,driven:0};
test('Uno and Mega idle serial indicators retain their lens colour without a UART sample',()=>{
  for(const name of ['TX','RX']){
    assert.equal(boardIndicatorOn(name,true,true),false);
    assert.equal(boardIndicatorOn(name,true,true,drive),false);
    assert.equal(boardIndicatorOn(name,false,true,{...drive,tx:true,rx:true}),false);
    assert.equal(boardIndicatorOn(name,true,false,{...drive,tx:true}),name==='TX');
    assert.equal(boardIndicatorOn(name,true,false,{...drive,rx:true}),name==='RX');
  }
  assert.equal(boardIndicatorOn('ON',true,false),true);
  assert.equal(boardIndicatorOn('L',true,false),false);
  assert.equal(boardIndicatorOn('L',true,true),true);
});
function solve(l:Layout,drives=[drive]){
  return solveDC(l,0,0,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,drives);
}
function bench(){
  const layout=emptyBench();
  layout.parts.mega={x:-75,z:0};
  return layout;
}
test('Mega CAD headers, unique IDs for copies and circuit round trip',()=>{
  const l=bench();
  l.parts.mega2={x:75,z:0};
  const sockets=getSockets(l).filter(s=>s.part.startsWith('mega'));
  assert.equal(new Set(sockets.map(s=>s.id)).size,182);
  for(const [name,x,y] of [['D22',93.98,48.26],['D53',96.52,10.16],['A15',91.44,2.54],['D21',86.36,50.8]] as const){
    const pad=sockets.find(s=>s.id===pin('mega2',name))!;
    assert.ok(Math.abs(pad.x+50.8-x)<.001&&Math.abs(26.67-pad.z-y)<.001);
  }
  l.wires=[{a:'MEGA D53',b:'MEGA2 A15',color:colors.Blue}];
  const p=parseProject(serializeProject({...createProject('Dual Mega','mega'),activePart:'mega2',circuit:l}));
  assert.equal(p.boardConfiguration.fqbn,boards.mega.fqbn);
  assert.equal(boardFor(p.activePart!),'mega');
  assert.deepEqual(p.circuit!.wires,l.wires);
});
test('Both R3 meshes use tin-plated headers and have no brass or gold contacts',()=>{
  for(const board of ['arduino-mega-2560-r3','arduino-uno-r3-dip']){
    const bytes=readFileSync('PinFlow-3D/'+board+'.glb');
    const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
    const mats=json.materials.map((m:{name:string})=>m.name);
    assert.ok(mats.includes('Tin plated contacts'));
    assert.ok(!mats.some((m:string)=>/brass|gold/i.test(m)));
  }
});
test('Mega upper flash pages decode without wrapping into the reset vector',()=>{
  const hex=':020000040003F7\n:020000003412B8\n:00000001FF';
  const program=decodeUno(hex,true);
  assert.equal(program[0],0);
  assert.equal(program[0x18000],0x1234);
  assert.throws(()=>decodeUno(hex));
});
test('D53 switches the external LED without driving D21 or the next board',()=>{
  const l=structuredClone(initial);
  l.parts.uno.hidden=true;
  l.parts.mega={x:-43,z:0};
  l.wires[0].a='MEGA D53';
  l.wires[2].b='MEGA GND 4';
  l.wires[2].a='BB A12';
  for(const level of [1,2]){
    const extended=Array(38).fill(0);
    extended[53-32]=level;
    const b={...drive,extended};
    const data=solve(parseBench(l),[b]);
    assert.equal(data.readings[0].state,level===2?'On':'Off');
    assert.equal(signals(b,0).contacts[21].output,false);
    assert.equal(data.uno[0].contacts.length,70);
    const {pwm}=boardFrame([{key:'mega',state:{...b,ms:0,pwm:{69:.5}}},{key:'uno',state:{...drive,ms:0,pwm:{5:.2}}}]);
    assert.equal(pwm[signals(b,0).contacts[69].channel],.5);
    assert.equal(pwm[signals({...drive,key:'uno'},1).contacts[5].channel],.2);
  }
});
test('Mega LCD uses D20/21, A15 reads 3.3V, and ICSP aliases the SPI pins',()=>{
  const l=bench();
  l.parts.lcd={x:57,z:0};
  l.wires=[['5V 1','LCD VCC'],['GND 3','LCD GND'],['D20','LCD SDA'],['D21','LCD SCL'],['3V3','MEGA A15']]
    .map(([a,b])=>({a:pin('mega',a),b,color:colors.Blue}));
  const dc=solve(parseBench(l));
  assert.equal(dc.ports.get('mega')!.bus.lcd,'ready');
  assert.equal(dc.ports.get('mega')!.digital.analog![15],3.3);
  for(const [id,n] of [['MISO',50],['MOSI',51],['SCK',52]])
    assert.ok(connectedNet(dc.links,'MEGA ICSP '+id).has('MEGA D'+n));
  l.wires[2].a='MEGA A4';
  assert.notEqual(solve(l).ports.get('mega')!.bus.lcd,'ready');
});
test('Auxiliary UARTs use independent TX/RX pairs on Mega',()=>{
  const l=bench();
  l.parts.uno={x:51,z:0};
  const aux=Array.from({length:3},()=>({listening:true,baud:9600}));
  for(let port=1;port<=3;port++){
    l.wires=[['GND','GND'],['D'+(20-port*2),'D0'],['D'+(21-port*2),'D1']].map(([a,b])=>({a:pin('mega',a),b,color:colors.Blue}));
    const {routes}=solve(l,[{...drive,aux},{...drive,key:'uno'}]);
    assert.equal(routes.length,2);
    assert.ok(routes.every(r=>!r.issue));
    assert.equal(routes.find(r=>r.from==='mega')?.fromPort,port);
    assert.equal(routes.find(r=>r.to==='mega')?.toPort,port);
  }
});
