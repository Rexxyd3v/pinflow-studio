import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProject} from '../src/app/projects.ts';
import {emptyBench,parseBench,pin} from '../src/circuit/bench.ts';
import {singleGateProbe} from '../src/circuit/logicProbe.ts';
import {logicChips,logicId,logicKinds,type LogicKind} from '../src/electronics/logicIC.ts';
import {solveDC} from '../src/electronics/dc.ts';

const wire=(a:string,b:string)=>({a,b,color:'#303239'});
const button=(i:number)=>i?'button'+(i+1):'button';

// Use independent switches and pull-downs instead of synthesizing MCU outputs.
function switches(kind:LogicKind,inputs:number[]){
  const l=emptyBench(),chip=logicChips[kind];
  l.parts.fullboard={x:0,z:0};
  l.parts.battery={x:-130,z:0};
  l.parts[kind]={x:120,z:0};
  l.wires=[wire('BAT +','BBF T+1'),wire('BAT −','BBF T-1'),
    wire('BBF T+2',logicId(kind,chip.supply)),wire('BBF T-2',logicId(kind,chip.ground))];
  inputs.forEach((n,i)=>{
    const sw=button(i),r=i?'resistor'+(i+1):'resistor';
    l.parts[sw]={x:i*18,z:60};
    l.parts[r]={x:i*30,z:90,resistance:10000};
    l.wires.push(wire('BBF T+'+(i+3),pin(sw,'SW A1')),wire(pin(sw,'SW B1'),logicId(kind,n)),
      wire(pin(sw,'SW B2'),pin(r,'R1 A')),wire(pin(r,'R1 B'),'BBF T-'+(i+3)));
  });
  return parseBench(l);
}

for(const kind of logicKinds){
  const chip=logicChips[kind];
  if(chip.sequential)continue;
  test(kind+' · simulated pushbuttons and 10 kΩ pull-downs drive the first gate',()=>{
    const {inputs,out}=chip.gates[0];
    const layout=switches(kind,inputs);
    const max=(1<<inputs.length)-1;
    for(const bits of [0,1,max,max,0]){
      const down=inputs.map((_,i)=>button(i)).filter((_,i)=>bits&(1<<i));
      const result=solveDC(layout,0,0,undefined,{},new Set(down));
      const ic=result.logicICs[0];
      assert.equal(result.fault,'');
      assert.ok(ic.enabled);
      assert.deepEqual(inputs.map(n=>ic.levels[n]),inputs.map((_,i)=>(bits>>i)&1));
      const truth={AND:bits===max,OR:!!bits,NAND:bits!==max,NOR:!bits,NOT:!bits,
        XOR:down.length%2===1,XNOR:down.length%2===0};
      const high=truth[chip.op as keyof typeof truth];
      assert.equal(ic.levels[out],high&&chip.openDrain?'Z':Number(high));
    }
  });
}

test('CD4013 and CD4017 capture a button edge only once until release',()=>{
  for(const kind of ['cd4013be','cd4017be'] as const){
    const layout=switches(kind,kind==='cd4013be'?[3,4,5,6]:[14,13,15]);
    let memory={};
    const states=[0,1,1,0,1,0].map((clk,i)=>{
      const pressed=new Set<string>();
      if(clk)pressed.add('button');
      if(kind==='cd4013be' && i<3)pressed.add('button3');
      const r=solveDC(layout,0,0,undefined,{},pressed,{},memory);
      memory=r.charges;
      return r.logicICs[0].levels[kind==='cd4013be'?1:2];
    });
    assert.deepEqual(states,[0,1,1,1,0,0]);
  }
});

test('4.2 V buck and mounted 74HC08 · LED follows both button contacts, including release',()=>{
  const file=new URL('../examples/74hc08-buttons.pinflow.json',import.meta.url);
  const layout=parseProject(readFileSync(file,'utf8')).circuit!;
  assert.equal(singleGateProbe(layout,'')?.gate.out,3);
  let memory={};
  for(const bits of [0,1,3,2,0,2,3,1,0]){
    const held=new Set(['button','button2'].filter((_,i)=>bits&(1<<i)));
    const r=solveDC(layout,0,0,undefined,{},held,{},memory);
    memory=r.charges;
    assert.equal(r.fault,'');
    assert.deepEqual(r.logicICs[0].floating,[]);
    assert.deepEqual(r.logicICs[0].levels.slice(1,4),[bits&1,bits>>1,Number(bits===3)]);
    assert.equal(r.readings[0].state,bits===3?'On':'Off');
    if(bits===3)assert.ok(r.readings[0].ma>8 && r.readings[0].ma<9);
  }
  layout.wires.push(wire('BBF J29','BBF J44'));
  assert.equal(singleGateProbe(layout,''),undefined);
});
