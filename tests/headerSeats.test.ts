import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,getSockets,byId,available,net,socketPoint,worldPoint,parseBench,pin,
  snapMount,place,pairFemaleHeader,headerPad,rotatePart,nudgePart,removePart,topOf,lift} from '../src/circuit/bench.ts';
import {duplicateSelection,transformSelection,selectionSet} from '../src/circuit/selection.ts';
import {headerBoards,headerPins,type HeaderKind} from '../src/boards/esp/espPins.ts';
import {solveDC,connectedNet} from '../src/electronics/dc.ts';

function pair(count=40,turn=0,kind:HeaderKind='nano'){
  const l=emptyBench();
  l.parts.femaleHeader={x:0,z:0,turn,pinCount:count};
  const paired=pairFemaleHeader(l,'femaleHeader',kind)!;
  const center=worldPoint(l.parts.femaleHeader,{x:0,z:headerBoards[kind].span*1.27});
  return {paired,center};
}

for(const kind of Object.keys(headerBoards) as HeaderKind[]){
  test(kind+' matches every pin on long headers in either direction and all rotations',()=>{
    for(let turn=0;turn<4;turn++){
      const {paired,center}=pair(40,turn,kind);
      paired.parts.femaleHeader2.turn=(turn+2)%4;
      const seated=snapMount(paired,kind,center)!;
      for(const l of [seated,rotatePart(seated,kind)!]){
        const saved=parseBench(JSON.parse(JSON.stringify(l)));
        const p=saved.parts[kind];
        const pins=headerPins(kind);
        assert.equal(p.holes!.length,pins.length);
        assert.equal(lift(kind,p)+8,topOf('femaleHeader',paired.parts.femaleHeader));
        for(const [i,s] of pins.entries()){
          const contact=byId.get(p.holes![i])!;
          const tip=worldPoint(p,s),socket=socketPoint(saved.parts[contact.part],contact);
          assert.ok(Math.hypot(tip.x-socket.x,tip.z-socket.z)<.01);
          assert.ok(!available(saved,contact));
          assert.ok(!available(saved,byId.get(s.id)!));
        }
        if(kind==='nano')assert.ok(available(saved,byId.get('NANO ICSP 5V')!));
        assert.ok(available(saved,byId.get('HDR-F 1')!));
      }
    }
  });
}

for(const key of ['halfboard','perfGreenM']){
  test('Nano → female header → '+key+' carries signals and power through both rows',()=>{
    const start=emptyBench();
    start.parts[key]={x:0,z:0};
    start.parts.femaleHeader={x:0,z:110,pinCount:15};
    const one=snapMount(start,'femaleHeader',{x:0,z:-7.62})!;
    const two=pairFemaleHeader(one,'femaleHeader','nano')!;
    const l=place(two,'nano',{x:0,z:0})!;
    assert.equal(l.parts.nano.rise,8.5);
    const {links}=solveDC(parseBench(l));
    for(const [i,s] of headerPins('nano').entries()){
      const id=l.parts.nano.holes![i];
      const pad=headerPad(l,id)!;
      const nodes=connectedNet(links,s.id);
      assert.ok(nodes.has(id)&&nodes.has(net(pad)),s.name);
    }
    assert.ok(!connectedNet(links,'NANO D5').has('NANO D6'));
    const ids=selectionSet(l,[key]);
    assert.equal(ids.size,4);
    for(const moved of [rotatePart(l,key)!,transformSelection(l,[key],56,-8,1)!,duplicateSelection(l,[key])!.layout]){
      assert.ok(parseBench(moved));
    }
    const removed=removePart(l,key);
    assert.ok(!removed.parts.nano||removed.parts.nano.hidden);
    assert.ok(parseBench(removed));
  });
}

test('a GPIO drives a physical circuit through both tiers of contacts',()=>{
  const l=emptyBench();
  l.parts.halfboard={x:0,z:0};
  l.parts.femaleHeader={x:0,z:110,pinCount:15};
  const rows=pairFemaleHeader(snapMount(l,'femaleHeader',{x:0,z:-7.62})!,'femaleHeader','nano')!;
  const wired=place(rows,'nano',{x:0,z:0})!;
  wired.parts.led={x:70,z:0};
  wired.parts.resistor={x:125,z:0,resistance:330};
  wired.wires=[
    {a:'BBH A10',b:'R1 A',color:'#ffaa12'},
    {a:'R1 B',b:'LED +',color:'#ffaa12'},
    {a:'LED −',b:'BBH A19',color:'#222222'},
  ];
  for(const mode of ['high','low'] as const){
    wired.parts.nano.gpio={10:mode};
    const reading=solveDC(parseBench(wired)).readings[0];
    assert.equal(reading.state==='On',mode==='high');
    if(mode==='high')assert.ok(reading.ma>8&&reading.ma<10);
  }
});

test('headers may be reused after sliding, detaching and reinserting a Nano',()=>{
  const {paired,center}=pair();
  const l=snapMount(paired,'nano',center)!;
  const shifted=nudgePart(l,'nano','ArrowRight')!;
  assert.ok(Math.abs(shifted.parts.nano.x-l.parts.nano.x-2.54)<.01);
  assert.ok(!nudgePart(l,'nano','ArrowDown'));
  for(const id of ['femaleHeader','femaleHeader2']){
    assert.ok(!place(l,id,{x:180,z:0}));
    assert.ok(!rotatePart(l,id));
    assert.ok(!transformSelection(l,[id],12,0));
    assert.ok(parseBench(removePart(l,id)));
  }
  assert.ok(!snapMount(l,'nano2',center));
  const off=place(l,'nano',{x:90,z:55})!;
  assert.ok(!off.parts.nano.holes&&!off.parts.nano.rise);
  assert.ok(available(off,byId.get(l.parts.nano.holes![0])!));
  assert.ok(parseBench(snapMount(off,'nano',center)!));
  const copy=duplicateSelection(l,['femaleHeader','femaleHeader2'])!;
  assert.ok(parseBench(copy.layout).parts.nano2.holes?.every(id=>id.startsWith('HDR-F3 ')||id.startsWith('HDR-F4 ')));
});

test('wrong spacing, short rows, occupied contacts and invalid saved seats are rejected',()=>{
  const {paired,center}=pair(15);
  const wrong=structuredClone(paired);
  wrong.parts.femaleHeader2.z+=1;
  assert.ok(!snapMount(wrong,'nano',center));
  wrong.parts.femaleHeader.pinCount=14;
  assert.ok(!pairFemaleHeader(wrong,'femaleHeader','nano'));
  const l=snapMount(paired,'nano',center)!;
  l.parts.nano.holes!.reverse();
  assert.throws(()=>parseBench(l));
  const wired=structuredClone(paired);
  wired.parts.uno={x:100,z:0};
  wired.wires.push({a:'D5',b:'HDR-F2 7',color:'#224477'});
  assert.ok(!snapMount(wired,'nano',center));
  wired.parts.nano={x:100,z:90};
  getSockets(wired);
  wired.wires[0].b=pin('nano','NANO D2');
  assert.ok(!snapMount(wired,'nano',center));
});
