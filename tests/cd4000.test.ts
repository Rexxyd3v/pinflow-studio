import test from 'node:test';
import assert from 'node:assert/strict';
import {byId,emptyBench,net,parseBench,pin,rotatePart,snapMount,socketPoint,worldPoint} from '../src/circuit/bench.ts';
import {matches} from '../src/circuit/componentCatalog.ts';
import {cdKinds,logicChips,logicId,logicKinds} from '../src/electronics/logicIC.ts';
import {solveDC} from '../src/electronics/dc.ts';

type Kind=typeof cdKinds[number];
const wire=(a:string,b:string)=>({a,b,color:'#2288cc'});
const origin={x:0,z:0};
function fixture(kind:Kind,inputs:number[]){
  const layout=emptyBench();
  layout.parts.uno={x:-80,z:0};
  layout.parts[kind]=origin;
  const id=(n:number)=>logicId(kind,n);
  const vdd=kind==='cd4049ube'?1:kind==='cd4017be'?16:14;
  layout.wires=[wire('5V',id(vdd)),wire('GND',id(vdd===14?7:8))];
  inputs.forEach((n,i)=>layout.wires.push(wire('D'+(i+2),id(n))));
  let memory:Record<string,number>={};
  function step(word:number){
    const result=solveDC(layout,word<<2,((1<<inputs.length)-1)<<2,undefined,undefined,undefined,undefined,memory);
    assert.equal(result.fault,'');
    memory=result.charges;
    return result.logicICs;
  }
  return {layout,id,step,levels:(word:number)=>step(word)[0].levels};
}

const quad='1,2>3 5,6>4 8,9>10 12,13>11';
const dual='2,3,4,5>1 9,10,11,12>13';
const combinational={
  cd4001be:[quad,[0]],cd4002be:[dual,[0]],cd4011be:[quad,[0,1,2]],
  cd4012be:[dual,Array.from({length:15},(_,i)=>i)],
  cd4030be:[quad,[1,2]],cd4049ube:['3>2 5>4 7>6 9>10 11>12 14>15',[0]],
  cd4069ube:['1>2 3>4 5>6 9>8 11>10 13>12',[0]],cd4070be:[quad,[1,2]],
  cd4071be:[quad,[1,2,3]],cd4072be:[dual,Array.from({length:15},(_,i)=>i+1)],
  cd4073be:['1,2,8>9 3,4,5>6 13,12,11>10',[7]],cd4081be:[quad,[3]],
  cd4077be:[quad,[0,3]],cd4093be:[quad,[0,1,2]],
} satisfies Record<Exclude<Kind,'cd4013be'|'cd4017be'>,[string,number[]]>;

for(const kind of Object.keys(combinational) as (keyof typeof combinational)[]){
  test(kind+' · terminal mapping and all input patterns at every output',()=>{
    const gates=logicChips[kind].gates;
    const [pinout,high]=combinational[kind];
    assert.equal(gates.map(g=>g.inputs.join(',')+'>'+g.out).join(' '),pinout);
    for(const {inputs,out} of gates){
      const {levels}=fixture(kind,inputs);
      for(let word=0;word<2**inputs.length;word++){
        assert.equal(levels(word)[out],Number(high.includes(word)),'pin '+out+' for '+word);
      }
    }
  });
}

test('CD4013 captures on rising edges only, both halves work independently and async controls override D',()=>{
  const {levels}=fixture('cd4013be',[3,4,5,6,11,10,9,8]);
  const read=(word:number)=>{const l=levels(word);return [l[1],l[2],l[13],l[12]];};
  assert.deepEqual(read(0x22),[0,1,0,1]);
  assert.deepEqual(read(0x05),[1,0,0,1]);
  assert.deepEqual(read(0x51),[1,0,1,0]);
  assert.deepEqual(read(0x10),[1,0,1,0]);
  assert.deepEqual(read(0x12),[0,1,1,0]);
  assert.deepEqual(read(0x28),[1,0,0,1]);
  assert.deepEqual(read(0x8a),[1,1,1,0]);
  assert.deepEqual(read(0),['X','X',1,0]);
  assert.deepEqual(read(1),[0,1,1,0]);
});

test('CD4013 with /Q fed back to D toggles exactly once per rising edge',()=>{
  const {layout,id,levels}=fixture('cd4013be',[3,4,6]);
  layout.wires.push(wire(id(2),id(5)));
  assert.deepEqual([2,0,1,1,0,1,0,1,1].map(n=>levels(n)[1]),[0,0,1,1,1,0,0,1,1]);
});

test('CD4017 one-hot outputs, carry, rollover, inhibit, asynchronous reset and power loss',()=>{
  const {layout,levels,step}=fixture('cd4017be',[14,13,15]);
  const outputs=[3,2,4,7,10,1,5,6,9,11];
  function check(word:number,count:number){
    const l=levels(word);
    assert.deepEqual(outputs.map(n=>l[n]),outputs.map((_,i)=>Number(i===count)));
    assert.equal(l[12],Number(count<5));
  }
  check(4,0);
  for(let i=0;i<12;i++){
    check(0,i%10);
    check(1,(i+1)%10);
    check(1,(i+1)%10);
  }
  check(2,2);check(3,2);check(1,3);check(5,0);check(1,0);
  check(0,0);check(1,1);
  const power=layout.wires.shift()!;
  const off=step(0)[0];
  assert.ok(!off.enabled&&off.gates.every(g=>g.drive==='Z'));
  layout.wires.unshift(power);
  check(0,0);
});

test('CD4017 mounted across rows E and F drives an Arduino input through the breadboard',()=>{
  const l=emptyBench();
  l.parts.uno={x:-85,z:0};
  l.parts.breadboard=origin;
  const r=snapMount(l,'cd4017be',{x:1.27,z:0})!;
  // VDD 16, VSS 8, RST 15, INH 13, CLK 14, Q1 2
  r.wires=[wire('5V','BB A6'),wire('GND','BB J13'),wire('GND 1','BB A7'),
    wire('GND 2','BB A9'),wire('D2','BB A8'),wire('BB J7','D3')];
  const layout=parseBench(r);
  let memory:Record<string,number>={};
  const response=[0,4,4,0,4].map(word=>{
    const result=solveDC(layout,word,4,undefined,undefined,undefined,undefined,memory);
    assert.equal(result.fault,'');
    memory=result.charges;
    return result.digital.nets.find(n=>n.pins.includes(3))?.level;
  });
  assert.deepEqual(response,[false,true,true,true,false]);
});

test('CD4017 Q3 resets its own counter without resetting a second IC on the same clock',()=>{
  const k='cd4017be',second=k+'2';
  const {layout,id}=fixture(k,[14,13]);
  layout.parts[second]={x:45,z:0};
  const other=(n:number)=>pin(second,id(n));
  layout.wires.push(wire(id(7),id(15)),wire('IOREF',other(16)),wire('GND 1',other(8)),
    wire('GND 2',other(15)),wire('D4',other(14)),wire('D5',other(13)));
  let memory:Record<string,number>={};
  const decode=[3,2,4,7,10,1,5,6,9,11];
  for(let i=0;i<=22;i++){
    const result=solveDC(layout,i%2?20:0,60,undefined,undefined,undefined,undefined,memory);
    assert.equal(result.fault,'');
    memory=result.charges;
    const [a,b]=result.logicICs;
    assert.equal(a.levels[decode[Math.ceil(i/2)%3]],1);
    assert.equal(b.levels[decode[Math.ceil(i/2)%10]],1);
  }
});

test('CD4093 retains different states at the same wiper voltage when approached from opposite ends',()=>{
  const {layout,id,levels}=fixture('cd4093be',[2]);
  layout.parts.trimmer={x:52,z:0,wiper:50};
  layout.wires.push(wire('GND 1','POT 1'),wire('POT W',id(1)),wire('POT 3','IOREF'));
  const trace=[50,10,50,65,50,30].map(v=>{layout.parts.trimmer.wiper=v;return levels(1)[3];});
  assert.deepEqual(trace,['X',1,1,0,0,1]);
});

test('CD4049 accepts a 5 V high at 3.3 V VCC and leaves NC pins unused',()=>{
  const {layout,id,step}=fixture('cd4049ube',[3]);
  layout.wires[0]=wire('3V3',id(1));
  assert.equal(step(0)[0].levels[2],1);
  const chip=step(1)[0];
  assert.equal(chip.issue,'');
  assert.equal(chip.levels[2],0);
  assert.deepEqual([13,16].map(n=>logicChips.cd4049ube.names[n]),['NC','NC']);
});

test('CD4000 search, DIP14 and DIP16 alignment, rotation and save/reopen',()=>{
  assert.equal(cdKinds.length,16);
  assert.deepEqual(logicKinds.filter(k=>matches(k,'CD4000')),cdKinds);
  for(const kind of cdKinds)for(const board of ['halfboard','perfGreenM']){
    const l=emptyBench();
    l.parts[board]={...origin,turn:1};
    const mounted=snapMount(l,kind,origin)!;
    assert.ok(mounted,kind+' on '+board);
    for(const view of [mounted,rotatePart(mounted,kind)!]){
      const p=parseBench(structuredClone(view)).parts[kind];
      const count=['cd4049ube','cd4017be'].includes(kind)?16:14;
      assert.equal(new Set(p.holes!.map(net)).size,count);
      p.holes!.forEach((hole,i)=>{
        const n=i<count/2?i+1:count*1.5-i;
        const lead=socketPoint(p,byId.get(logicId(kind,n))!);
        const target=worldPoint(l.parts[board],byId.get(hole)!);
        assert.ok(Math.hypot(lead.x-target.x,lead.z-target.z)<.001);
      });
    }
  }
});
