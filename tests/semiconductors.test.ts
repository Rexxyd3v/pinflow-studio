import {test} from 'node:test';
import assert from 'node:assert/strict';
import {available,byId,emptyBench,getSockets,net,parseBench,pin,place,snapMount,type Layout} from '../src/circuit/bench.ts';
import {allParts,matches,diodePresets} from '../src/circuit/componentCatalog.ts';
import {transistorKinds,transistorTypes,type TransistorKind} from '../src/electronics/transistors.ts';
import {solveDC} from '../src/electronics/dc.ts';

function wire(l:Layout,...pairs:string[][]){
  for(const [a,b] of pairs)l.wires.push({a,b,color:'#ee2211'});
}
function switchedLED(k:TransistorKind){
  const s=transistorTypes[k],fet=s.type==='MOSFET',pnp=s.type==='PNP';
  const l=emptyBench();
  l.parts.uno={x:-100,z:0};
  l.parts.resistor={x:-30,z:0,resistance:220};
  l.parts.resistor2={x:-30,z:30,resistance:1000};
  l.parts.led={x:10,z:0};
  l.parts[k]={x:50,z:0};
  const ctrl=s.name+(fet?' G':' B'),collector=s.name+(fet?' D':' C'),emitter=s.name+(fet?' S':' E');
  wire(l,['D3','R2 A'],['R2 B',ctrl],[pnp?'5V':'GND 1',emitter],
    [pnp?collector:'5V','R1 A'],['R1 B','LED +'],['LED −',pnp?'GND 1':collector]);
  return parseBench(JSON.parse(JSON.stringify(l)));
}

test('Every part number finds the correct component',()=>{
  for(const [kind,name] of Object.entries(diodePresets))assert.deepEqual(allParts.filter(k=>matches(k,name)),[kind]);
  for(const k of transistorKinds)assert.deepEqual(allParts.filter(item=>matches(item,transistorTypes[k].name)),[k]);
});
for(const k of transistorKinds){
  const s=transistorTypes[k];
  test(s.name+' switches an LED from a real pin through a base/gate resistor',()=>{
    const l=switchedLED(k),active=s.type==='PNP'?0:8;
    const off=solveDC(l,8-active,8),on=solveDC(l,active,8);
    assert.ok(!off.fault&&!on.fault,String(off.fault||on.fault));
    assert.ok(off.readings[0].ma<.01,JSON.stringify(off.transistors));
    const t=on.transistors[0];
    assert.ok(on.readings[0].ma>7&&on.readings[0].ma<16,JSON.stringify(t));
    assert.ok(Math.abs(t.ma-on.readings[0].ma)<.001);
    assert.ok(t.watts>0&&t.temperature>25);
    if(s.type==='MOSFET')assert.ok(t.inputMA<.0001);
    else assert.ok(t.inputMA>3);
    assert.ok(Math.abs(solveDC(l,active,8,new Set([k])).readings[0].ma)<1e-6);
  });
  test(s.name+' follows its drive voltage and stays stable with a floating input or open output',()=>{
    const l=switchedLED(k),active=s.type==='PNP'?0:8;
    const empty=solveDC(l);
    assert.ok(!empty.fault&&empty.readings[0].ma<.001);
    l.wires=l.wires.filter(w=>!w.a.includes('LED')&&!w.b.includes('LED'));
    const open=solveDC(l,active,8);
    assert.ok(!open.fault&&Math.abs(open.transistors[0].ma)<.001);
    const pnp=s.type==='PNP',fet=s.type==='MOSFET';
    l.parts.resistor.resistance=1000;
    l.wires=l.wires.slice(0,2);
    wire(l,[pnp?'GND 1':'5V',s.name+(fet?' D':' C')],
      [s.name+(fet?' S':' E'),'R1 A'],['R1 B',pnp?'5V':'GND 1']);
    const r=solveDC(l,active,8);
    assert.ok(!r.fault&&r.transistors[0].ma>1&&r.transistors[0].ma<4.5);
  });
  test(s.name+' uses three separate strips and retains its settings on remount and copy',()=>{
    const l=emptyBench();
    l.parts.breadboard={x:0,z:0};
    const settings=s.type==='MOSFET'?{threshold:s.threshold,onResistance:s.ohms}:{gain:s.gain};
    l.parts[k]={x:50,z:0,...settings};
    const seat=snapMount(l,k,{x:0,z:7.62})!;
    assert.equal(new Set(seat.parts[k].holes!.map(net)).size,3);
    const restored=parseBench(JSON.parse(JSON.stringify(seat)));
    const viaBoard=switchedLED(k);
    viaBoard.parts.breadboard={x:90,z:0};
    const mounted=snapMount({...viaBoard,wires:[]},k,{x:90,z:7.62})!;
    const holes=mounted.parts[k].holes!;
    function contact(id:string){
      const index=s.pins.findIndex(name=>s.name+' '+name===id);
      return index<0?id:holes[index].replace(/ [A-J]/,' J');
    }
    mounted.wires=viaBoard.wires.map(w=>({...w,a:contact(w.a),b:contact(w.b)}));
    const loaded=parseBench(JSON.parse(JSON.stringify(mounted)));
    const on=solveDC(loaded,s.type==='PNP'?0:8,8);
    assert.ok(!on.fault&&on.readings[0].ma>7);
    const loose=place(restored,k,{x:60,z:0})!;
    loose.parts[k+'2']={x:100,z:0,...settings};
    const sockets=getSockets(loose);
    for(const name of s.pins){
      const id=s.name+' '+name;
      assert.ok(!available(seat,byId.get(id)!));
      assert.ok(sockets.some(t=>t.id===pin(k+'2',id)&&t.part===k+'2'));
    }
    assert.deepEqual(parseBench(loose).parts[k],{x:60,z:0,turn:0,...settings});
    loose.parts[k].threshold=99;
    assert.throws(()=>parseBench(loose));
  });
}
test('Gain controls unsaturated collector current and gate threshold affects 3.3 V switching',()=>{
  const l=switchedLED('bc547npn');
  l.parts.resistor2.resistance=100000;
  l.parts.bc547npn.gain=110;
  const a=solveDC(l,8,8);
  assert.ok(!a.fault&&a.transistors[0].ma>4&&a.transistors[0].ma<5,JSON.stringify(a.transistors));
  l.parts.bc547npn.gain=210;
  const b=solveDC(l,8,8);
  assert.ok(b.transistors[0].ma>8&&b.transistors[0].ma<10);
  const m=switchedLED('irfz44n');
  m.wires[0].a='3V3';
  m.parts.irfz44n.threshold=3.8;
  assert.equal(solveDC(m).readings[0].ma,0);
  m.parts.irfz44n.threshold=2.1;
  assert.ok(solveDC(m).readings[0].ma>10);
});
test('The MOSFET body diode conducts in reverse even with gate tied to source',()=>{
  const m=emptyBench();
  m.parts.uno={x:0,z:0};m.parts.resistor={x:80,z:0,resistance:220};m.parts.t7000fet={x:120,z:0};
  wire(m,['5V','R1 A'],['R1 B','2N7000 S'],['2N7000 S','2N7000 G'],['2N7000 D','GND 1']);
  const t=solveDC(m).transistors[0];
  assert.equal(t.state,'Body diode');
  assert.ok(t.ma< -18);
});
test('The three axial part types switch polarity, retain profiles and have different voltage drops',()=>{
  const drops=[];
  for(const diode of Object.values(diodePresets)){
    const l=emptyBench();
    l.parts.uno={x:0,z:0};l.parts.resistor={x:80,z:0,resistance:220};l.parts.diode={x:120,z:0,diode};
    wire(l,['5V','R1 A'],['R1 B','DIO A'],['DIO K','GND 1']);
    const on=solveDC(parseBench(l)).devices[0];
    assert.ok(on.ma>17&&on.ma<23);
    drops.push(on.volts);
    l.wires[1].b='DIO K';l.wires[2].a='DIO A';
    assert.ok(Math.abs(solveDC(l).devices[0].ma)<.001);
  }
  assert.ok(drops[2]<drops[0]&&drops[2]<drops[1]);
})
