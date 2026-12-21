import {solderGuide} from '../src/circuit/solderGuide.ts';
import {solderSurface} from '../src/circuit/scene/perfModel.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,getSockets,place,parseBench,rotatePart,colors,net,removePart,type Layout} from '../src/circuit/bench.ts';
import {perfKinds,perfSpecs,padAt,padId,padPath,solderStroke,validSolder} from '../src/circuit/perfboard.ts';
import {solveDC} from '../src/electronics/dc.ts';

test('Perfboards use isolated 2.54 mm pitch holes on all variants and copies',()=>{
  const layout=emptyBench();
  for(const k of perfKinds){
    const spec=perfSpecs[k];
    for(const suffix of ['','2']){
      const key=k+suffix;
      layout.parts[key]={x:0,z:0};
      const pads=getSockets(layout).filter(p=>p.part===key);
      assert.equal(pads.length,spec.rows*spec.columns);
      assert.equal(pads.at(-1)?.id,padId(key,pads.length-1));
      assert.ok(Math.abs(padAt(spec,1).x-padAt(spec,0).x-2.54)<1e-6);
    }
  }
  const pads=getSockets(layout).filter(p=>p.part.startsWith('perf'));
  assert.equal(new Set(pads.map(p=>net(p.id))).size,pads.length);
});

test('Solder is local, orthogonal and reversible. Tinning does not bridge a neighbour',()=>{
  const spec=perfSpecs.perfBrownS;
  assert.deepEqual(padPath(spec,22,44),[22,21,20,44]);
  const stroke=solderStroke(spec,[],[22,21,20,44]);
  assert.deepEqual(solderStroke(spec,stroke,[44,20,21,22]),stroke);
  assert.deepEqual(solderStroke(spec,stroke,[20],true),[[21,22]]);
  assert.deepEqual(solderStroke(spec,[],[0]),[[0,0]]);
  assert.equal(validSolder(spec,[[23,24]]),false);
  assert.equal(validSolder(spec,[[0,25]]),false);
  assert.equal(validSolder(spec,[[216,216]]),false);
  const l=emptyBench();
  l.parts.perfBrownS={x:0,z:0,solder:[[23,24]]};
  assert.throws(()=>parseBench(l));
});

for(const board of ['perfGreenM','perfBrownM2'] as const){
  test(board+' conducts through solder, detects shorts and stays wired after rotation and reload',()=>{
    let l:Layout=emptyBench();
    l.parts.uno={x:-90,z:0};
    l.parts[board]={x:0,z:0};
    getSockets(l);
    l=place(l,'resistor',{x:-12.7,z:-11.43})!;
    l=place(l,'led',{x:2.54,z:-11.43})!;
    const id=(col:number)=>padId(board,95+col);
    assert.deepEqual(l.parts.led.holes,[id(13),id(14)]);
    assert.deepEqual(l.parts.resistor.holes,[id(5),id(10)]);
    l.wires=[{a:'5V',b:id(3),color:colors.Red},{a:'GND',b:id(17),color:colors.Blue}];
    const p=l.parts[board],spec=perfSpecs[board==='perfGreenM'?board:'perfBrownM'];
    assert.ok(Math.abs(solveDC(l).readings[0].ma)<1e-6);
    p.solder=[];
    for(const [a,b] of [[3,5],[10,13],[14,17]])p.solder=solderStroke(spec,p.solder,padPath(spec,a+95,b+95));
    const current=solveDC(l).readings[0].ma;
    assert.ok(current>12&&current<15);
    const saved=parseBench(JSON.parse(JSON.stringify(rotatePart(l,board))));
    assert.equal(solveDC(saved).readings[0].ma,current);
    assert.deepEqual(saved.parts[board].solder,p.solder);
    const {at}=solderGuide(saved,board);
    assert.equal(at.get(108)?.lead.terminal,'+');
    assert.equal(at.get(109)?.lead.terminal,'−');
    assert.equal(at.get(108)?.lead.pad,'E13');
    assert.equal(at.get(105)?.mount.name,'R1');
    assert.equal(at.get(98)?.lead.terminal,'5V');
    p.solder=solderStroke(spec,p.solder,[106,107],true);
    assert.ok(Math.abs(solveDC(l).readings[0].ma)<1e-6);
    p.solder=solderStroke(spec,p.solder,padPath(spec,98,111));
    assert.match(solveDC(l).fault,/Short circuit/);
    assert.equal(removePart(l,board).wires.length,0);
  });
}

test('Solder fuses into one indexed surface around corners without bridging a neighbouring row',()=>{
  const mesh=solderSurface(perfSpecs.perfGreenS,[[0,1],[1,2],[1,25],[24,24]]);
  const g=mesh.geometry;
  g.computeBoundingBox();
  assert.ok(g.boundingBox!.min.y>5 && g.boundingBox!.max.y<6.42);
  assert.ok(Array.from(g.attributes.normal.array).every(Number.isFinite));
  const sets=new Map<number,number>();
  function root(n:number):number{
    while(sets.has(n))n=sets.get(n)!;
    return n;
  }
  const ix=g.index!.array;
  for(let i=0;i<ix.length;i+=3){
    for(const other of [ix[i+1],ix[i+2]]){
      const a=root(ix[i]),b=root(other);
      if(a!==b)sets.set(a,b);
    }
  }
  assert.equal(new Set(Array.from(ix,root)).size,2);
  g.dispose();mesh.material.dispose();
});

test('Headers can sit across the dot grid without a breadboard trench',()=>{
  for(const [key,count] of Object.entries({nano:30,espDev:30,nodeMcu:38,sdModule:6,dfPlayer:16})){
    const l=emptyBench();
    l.parts.perfBrownL={x:0,z:0};
    const placed=place(l,key,{x:0,z:0},1)!;
    const pins=parseBench(placed).parts[key].holes!;
    assert.equal(pins.length,count);
    assert.ok(pins.every(id=>id.startsWith('PBL ')));
  }
});
