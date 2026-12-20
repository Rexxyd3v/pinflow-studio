import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,place,rotatePart,removePart,parseBench,getSockets,jumperSeat,byId,type Layout} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {signals,type BoardDrive} from '../src/boards/boardSignals.ts';

function rig(key:string,reverse=false){
  const layout=emptyBench();
  const esp=key==='espDev'||key==='nodeMcu';
  const [ia,ib]=esp?[25,26]:[5,6];
  const drive:BoardDrive={key,outputs:1<<(reverse?ib:ia),driven:(1<<ia)|(1<<ib),
    ...(esp?{esp:{key,gpio:{[ia]:reverse?'low':'high',[ib]:reverse?'high':'low'}} as BoardDrive['esp']}: {})};
  const pins=signals(drive,0);
  layout.parts[key]={x:90,z:0};
  layout.parts.ttMotor={x:-70,z:0};
  layout.parts.driver={x:0,z:0};
  const v=key==='uno'?'5V':key==='nano'?'NANO 5V':key==='espDev'?'ESP VIN':'MCU 5V';
  const contact=(n:number)=>pins.contacts.find(p=>p.n===n)!.id;
  layout.wires=[[v,'DRV VCC'],[pins.ground,'DRV GND'],[contact(ia),'DRV A-IA'],[contact(ib),'DRV A-IB'],
    ['DRV A1','TT +'],['DRV A2','TT −']].map(([a,b])=>({a,b,color:'#ef4433'}));
  return {layout:parseBench(layout),drive,ia};
}
function run(layout:Layout,drive:BoardDrive,pwm?:Record<number,number>){
  let charge={};
  for(let i=0;i<75;i++){
    const result=solveDC(layout,0,0,undefined,undefined,undefined,{},charge,.02,undefined,undefined,[drive],pwm);
    assert.equal(result.fault,'');
    charge=result.charges;
    if(i===74)return result.devices;
  }
  throw Error();
}
for(const key of ['uno','nano','espDev','nodeMcu'])test(key+' L9110S forward, reverse, PWM, braking and loss of ground',()=>{
  const {layout,drive,ia}=rig(key);
  const speed=(d:BoardDrive,pwm?:Record<number,number>)=>run(layout,d,pwm).find(r=>r.kind==='ttMotor')!.rpm!;
  const full=speed(drive);
  assert.ok(full>130&&full<180,String(full));
  assert.ok(speed(rig(key,true).drive)<-130);
  const half=speed(drive,{[ia]:.5});
  assert.ok(half>40&&half<full*.6);
  assert.equal(speed(drive,{[ia]:0}),0);
  layout.wires.splice(1,1);
  assert.equal(speed(drive),0);
});
test('Independent channels, overcurrent at stall and reverse supply',()=>{
  const {layout,drive}=rig('uno');
  layout.parts.ttMotor2={x:-40,z:45,loadPercent:100};
  getSockets(layout);
  layout.wires.push(...[['D9','DRV B-IB'],['D10','DRV B-IA'],['DRV B1','TT2 +'],['DRV B2','TT2 −']].map(([a,b])=>({a,b,color:'#114477'})));
  drive.driven|=1536;drive.outputs|=512;
  const devices=run(parseBench(layout),drive);
  // At 5 V the bridge drops enough voltage to hold stall current just below 800 mA.
  assert.equal(devices.find(d=>d.key==='driver')!.issue,'');
  const supplied=structuredClone(layout);
  supplied.parts.batteryPair={x:155,z:20};
  supplied.wires[0].a='PAIR +';
  supplied.wires.push({a:'PAIR −',b:'GND 2',color:'#222222'});
  assert.match(run(parseBench(supplied),drive).find(d=>d.key==='driver')!.issue,/Channel B/);
  assert.equal(devices.find(d=>d.key==='ttMotor2')!.issue,'Stalled');
  assert.ok(devices.find(d=>d.key==='ttMotor')!.rpm!>100);
  layout.parts.ttMotor2.loadPercent=0;
  assert.ok(run(layout,drive).find(d=>d.key==='ttMotor2')!.rpm!<0);
  [layout.wires[0].a,layout.wires[1].a]=[layout.wires[1].a,layout.wires[0].a];
  assert.equal(run(layout,drive).find(d=>d.key==='ttMotor')!.rpm,0);
});
test('Wheel seats on shaft, rotates and moves with motor without losing wires',()=>{
  const {layout}=rig('uno');
  const attached=place(layout,'wheel',{x:-92,z:18})!;
  assert.equal(attached.parts.ttMotor.wheel,'wheel');
  const rotated=rotatePart(attached,'ttMotor')!;
  const moved=place(rotated,'ttMotor',{x:-78,z:12})!;
  assert.deepEqual(moved.parts.wheel,{x:-102.5,z:-10,turn:1});
  assert.deepEqual(parseBench(JSON.parse(JSON.stringify(moved))),moved);
  const seat=jumperSeat(moved.parts.ttMotor,byId.get('TT +')!);
  assert.equal(seat.y,28.23);
  assert.equal(seat.direction.z,1);
  assert.equal(removePart(moved,'wheel').parts.ttMotor.wheel,undefined);
  assert.equal(removePart(moved,'ttMotor').wires.length,4);
});

test('Opposite wheels stay coaxial through rotation and independent removal',()=>{
  const {layout}=rig('uno');
  const a=place(layout,'wheel',{x:-92,z:19})!;
  const b=place(a,'wheel2',{x:-92,z:-19})!;
  const rotated=parseBench(rotatePart(b,'ttMotor')!);
  assert.equal(rotated.parts.wheel2.turn,3);
  assert.equal(rotated.parts.wheel2.x,-45.5);
  const one=removePart(rotated,'wheel');
  assert.equal(one.parts.ttMotor.rearWheel,'wheel2');
  assert.equal(removePart(one,'wheel2').parts.ttMotor.rearWheel,undefined);
});

test('L9110S D1 follows each supply independently without any control signal',()=>{
  const layout=emptyBench();
  layout.parts.uno={x:0,z:0};
  layout.parts.driver={x:70,z:0};
  layout.parts.driver2={x:-70,z:0};
  layout.wires=[['5V','DRV VCC'],['GND 1','DRV GND'],['3V3','DRV2 GND'],['GND 2','DRV2 VCC']]
    .map(([a,b])=>({a,b,color:'#333333'}));
  const [on,reversed]=solveDC(layout).devices;
  assert.ok(Math.abs(on.indicatorMa!-3.15)<.001);
  assert.equal(reversed.indicatorMa,0);
  layout.wires.splice(1,1);
  assert.equal(solveDC(layout).devices[0].indicatorMa,0);
});

test('sustained L9110S output short heats the bridge and opens its drive stage',()=>{
  const {layout,drive}=rig('uno');
  layout.wires=layout.wires.filter(w=>!w.b.startsWith('TT '));
  layout.wires.push({a:'DRV A1',b:'DRV A2',color:'#ef4433'});
  const step=(state:Record<string,number>)=>solveDC(layout,0,0,undefined,{},undefined,{},state,10,undefined,undefined,[drive]);
  const hot=step({});
  assert.equal(hot.charges['driver:burned'],1);
  const after=step(hot.charges).devices.find(d=>d.key==='driver')!;
  assert.match(after.issue,/overheating/);
  assert.ok(after.ma<10);
  assert.deepEqual(after.channels,[0,0]);
});
