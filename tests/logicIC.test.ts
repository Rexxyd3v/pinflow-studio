import test from 'node:test';
import assert from 'node:assert/strict';
import {available,byId,emptyBench,getSockets,net,parseBench,pin,rotatePart,snapMount,socketPoint,worldPoint,type Layout} from '../src/circuit/bench.ts';
import {logicChips,logicId,hcKinds,type LogicKind} from '../src/electronics/logicIC.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {debugCircuit} from '../src/circuit/debugCircuit.ts';

const origin={x:0,z:0};
const wire=(a:string,b:string)=>({a,b,color:'#2288cc'});
function setup(kind:LogicKind){
  const layout=emptyBench();
  layout.parts.uno={x:-80,z:0};
  layout.parts[kind]=origin;
  layout.wires.push(wire('5V',logicId(kind,14)),wire('GND',logicId(kind,7)));
  return layout;
}
const pinouts={
  sn74hc00n:'1,2>3 4,5>6 9,10>8 12,13>11',
  sn74hc02n:'2,3>1 5,6>4 8,9>10 11,12>13',
  sn74hc04n:'1>2 3>4 5>6 9>8 11>10 13>12',
  sn74hc08n:'1,2>3 4,5>6 9,10>8 12,13>11',
  sn74hc10n:'1,2,13>12 3,4,5>6 9,10,11>8',
  sn74hc11n:'1,2,13>12 3,4,5>6 9,10,11>8',
  sn74hc20n:'1,2,4,5>6 9,10,12,13>8',
  sn74hc21n:'1,2,4,5>6 9,10,12,13>8',
  sn74hc27n:'1,2,13>12 3,4,5>6 9,10,11>8',
  cd74hc30e:'1,2,3,4,5,6,11,12>8',
  sn74hc32n:'1,2>3 4,5>6 9,10>8 12,13>11',
  sn74hc86n:'1,2>3 4,5>6 9,10>8 12,13>11',
  sn74hc266n:'1,2>3 5,6>4 8,9>10 12,13>11',
};
for(const kind of hcKinds)test(kind+' · pinout, every gate and every input word through the DC solver',()=>{
  const chip=logicChips[kind];
  assert.equal(chip.gates.map(g=>g.inputs.join(',')+'>'+g.out).join(' '),pinouts[kind]);
  for(const {inputs,out} of chip.gates){
    const layout=setup(kind);
    inputs.forEach((n,i)=>layout.wires.push(wire('D'+(i+2),logicId(kind,n))));
    if(kind==='sn74hc266n'){
      layout.parts.resistor={x:40,z:0,resistance:4700};
      layout.wires.push(wire('IOREF','R1 A'),wire('R1 B',logicId(kind,out)));
    }
    const max=(1<<inputs.length)-1;
    for(let word=0;word<=max;word++){
      const {fault,logicICs:[r]}=solveDC(layout,word<<2,max<<2);
      assert.equal(fault,'');
      assert.ok(r.enabled);
      const expected={
        sn74hc00n:word!==3,sn74hc02n:word===0,sn74hc04n:word===0,sn74hc08n:word===3,
        sn74hc10n:word!==7,sn74hc11n:word===7,sn74hc20n:word!==15,sn74hc21n:word===15,
        sn74hc27n:word===0,cd74hc30e:word!==255,sn74hc32n:word!==0,
        sn74hc86n:word===1||word===2,sn74hc266n:word===0||word===3,
      }[kind];
      assert.equal(r.levels[out],Number(expected),'Y'+out+' for '+word);
      assert.equal(r.gates.find(g=>g.out===out)?.drive,kind==='sn74hc266n'&&expected?'Z':Number(expected));
    }
  }
});

test('HC packages span the center trench, rotate, duplicate and reopen on every board',()=>{
  for(const board of ['breadboard','halfboard','fullboard','perfGreenM','perfBrownM']){
    const perf=board.startsWith('perf');
    for(const turn of [0,1,2,3]){
      const l=emptyBench();
      l.parts[board]={...origin,turn};
      const kind='sn74hc08n';
      const mounted=snapMount(l,kind,origin)!;
      assert.ok(mounted,board);
      for(const layout of [mounted,rotatePart(mounted,kind)!]){
        const part=layout.parts[kind];
        const holes=part.holes!;
        assert.equal(holes.length,14);
        assert.equal(new Set(holes.map(net)).size,14);
        assert.equal(parseBench(structuredClone(layout)).parts[kind].turn,part.turn);
        for(const [i,hole] of holes.entries()){
          const socket=byId.get(logicId(kind,logicChips[kind].leads[i]))!;
          const lead=socketPoint(part,socket),at=worldPoint(l.parts[board],byId.get(hole)!);
          assert.ok(Math.hypot(lead.x-at.x,lead.z-at.z)<.001);
          assert.equal(available(layout,socket),false);
          assert.equal(available(layout,byId.get(hole)!),false);
          if(!perf)assert.match(hole,/ [EF]\d+$/);
        }
      }
      const copy=kind+'2';
      mounted.parts[copy]={x:125,z:0};
      getSockets(mounted);
      assert.equal(byId.get(pin(copy,logicId(kind,1)))!.part,copy);
      assert.deepEqual(parseBench(structuredClone(mounted)),mounted);
    }
  }
});

test('74HC266 never sources current and the high level depends on the external pull-up',()=>{
  const kind='sn74hc266n',l=setup(kind);
  l.wires.push(wire('D2',logicId(kind,1)),wire('D3',logicId(kind,2)),wire('D4',logicId(kind,3)));
  assert.equal(solveDC(l,0,12).logicICs[0].levels[3],'Z');
  const floating=debugCircuit(l,solveDC(l,0,12)).find(f=>f.reason==='Open-drain output floating');
  assert.deepEqual(floating?.pins,[logicId(kind,3)]);
  assert.ok(!debugCircuit(l,solveDC(l,4,12)).some(f=>f.reason==='Open-drain output floating'));
  const read=(word:number)=>solveDC(l,word,12,undefined,undefined,undefined,undefined,undefined,undefined,undefined,
    {key:'uno',firmware:true,pullups:16}).digital.nets.find(n=>n.pins.includes(4))?.level;
  assert.equal(read(0),true);
  assert.equal(read(4),false);
});

test('Unpowered, floating, reversed, overvoltage and shorted outputs',()=>{
  const kind='sn74hc04n',l=setup(kind);
  const check=()=>solveDC(l).logicICs[0];
  assert.equal(check().levels[2],'X');
  assert.ok(check().floating.includes(1));
  l.wires.push(wire('GND 1',logicId(kind,1)),wire('GND 2',logicId(kind,2)));
  assert.match(check().issue,/overload/);
  l.wires.splice(2);
  [l.wires[0].a,l.wires[1].a]=['GND','5V'];
  assert.match(check().issue,/reversed/);
  l.wires=[];
  assert.equal(check().enabled,false);
  l.parts.batteryPair={x:100,z:0};
  l.wires.push(wire('PAIR +',logicId(kind,14)),wire('PAIR −',logicId(kind,7)));
  assert.match(check().issue,/6 V/);
});

test('Two hex inverters propagate through 12 stages into a real Uno input',()=>{
  const kind='sn74hc04n',l=setup(kind);
  l.parts[kind+'2']={x:50,z:0};
  getSockets(l);
  const other=(n:number)=>pin(kind+'2',logicId(kind,n));
  l.wires.push(wire('IOREF',other(14)),wire('GND 2',other(7)));
  let id='D2';
  for(const terminal of [(n:number)=>logicId(kind,n),other]){
    for(const {out,inputs} of logicChips[kind].gates){
      l.wires.push(wire(id,terminal(inputs[0])));
      id=terminal(out);
    }
  }
  l.wires.push(wire(id,'D3'));
  parseBench(l);
  for(const word of [0,4]){
    const r=solveDC(l,word,4);
    assert.equal(r.fault,'');
    assert.equal(r.digital.nets.find(n=>n.pins.includes(3))?.level,!!word);
  }
});

function andCircuit():Layout{
  const l=emptyBench();
  l.parts.uno={x:-85,z:0};
  l.parts.breadboard=origin;
  const r=snapMount(l,'sn74hc08n',origin)!;
  r.parts.resistor={x:45,z:-10,resistance:1000};
  r.parts.led={x:45,z:20};
  r.wires=[wire('5V','BB A6'),wire('GND','BB J12'),wire('D2','BB J6'),wire('D3','BB J7'),
    wire('BB J8','R1 A'),wire('R1 B','LED +'),wire('LED −','GND 1')];
  return parseBench(r);
}
test('Mounted AND drives a current-limited LED and disconnects when lifted',()=>{
  const r=andCircuit();
  for(const word of [0,4,8,12]){
    const d=solveDC(r,word,12);
    assert.equal(d.readings[0].state,word===12?'On':'Off');
    if(word===12)assert.ok(d.readings[0].ma>2&&d.readings[0].ma<4);
  }
  delete r.parts.sn74hc08n.holes;
  assert.equal(solveDC(r,12,12).readings[0].state,'Off');
});

test('An ESP32 DevKit at 3.3 V reads an HC04 driven by GPIO18',()=>{
  const k='sn74hc04n';
  const l=emptyBench();
  l.parts[k]=origin;
  l.parts.espDev={x:60,z:0};
  l.wires=[wire('ESP GND1',logicId(k,7)),wire('ESP 3V3',logicId(k,14)),
    wire('ESP D18',logicId(k,1)),wire('ESP D19',logicId(k,2))];
  for(const state of ['high','low'] as const){
    l.parts.espDev.gpio={18:state};
    const result=solveDC(parseBench(l));
    assert.equal(result.fault,'');
    assert.ok(result.logicICs[0].enabled);
    assert.equal(result.esp[0].contacts.find(c=>c.gpio===19)?.logic,state==='high'?'LOW':'HIGH');
  }
});

test('HC30 NC pins do not affect the output and undefined inputs do not look like ground',()=>{
  const k='cd74hc30e',l=setup(k);
  l.wires.push(wire('GND 1',logicId(k,9)));
  assert.equal(solveDC(l).logicICs[0].levels[8],'X');
  l.wires.push(wire('GND 2',logicId(k,12)));
  assert.equal(solveDC(l).logicICs[0].levels[8],1);
});

test('A seated DIP cannot overlap another package or a wire or be restored on the wrong strips',()=>{
  const l=andCircuit(),kind='sn74hc08n';
  assert.ok(!snapMount(l,'sn74hc02n',origin));
  const trial=structuredClone(l);
  trial.parts[kind].holes![0]='BB D6';
  assert.throws(()=>parseBench(trial));
  delete l.parts[kind];
  l.wires.push(wire('D4','BB E9'));
  assert.ok(!snapMount(l,kind,origin));
});
