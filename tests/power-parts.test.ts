import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {available,boundsOf,byId,colors,emptyBench,getSockets,holderSlots,jumperSeat,parseBench,place,removePart,
  rotatePart,socketPoint,terminals,type Layout,type PowerPart} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {parseProject,serializeProject} from '../src/app/projects.ts';

function layout(keys:string[],pairs:string[][]):Layout {
  const l=emptyBench();
  keys.forEach((k,i)=>l.parts[k]={x:i*60-100,z:0});
  l.wires=pairs.map(([a,b])=>({a,b,color:colors.Blue}));
  return l;
}
function close(n:number,target:number,tolerance=1e-4) {
  assert.ok(Math.abs(n-target)<tolerance,n+' vs '+target);
}

test('1S through 4S holders source only with a complete series string',()=>{
  for(const [key,n] of Object.entries(holderSlots)) {
    const [a,b]=terminals[key as PowerPart];
    const l=layout([key,'resistor'],[[a,'R1 A'],[b,'R1 B']]);
    l.parts.resistor.resistance=1000;
    const r=solveDC(l).devices[0];
    const expectedMA=n*3700/(1000+n*.05);
    close(r.volts,n*3.7-expectedMA*n*.05/1000);
    close(r.ma,expectedMA);
    l.parts[key].cells=n-1;
    close(solveDC(l).devices[0].volts,0);
    assert.match(solveDC(l).devices[0].issue,/Open/);
    l.parts[key].cells=n+1;
    assert.throws(()=>parseBench(l));
    l.parts[key].cells=n;
    l.wires=[{a,b,color:colors.Red}];
    assert.match(solveDC(l).fault,/Short/);
  }
});

test('step-down powers a real load, honors dropout, polarity, meter mode and shorts',()=>{
  const l=layout(['batteryTriple','buck','led','resistor'],[
    ['TRIPLE +','BUCK IN+'],['TRIPLE −','BUCK IN−'],['BUCK OUT+','R1 A'],['R1 B','LED +'],['LED −','BUCK OUT−']]);
  const r=solveDC(l);
  assert.equal(r.readings[0].state,'On');
  close(r.devices[1].output!,5);
  close(r.devices[1].ma,r.readings[0].ma+.05);
  l.parts.buck.showInput=true;
  l.parts.buck.setpoint=14;
  const [pack,buck]=solveDC(l).devices;
  close(buck.meter!,11.1-pack.ma*.15/1000);
  close(buck.output!,pack.volts-1.5);
  l.wires[2].b='BUCK OUT−';
  l.wires.length=3;
  assert.match(solveDC(l).fault,/Short/);
  l.wires.pop();
  [l.wires[0].b,l.wires[1].b]=[l.wires[1].b,l.wires[0].b];
  assert.match(solveDC(l).devices[1].issue,/Reversed/);
  l.wires.pop();
  assert.equal(solveDC(l).devices[1].meter,undefined);
  close(solveDC(l).devices[1].output!,0);
});

test('XL6009 steps 7.4 V up under load, reflects losses and saves the trimmer',()=>{
  const l=layout(['batteryPair','boost','resistor'],[
    ['PAIR +','BOOST IN+'],['PAIR −','BOOST IN−'],['BOOST OUT+','R1 A'],['R1 B','BOOST OUT−']]);
  l.parts.resistor.resistance=1000;
  const run=()=>{
    const result=solveDC(l);
    assert.equal(result.fault,'');
    return result.devices;
  };
  const [battery,boost]=run();
  close(boost.output!,12);
  close(boost.ma,12+12000/47000);
  close(battery.ma,boost.inputMa!);
  assert.ok(battery.ma*battery.volts>boost.ma*boost.output!);
  l.parts.boost.setpoint=15.3;
  close(run()[1].output!,15.3);
  assert.equal(parseBench(l).parts.boost.setpoint,15.3);
  l.parts.boost.setpoint=5;
  const pass=run()[1];
  assert.match(pass.issue,/Step-up only/);
  close(pass.output!,pass.volts-.36,.01);
  l.parts.boost.setpoint=36;
  assert.throws(()=>parseBench(l));
});

test('XL6009 accounts for the inductor peak current and rejects reversed input',()=>{
  const l=layout(['batteryPair','boost','resistor'],[
    ['PAIR +','BOOST IN+'],['PAIR −','BOOST IN−'],['BOOST OUT+','R1 A'],['R1 B','BOOST OUT−']]);
  l.parts.resistor.resistance=10;
  l.parts.boost.setpoint=24;
  const result=solveDC(l);
  assert.equal(result.fault,'');
  const boost=result.devices[1];
  assert.match(boost.issue,/current limit/);
  assert.ok(boost.output!>7.4&&boost.output!<24&&boost.inputMa!<4000);
  [l.wires[0].b,l.wires[1].b]=[l.wires[1].b,l.wires[0].b];
  const reversed=solveDC(l).devices[1];
  assert.match(reversed.issue,/Reversed/);
  close(reversed.output!,0);
});

test('XL6009 diode passes current below startup voltage and in thermal shutdown',()=>{
  const l=layout(['battery','boost','resistor'],[
    ['BAT +','BOOST IN+'],['BAT −','BOOST IN−'],['BOOST OUT+','R1 A'],['R1 B','BOOST OUT−']]);
  const low=solveDC(l).devices[1];
  assert.equal(low.enabled,false);
  assert.match(low.issue,/Needs 5/);
  close(low.output!,low.volts-.36,.02);
  l.parts.batteryPair=l.parts.battery;
  delete l.parts.battery;
  l.wires[0].a='PAIR +';l.wires[1].a='PAIR −';
  const hot=solveDC(l,0,0,new Set(),{},new Set(),{}, {'boost:hot':1,'boost:boostTemp':144}).devices.find(d=>d.kind==='boost')!;
  assert.match(hot.issue,/Thermal shutdown/);
  close(hot.output!,hot.volts-.36,.02);
  l.wires.length=3;l.wires[2].b='BOOST OUT−';
  const short=solveDC(l).devices.find(d=>d.kind==='boost')!;
  assert.match(short.issue,/Short circuit/);
  close(short.output!,0);
});

test('relay changes an isolated battery circuit, opens on loss of signal or supply',()=>{
  const l=layout(['uno','relay','battery','resistor','led'],[
    ['5V','RELAY VCC'],['GND','RELAY GND'],['D3','RELAY IN'],['BAT +','RELAY COM'],
    ['RELAY NO','R1 A'],['R1 B','LED +'],['LED −','BAT −']]);
  const state=(value=8)=>solveDC(l,value,8).readings[0].state;
  assert.equal(state(),'On');
  assert.equal(state(0),'Off');
  l.parts.relay.activeLow=true;
  assert.equal(state(0),'On');
  assert.equal(state(),'Off');
  l.wires[2].a='D4';
  assert.equal(state(0),'Off');
  l.wires[2].a='D3';
  l.wires.shift();
  assert.equal(state(0),'Off');
  l.wires[3].a='RELAY NC';
  assert.equal(state(0),'On');
});

test('1N5822 conducts in the forward direction only, including the knee and slope',()=>{
  const l=layout(['uno','diode','resistor','led'],[
    ['5V','DIO A'],['DIO K','R1 A'],['R1 B','LED +'],['LED −','GND']]);
  const r=solveDC(l);
  assert.equal(r.readings[0].state,'On');
  close(r.devices[0].ma,r.readings[0].ma);
  close(r.devices[0].volts,.27+.08*r.devices[0].ma/1000);
  l.wires[0].b='DIO K';
  l.wires[1].a='DIO A';
  assert.equal(solveDC(l).readings[0].state,'Off');
  assert.equal(solveDC(l).devices[0].ma,0);
});

test('LDR and fixed resistor feed analogRead via a breadboard divider',()=>{
  const l=layout(['uno','breadboard','ldr','resistor'],[
    ['5V','LDR 1'],['LDR 2','BB A1'],['R1 A','BB B1'],['R1 B','GND'],['A0','BB C1']]);
  l.parts.resistor.resistance=10000;
  l.parts.ldr.lux=10;
  close(solveDC(l).digital.analog![0],50/22);
  l.parts.ldr.lux=0;
  assert.ok(solveDC(l).digital.analog![0]<.06);
  l.parts.ldr.lux=5000;
  assert.ok(solveDC(l).digital.analog![0]>4.8);
});

test('capacitor integrates a series RC over time and warns on reverse voltage',()=>{
  const l=layout(['uno','resistor','capacitor'],[['D4','R1 A'],['R1 B','CAP +'],['CAP −','GND']]);
  l.parts.resistor.resistance=100000;
  let charge={capacitor:0};
  const step=(high:boolean)=>{
    const r=solveDC(l,high?16:0,16,new Set(),{},new Set(),{},charge,.001);
    charge.capacitor=r.charges.capacitor;
    return r.devices[0];
  };
  for(let i=0;i<100;i++) step(true);
  close(charge.capacitor,5*(1-Math.exp(-1)),.012);
  assert.ok(step(false).ma<0);
  for(let i=0;i<99;i++) step(false);
  close(charge.capacitor,5*(1-Math.exp(-1))/Math.E,.012);
  l.wires[1].b='CAP −';
  l.wires[2].a='CAP +';
  for(let i=0;i<50;i++) step(true);
  assert.match(step(true).issue,/Reversed/);
});

test('every new part has distinct pin IDs after duplication, rotation and layout reload',()=>{
  for(const key of Object.keys(terminals) as PowerPart[]) {
    const l=layout([key,key+'2'],[]);
    // Leave room for both footprints before and after a quarter turn.
    const offset=Math.max(88,...boundsOf(key))+2;
    l.parts[key].x=-offset;
    l.parts[key+'2'].x=offset;
    if(key==='ldr') l.parts.ldr2.lux=38;
    if(key==='buck') Object.assign(l.parts.buck2,{setpoint:3.3,showInput:true});
    if(key==='relay') l.parts.relay2.activeLow=true;
    if(key in holderSlots) l.parts[key+'2'].cells=0;
    const sockets=getSockets(l).filter(s=>s.part.startsWith(key));
    assert.equal(new Set(sockets.map(s=>s.id)).size,terminals[key].length*2);
    const first=sockets[0],second=sockets.find(s=>s.part===key+'2')!;
    l.wires.push({a:first.id,b:second.id,color:colors.Green});
    const turned=rotatePart(l,key+'2')!;
    assert.equal(turned.parts[key+'2'].turn,1);
    close(socketPoint(turned.parts[key+'2'],second).x,offset-second.z);
    const saved=parseBench(JSON.parse(JSON.stringify(turned)));
    assert.deepEqual(saved,turned);
    assert.equal(removePart(saved,key+'2').wires.length,0);
    assert.equal(saved.parts[key].turn,undefined);
  }
});

test('breadboard lead pitches, keep-out and polarity follow the actual model',()=>{
  for(const [key,pitch] of [['diode',6],['ldr',1],['capacitor',1]] as const) {
    const l=layout(['breadboard'],[]);
    const mounted=place(l,key,{x:-100+pitch*1.27,z:-10.16})!;
    assert.deepEqual(mounted.parts[key].holes,['BB C9','BB C'+(9+pitch)]);
    assert.equal(available(mounted,byId.get('BB C9')!),false);
    assert.deepEqual(rotatePart(mounted,key,2)?.parts[key].holes,mounted.parts[key].holes!.slice().reverse());
  }
});

test('generated GLB and preview assets are present, including texture data in the Uno',()=>{
  for(const base of ['arduino-uno-r3-dip','capacitor-1uf','diode-1n5822','ldr-gl5528','buck-lm2596',
    'relay-srd','holder-1s','holder-2s','holder-3s','holder-4s']) {
    const data=readFileSync('PinFlow-3D/'+base+'.glb');
    assert.equal(data.toString('ascii',0,4),'glTF');
    assert.equal(data.readUInt32LE(8),data.length);
    const doc=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
    assert.ok(doc.meshes.length>1);
    if(base.includes('uno')) assert.ok(doc.images.length>=5);
    assert.ok(readFileSync('PinFlow-3D/'+base+'.png').length>1000);
  }
});

test('changing capacitance, voltage limit and diode family changes the circuit',()=>{
  const rc=layout(['batteryQuad','resistor','capacitor'],[
    ['QUAD +','R1 A'],['R1 B','CAP +'],['CAP −','QUAD −']]);
  rc.parts.resistor.resistance=1000;
  rc.parts.capacitor.rating=10;
  const fast=solveDC(rc).devices[1];
  assert.match(fast.issue,/Over 10 V/);
  rc.parts.capacitor.uf=1000;
  const slow=solveDC(rc).devices[1];
  assert.equal(slow.issue,'');
  assert.ok(slow.volts<fast.volts/10);
  const rectifier=layout(['uno','diode','resistor'],[
    ['5V','DIO A'],['DIO K','R1 A'],['R1 B','GND']]);
  const first=solveDC(rectifier).devices[0];
  rectifier.parts.diode.diode='1N4007';
  const second=solveDC(rectifier).devices[0];
  assert.ok(second.volts>first.volts+.3 && second.ma<first.ma);
});

test('clamp openings take horizontal male jumpers and relay headers take seated female ends',()=>{
  const l=layout(['buck','relay'],[]);
  for(const s of getSockets(l).filter(s=>s.entry)) {
    for(let turn=0;turn<4;turn++) {
      const base={x:0,z:0,turn};
      const seat=jumperSeat(base,s);
      if(s.entry==='header') {
        assert.equal(seat.female,true);
        close(seat.y+.14,4.38);
        assert.equal(seat.direction.y,1);
      } else {
        assert.equal(seat.female,false);
        close(seat.y,4.8);
        close(seat.x*seat.direction.x+seat.z*seat.direction.z,s.part==='buck'?31.37:21.3);
      }
    }
  }
});

test('light relay project runs on four cells, responds to light and round-trips the controls',()=>{
  const project=parseProject(readFileSync(new URL('../examples/light-relay.pinflow.json',import.meta.url),'utf8'));
  const circuit=project.circuit!;
  assert.equal(circuit.parts.batteryQuad.cells,undefined);
  let state=solveDC(circuit);
  const run=()=>{
    for(let i=0;i<100;i++) {
      state=solveDC(circuit,0,0,undefined,undefined,undefined,undefined,state.charges);
      assert.equal(state.fault,'');
    }
    return state.readings[0].state;
  };
  const cells=state.devices.find(d=>d.kind==='batteryQuad')!;
  close(cells.volts,14.8-cells.ma*.2/1000);
  assert.equal(run(),'On');
  circuit.parts.ldr.lux=0;
  assert.equal(run(),'Off');
  circuit.parts.ldr.lux=200;
  circuit.parts.relay.coil=12;
  assert.equal(run(),'Off');
  circuit.parts.buck.setpoint=12;
  circuit.parts.buck.showInput=true;
  circuit.parts.resistor.resistance=1000;
  assert.equal(run(),'On');
  circuit.parts.batteryQuad.cells=3;
  assert.equal(run(),'Off');
  const saved=serializeProject({...project,circuit,view:'circuit'});
  assert.deepEqual(parseProject(saved).circuit,circuit);
});
