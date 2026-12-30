import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyBench,place,parseBench,removePart,rotatePart,sizes,type Layout} from '../src/circuit/bench.ts';
import {duplicateSelection} from '../src/circuit/selection.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {planUpload} from '../src/storage/cardStorage.ts';
import {fatVolume} from '../src/storage/sdSpi.ts';
import {avrPin} from '../src/boards/boardSignals.ts';

for(const kind of Object.keys(sizes).filter(k=>!['espDev','nodeMcu'].includes(k))){
  test(kind+' placement, rotation, duplication, save/load and delete',()=>{
    const initial=place(emptyBench(),kind,{x:kind.startsWith('chassis')?-100:0,z:0});
    assert.ok(initial);
    const rotated=rotatePart(initial,kind);
    assert.ok(rotated);
    const copy=duplicateSelection(rotated,[kind]);
    if(kind==='armBase'){
      assert.equal(copy,undefined);
      const saved=parseBench(JSON.parse(JSON.stringify(rotated)));
      assert.equal(saved.parts.armBase.turn,1);
      for(const id of ['servo','servo2','servo3','servo4'])assert.equal(saved.parts[id].turn,1);
      const removed=removePart(saved,kind);
      assert.equal(removed.arm,undefined);
      assert.ok(Object.values(removed.parts).every(p=>p.armJoint===undefined));
      assert.ok(place(parseBench(removed),kind,{x:0,z:0}));
      return;
    }
    assert.ok(copy);
    const saved=parseBench(JSON.parse(JSON.stringify(copy.layout)));
    const id=copy.keys[0];
    assert.ok(saved.parts[id]&&!saved.parts[id].hidden);
    assert.equal(saved.parts[id].turn,saved.parts[kind].turn);
    const removed=removePart(saved,id);
    assert.ok(removed.parts[kind]&&!removed.parts[kind].hidden);
    assert.ok(!removed.parts[id]||removed.parts[id].hidden);
  });
}

function example():Layout{
  return parseBench(JSON.parse(readFileSync(new URL('../examples/DFPlayer-Mini.pinflow.json',import.meta.url),'utf8')).circuit);
}
for(const key of ['uno','nano']){
  test(key+' standalone DFPlayer buttons, analog keys and DAC channels',()=>{
    const l=example();
    if(key==='nano'){
      l.parts.nano=l.parts.uno;delete l.parts.uno;
      for(const w of l.wires)if(/^(D|GND|5V)/.test(w.a))w.a=avrPin(key,w.a.startsWith('GND')?'GND':w.a);
    }
    const link=(a:string,b:string)=>l.wires.push({a,b,color:'#123456'});
    link('DF DAC_L',avrPin(key,'A0'));link('DF DAC_R',avrPin(key,'A1'));
    const drive={key,driven:0,outputs:0,audioLoad:{dfPlayer:{playing:true,rms:0,amps:0,watts:0,dac:{L:.25,R:-.25}}}};
    const run=()=>solveDC(l,0,0,undefined,{},undefined,{},{},.02,undefined,undefined,[drive]);
    const r=run();
    assert.deepEqual(r.players[0].keys,[]);
    assert.deepEqual(r.digital.analog?.slice(0,2),[1.9,1.4]);
    link('DF IO1','DF GND');
    assert.deepEqual(run().players[0].keys,['prev']);
    l.wires.pop();
    l.parts.resistor2={x:100,z:100,resistance:3000};
    link('DF ADKEY2','R2 A');link('R2 B','DF GND');
    assert.deepEqual(run().players[0].keys,['track6']);
  });
}

test('FAT keeps same-name files in different folders separate and deletes only one',()=>{
  const changes:string[]=[];
  const disk=fatVolume(['01','02'].map((dir,i)=>({name:dir+'/001.MP3',size:1,read:()=>Uint8Array.of(i+1)})),
    file=>changes.push((file.deleted?'remove ':'save ')+file.name));
  const root=32+2048;
  const address=(data:Uint8Array,offset:number)=>root+(new DataView(data.buffer).getUint16(offset+26,true)-2)*64;
  const first=address(disk(root),0),second=address(disk(root),32);
  assert.equal(disk(address(disk(first),64))[0],1);
  assert.equal(disk(address(disk(second),64))[0],2);
  const bytes=disk(first);bytes[64]=229;disk.write(first,bytes);
  assert.deepEqual(changes,['remove 01/001.MP3']);
  assert.equal(disk(address(disk(second),64))[0],2);
});

for(const key of ['uno','nano']){
  test(key+' actual AREF header and independent ADC channels',()=>{
    const l=emptyBench();
    l.parts[key]={x:0,z:0};
    const drive={key,outputs:0,driven:0};
    const solve=()=>solveDC(l,0,0,undefined,{},undefined,{},{},.02,undefined,undefined,[drive]).digital;
    const link=(a:string,b:string)=>l.wires.push({a:avrPin(key,a),b:avrPin(key,b),color:'#123456'});
    assert.equal(solve().aref,undefined);
    link('AREF','GND');
    assert.equal(solve().aref,0);
    l.wires=[];
    link('AREF','3V3');link('5V','A0');
    if(key==='nano'){link('3V3','A6');link('GND','A7');}
    const data=solve();
    assert.equal(data.aref,3.3);
    assert.equal(data.avcc,5);
    assert.equal(data.analog?.[0],5);
    if(key==='nano')assert.deepEqual(data.analog?.slice(6),[3.3,0]);
  });
  test(key+' reset and supply recovery',()=>{
    const l=emptyBench();l.parts[key]={x:0,z:0};
    const digital=()=>solveDC(l,0,0,undefined,{},undefined,{},{},.02,undefined,undefined,[{key,outputs:0,driven:0}]).digital;
    for(const pad of key==='nano'?['RST1','RST2']:['RESET']){
      l.wires=[{a:avrPin(key,pad),b:avrPin(key,'GND'),color:'#123456'}];
      assert.ok(digital().reset);
      l.wires=[];
      assert.ok(!digital().reset);
    }
    l.parts[key].usb=false;
    assert.ok(digital().reset);
    l.parts[key].usb=true;
    assert.ok(!digital().reset);
  });
}

test('folder imports do not shadow files or rename a dotted directory',()=>{
  const file={name:'old.dir/song',size:1};
  assert.deepEqual(planUpload([],[file,file]),['old.dir/song','old.dir/song (1)']);
  assert.throws(()=>planUpload([{card:'a',name:'OLD.DIR',size:1,modified:1}],[file]));
  assert.throws(()=>planUpload([],[{name:'../song',size:1}]));
});

test('a floating LED terminal does not acquire reverse voltage from unrelated components',()=>{
  const l=emptyBench();
  l.parts.uno={x:0,z:0};l.parts.led={x:60,z:0};
  l.wires=[{a:'5V',b:'LED −',color:'#123456'}];
  assert.equal(solveDC(l).readings[0].state,'Off');
  l.wires.push({a:'GND',b:'LED +',color:'#123456'});
  assert.notEqual(solveDC(l).readings[0].state,'Off');
});
