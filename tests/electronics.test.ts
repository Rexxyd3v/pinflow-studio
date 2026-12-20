import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,parseBench,type Layout} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {cellVoltage,initialCapacity,motorThermal} from '../src/electronics/electronics.ts';
import {advanceMotor} from '../src/electronics/powerParts.ts';
const at={x:0,z:0};
function fixture(parts:Layout['parts'],wires:string[][]):Layout{
 return {parts,wires:wires.map(([a,b])=>({a,b,color:'#123456'}))};
}
test('GPIO voltage droops under load and opposing outputs have finite overload current',()=>{
 const l=fixture({uno:at,resistor:{...at,resistance:100}},[['D3','R1 A'],['R1 B','GND']]);
 const r=solveDC(l,8,8);
 assert.ok(Math.abs(r.uno[0].contacts[3].ma-40)<.01);
 assert.match(r.uno[0].issue,/overload/);
 const opposed=fixture({uno:at,uno2:at},[['D3','U2 D3'],['GND','U2 GND']]);
 const boards=[{key:'uno',outputs:8,driven:8},{key:'uno2',outputs:0,driven:8}];
 const both=solveDC(opposed,0,0,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,boards);
 assert.ok(both.uno.every(b=>Math.abs(b.contacts[3].ma-100)<.01));
});
test('Battery charge controls open-circuit voltage and load causes recoverable sag',()=>{
 assert.equal(cellVoltage(.6),3.7);assert.equal(cellVoltage(1),4.2);
 assert.equal(initialCapacity({...at,capacityMah:2000,chargePercent:60}),1200);
 const l=fixture({battery:{...at,chargePercent:100},resistor:{...at,resistance:4}},[['BAT +','R1 A'],['BAT −','R1 B']]);
 let charge={};let r=solveDC(l);
 const initial=r.devices[0].volts;
 for(let i=0;i<80;i++){r=solveDC(l,0,0,undefined,undefined,undefined,undefined,charge);charge=r.charges;}
 assert.ok(r.devices[0].volts<initial);
 assert.ok(r.devices[0].soc!<100);
 assert.ok(r.devices[0].sag!>0);
 const loaded=r.devices[0].volts;
 const open={...l,wires:[]};
 const recovered=solveDC(open,0,0,undefined,undefined,undefined,undefined,charge);
 assert.ok(recovered.devices[0].volts>loaded);
 assert.ok(parseBench({...emptyBench(),parts:{...emptyBench().parts,...l.parts}}));
});
test('Motor current produces torque and inertia, while winding heat increases and cools',()=>{
 const reading={key:'ttMotor',kind:'ttMotor' as const,volts:5,ma:1000,issue:''};
 const rpm=advanceMotor(reading,{},.02,0,true);
 assert.ok(rpm>0&&rpm<30);
 const temp=motorThermal(25,1.25,4,35);
 assert.ok(temp>100);
 assert.ok(motorThermal(temp,0,4,35)<temp);
 const stalled={...reading,issue:''};
 advanceMotor(stalled,{},.02,100,true);
 assert.equal(stalled.rpm,0);
 assert.ok(stalled.stalled);
 const l=fixture({uno:at,ttMotor:at},[['5V','TT +'],['GND','TT −']]);
 const failed=solveDC(l,0,0,undefined,undefined,undefined,undefined,{'ttMotor:burned':1,'ttMotor:temperature':160});
 assert.match(failed.devices[0].issue,/overheating/);
 assert.ok(Math.abs(failed.devices[0].ma)<.01);
});
test('An unpowered Uno releases its outputs and asserts reset, and recovers with power',()=>{
 const l=fixture({uno:{...at,usb:false},battery:at,resistor:{...at,resistance:.1}},
 [['BAT +','5V'],['BAT −','GND'],['BAT +','R1 A'],['BAT −','R1 B']]);
 const low=solveDC(l,8,8);
 assert.equal(low.uno[0].enabled,false);
 assert.match(low.uno[0].issue,/Brownout/);
 assert.ok(low.digital.reset);
 l.parts.uno.usb=true;l.wires=[];
 const good=solveDC(l,8,8);
 assert.equal(good.uno[0].enabled,true);assert.ok(!good.digital.reset);
});
test('Filtered PWM drives a real RC network toward its mean voltage',()=>{
 const l=fixture({uno:at,resistor:{...at,resistance:1000},capacitor:{...at,uf:1000}},[
 ['D3','R1 A'],['R1 B','CAP +'],['CAP −','GND'],['A0','CAP +']]);
 let charge={};
 let last=solveDC(l);
 for(let i=0;i<250;i++){
  last=solveDC(l,8,8,undefined,undefined,undefined,undefined,charge,.02,undefined,undefined,undefined,{3:.5});
  charge=last.charges;
 }
 assert.ok(Math.abs(last.digital.analog![0]-2.5)<.03);
 assert.ok(last.digital.analog![0]>2&&last.digital.analog![0]<3);
});


test('ADC reference follows the powered Uno rail and a connected external AREF',()=>{
 const l=fixture({uno:{...at,usb:false},batteryPair:at,buck:{...at,setpoint:4.7}},[
 ['PAIR +','BUCK IN+'],['PAIR −','BUCK IN−'],['BUCK OUT+','5V'],['BUCK OUT−','GND'],
 ['AREF','3V3']]);
 const result=solveDC(l);
 assert.ok(Math.abs(result.digital.avcc!-4.7)<.001);
 assert.ok(Math.abs(result.digital.aref!-3.3)<.001);
 assert.equal(result.uno[0].enabled,true);
});

test('A stalled motor heats through the circuit solver and cools after disconnection',()=>{
 // Use an independent supply so the new USB fuse does not interrupt the heat test.
 const l=fixture({ttMotor:{...at,loadPercent:100},batteryPair:at,buck:at},
   [['PAIR +','BUCK IN+'],['PAIR −','BUCK IN−'],['BUCK OUT+','TT +'],['BUCK OUT−','TT −']]);
 let r=solveDC(l,0,0,undefined,undefined,undefined,undefined,{},.25);
 const first=r.devices[0].ma;
 let charge=r.charges;
 for(let i=0;i<400;i++){
  r=solveDC(l,0,0,undefined,undefined,undefined,undefined,charge,.25);
  charge=r.charges;
 }
 const motor=r.devices[0];
 assert.equal(motor.rpm,0);
 assert.ok(motor.temperature!>80);
 assert.ok(motor.ma<first);
 const off=solveDC({...l,wires:[]},0,0,undefined,undefined,undefined,undefined,charge,1);
 assert.ok(off.devices[0].temperature!<motor.temperature!);
});
