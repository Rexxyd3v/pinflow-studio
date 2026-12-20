import test from 'node:test';
import assert from 'node:assert/strict';
import {available,byId,emptyBench,getSockets,net,nudgePart,parseBench,pin,place,rotatePart,sdPins,snapMount,socketPoint,worldPoint} from '../src/circuit/bench.ts';
import {duplicateSelection} from '../src/circuit/selection.ts';
import {signals} from '../src/boards/boardSignals.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';

for(const board of ['breadboard','halfboard','fullboard'])test(board+' seats the SD reader on six separate strips in either orientation',()=>{
  for(const turn of [0,1,2,3]){
    const layout=place(emptyBench(),board,{x:30,z:40},turn)!;
    const base=layout.parts[board];
    const mounted=snapMount(layout,'sdModule',worldPoint(base,{x:1.27,z:-10.16}))!;
    const loaded=place(mounted,'microSd',mounted.parts.sdModule)!;
    const rotated=rotatePart(loaded,'sdModule')!;
    assert.deepEqual(rotated.parts.sdModule.holes,loaded.parts.sdModule.holes!.slice().reverse());
    for(const l of [loaded,rotated,nudgePart(loaded,'sdModule','ArrowRight')!,rotatePart(loaded,board)!]){
      const saved=parseBench(JSON.parse(JSON.stringify(l)));
      const reader=saved.parts.sdModule;
      assert.equal(saved.parts.microSd.reader,'sdModule');
      assert.equal(saved.parts.microSd.cardId,loaded.parts.microSd.cardId);
      assert.equal(new Set(reader.holes!.map(net)).size,6);
      reader.holes!.forEach((id,i)=>{
        const socket=byId.get('SD '+sdPins[i])!;
        const hole=byId.get(id)!;
        assert.ok(!available(saved,hole)&&!available(saved,socket));
        const tip=socketPoint(reader,socket),at=socketPoint(saved.parts[board],hole);
        assert.ok(Math.hypot(tip.x-at.x,tip.y-at.y,tip.z-at.z)<.001);
      });
    }
    const loose=place(loaded,'sdModule',{x:180,z:150})!;
    assert.equal(loose.parts.sdModule.holes,undefined);
    assert.equal(loose.parts.microSd.reader,'sdModule');
    assert.ok(available(loose,byId.get('SD CS')!));
    const invalid=structuredClone(loaded);
    invalid.parts.sdModule.holes![0]=invalid.parts.sdModule.holes![1];
    assert.throws(()=>parseBench(invalid));
  }
});

test('Copy a complete SD assembly and preserve direct jumpers on a failed mount',()=>{
  const board=place(emptyBench(),'breadboard',{x:0,z:0})!;
  const l=place(board,'sdModule',{x:1.27,z:-10.16})!;
  const loaded=place(l,'microSd',l.parts.sdModule)!;
  const copy=duplicateSelection(loaded,['breadboard'])!.layout;
  assert.equal(parseBench(copy).parts.microSd2.reader,'sdModule2');
  assert.ok(copy.parts.sdModule2.holes!.every(id=>id.startsWith('BB2 ')));
  const wired=place(board,'sdModule',{x:100,z:0})!;
  wired.wires=[{a:'SD GND',b:'BB B2',color:'#112233'}];
  assert.equal(snapMount(wired,'sdModule',{x:1.27,z:-10.16}),undefined);
  assert.equal(wired.wires.length,1);
});

for(const key of ['uno','nano','espDev','nodeMcu'])test(key+' SPI and power reach the upright SD reader through breadboard strips',()=>{
  const esp=['espDev','nodeMcu'].includes(key)?espFirmware(key).receive([]).esp:undefined;
  const drive={key,esp,outputs:0,driven:0};
  const board=signals(drive,0);
  const gpio=(n:number)=>board.contacts.find(c=>c.n===n)!.id;
  const cs=esp?5:10;
  const l=place(place(emptyBench(),'breadboard',{x:0,z:0})!,'sdModule',{x:1.27,z:-10.16})!;
  const loaded=place(l,'microSd',l.parts.sdModule)!;
  loaded.parts[key]={x:100,z:0};
  getSockets(loaded);
  const power=({uno:'5V',nano:'NANO 5V',espDev:'ESP VIN',nodeMcu:'MCU 5V'} as Record<string,string>)[key];
  const pins=[gpio(cs),gpio(esp?18:13),gpio(esp?23:11),gpio(esp?19:12),power,board.ground];
  loaded.wires=pins.map((b,i)=>({a:'BB E'+(12-i),b,color:'#ffffff'}));
  const read=()=>solveDC(loaded,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,[drive]).storageCards.get(key+':'+cs);
  assert.equal(read(),loaded.parts.microSd.cardId);
  for(let i=0;i<6;i++){
    const [wire]=loaded.wires.splice(i,1);
    assert.equal(read(),undefined,pin('sdModule','SD '+sdPins[i]));
    loaded.wires.splice(i,0,wire);
  }
});
