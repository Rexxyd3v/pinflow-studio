import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {available,byId,colors,emptyBench,initial,nudgePart,parseBench,place,removePart,rotatePart,type Layout} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {parseProject,serializeProject} from '../src/app/projects.ts';

function divider(wiper:number):Layout {
  const layout=emptyBench();
  layout.parts.uno={x:-40,z:0};
  layout.parts.trimmer={x:40,z:0,wiper};
  layout.wires=[['5V','POT 3'],['GND','POT 1'],['A0','POT W']].map(([a,b])=>({a,b,color:colors.Blue}));
  return layout;
}

test('10k divider reaches the end stops, reverses, and floats when disconnected',()=>{
  for(const percent of [0,25,50,90,100]){
    const layout=divider(percent);
    assert.equal(solveDC(layout).digital.analog?.[0],percent/20);
    layout.wires[0].a='GND';
    layout.wires[1].a='5V';
    assert.equal(solveDC(layout).digital.analog?.[0],(100-percent)/20);
    layout.wires=layout.wires.slice(2);
    assert.equal(solveDC(layout).trimmers[0].volts,undefined);
    assert.equal(solveDC(layout).digital.analog,undefined);
  }
});

test('wiper reflects loading and endpoint shorts on breadboard contacts',()=>{
  const layout=divider(50);
  layout.parts.breadboard={x:80,z:0};
  layout.parts.resistor={x:0,z:50,resistance:10000};
  layout.wires[2].a='BB A3';
  layout.wires.push({a:'A1',b:'BB B3',color:colors.Blue},
    {a:'R1 A',b:'BB C3',color:colors.Blue},{a:'R1 B',b:'GND 1',color:colors.Black});
  assert.equal(solveDC(layout).digital.analog?.[1],2);
  layout.parts.trimmer.wiper=100;
  layout.wires.push({a:'GND 2',b:'BB D3',color:colors.Black});
  assert.match(solveDC(layout).fault,/Short circuit/);
  assert.equal(solveDC(layout).digital.analog,undefined);
});

test('two trimmers keep distinct positions and sockets through movement and deletion',()=>{
  const first=divider(80);
  const second=place(first,'trimmer2',{x:80,z:0})!;
  second.parts.trimmer2.wiper=30;
  second.wires.push({a:'3V3',b:'POT2 3',color:colors.Red},{a:'GND 1',b:'POT2 1',color:colors.Black},
    {a:'A5',b:'POT2 W',color:colors.Green});
  const loaded=parseBench(JSON.parse(JSON.stringify(second)));
  const moved=nudgePart(rotatePart(loaded,'trimmer2')!,'trimmer2','ArrowLeft')!;
  assert.equal(moved.parts.trimmer2.wiper,30);
  assert.equal(moved.parts.trimmer2.turn,1);
  assert.deepEqual(solveDC(moved).digital.analog,[4,0,0,0,0,.99]);
  const deleted=removePart(moved,'trimmer2');
  assert.deepEqual(deleted,first);
  assert.throws(()=>parseBench(divider(101)));
});

test('mounts three leads, rotates, and blocks sockets under the housing',()=>{
  const layout=place(initial,'trimmer',{x:44,z:7.62})!;
  assert.deepEqual(layout.parts.trimmer.holes,['BB G8','BB F9','BB G10']);
  assert.equal(available(layout,byId.get('BB G9')!),false);
  assert.equal(available(layout,byId.get('BB J9')!),true);
  const turned=rotatePart(layout,'trimmer')!;
  assert.deepEqual(turned.parts.trimmer.holes,['BB F9','BB G10','BB H9']);
});

test('full file round trip preserves sketch, blocks, parts, bends and flat/raised jumpers',()=>{
  const project=parseProject(readFileSync(new URL('../examples/trimmer-led.pinflow.json',import.meta.url),'utf8'));
  const circuit=project.circuit!;
  circuit.parts.trimmer.wiper=75.5;
  circuit.wires[1].flat=false;
  circuit.wires[1].bends=[{x:-18,z:-44}];
  const saved={...project,circuit,view:'circuit' as const};
  const reopened=parseProject(serializeProject(saved));
  assert.deepEqual(reopened,saved);
  assert.equal(solveDC(reopened.circuit!).digital.analog?.[0],3.775);
  circuit.wires[1].b='Missing socket';
  assert.throws(()=>serializeProject(saved),/circuit layout/);
});

test('opening a legacy file or clearing the canvas preserves a recoverable circuit',async t=>{
  const {rememberBench,recoveryBench,restoreBench}=await import('../src/circuit/bench.ts');
  const storage=new Map<string,string>();
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:(k:string)=>storage.get(k)??null,
    setItem:(k:string,value:string)=>storage.set(k,value)
  }});
  t.after(()=>{
    if(previous) Object.defineProperty(globalThis,'localStorage',previous);
    else Reflect.deleteProperty(globalThis,'localStorage');
  });
  assert.equal(recoveryBench(),undefined);
  const blink=readFileSync(new URL('../examples/uno-led-blink.pinflow.json',import.meta.url),'utf8');
  assert.ok(parseProject(blink).circuit?.parts.led);
  const oldFile=JSON.parse(blink);
  delete oldFile.circuit;
  const legacy=parseProject(JSON.stringify(oldFile));
  assert.equal(legacy.circuit,undefined);
  rememberBench(divider(40));
  rememberBench(emptyBench());
  rememberBench(emptyBench());
  assert.deepEqual(restoreBench(),emptyBench());
  assert.deepEqual(recoveryBench(),divider(40));
});
