import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseBench,pin} from '../src/circuit/bench.ts';
import {avrPin} from '../src/boards/boardSignals.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {fatVolume} from '../src/storage/sdSpi.ts';
import {dataStart,cluster} from '../src/storage/cardStorage.ts';

function readers(key:string){
  const layout=parseBench(JSON.parse(readFileSync('examples/SDLog.pinflow.json','utf8')).circuit);
  if(key==='nano'){
    layout.parts.nano=layout.parts.uno;
    delete layout.parts.uno;
    for(const w of layout.wires)w.a=avrPin(key,w.a);
  }
  const run=()=>solveDC(layout,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,
    [{key,outputs:0,driven:0}]).storageCards;
  return {layout,run};
}
for(const key of ['uno','nano']){
  test(key+' SD requires power, common ground and all four correctly routed SPI wires',()=>{
    const {layout:l,run}=readers(key);
    const id=l.parts.microSd.cardId;
    for(const w of [...l.wires]){
      l.wires.splice(l.wires.indexOf(w),1);
      assert.equal(run().size,0,w.b);
      l.wires.push(w);
      assert.equal(run().get(key+':10'),id);
    }
    const [a,b]=l.wires.filter(w=>w.b==='SD MOSI'||w.b==='SD MISO');
    [a.b,b.b]=[b.b,a.b];
    assert.equal(run().size,0);
    [a.b,b.b]=[b.b,a.b];
    const cs=l.wires.find(w=>w.b==='SD CS')!;
    cs.a=avrPin(key,'D11');
    assert.equal(run().size,0);
    cs.a=avrPin(key,'D7');
    assert.equal(run().get(key+':7'),id);
    l.parts.microSd.hidden=true;
    assert.equal(run().size,0);
  });
  test(key+' two SD readers share SPI but must use distinct CS pins',()=>{
    const {layout:l,run}=readers(key);
    l.parts.sdModule2={x:0,z:50};
    const card=l.parts.microSd2={x:0,z:50,cardId:crypto.randomUUID(),reader:'sdModule2'};
    for(const w of [...l.wires])l.wires.push({...w,a:w.b==='SD CS'?avrPin(key,'D9'):w.a,b:pin('sdModule2',w.b)});
    const cards=run();
    assert.equal(cards.size,2);
    assert.equal(cards.get(key+':9'),card.cardId);
    assert.equal(cards.get(key+':10'),l.parts.microSd.cardId);
    l.wires.find(w=>w.b==='SD2 CS')!.a=avrPin(key,'D10');
    assert.equal(run().size,0);
  });
}

test('overwrites sync without a directory write but append bytes wait for file size',async()=>{
  const bytes=Uint8Array.from({length:514},(_,i)=>i);
  const saved:Blob[]=[];
  const disk=fatVolume([{name:'FILE.BIN',size:bytes.length,blob:new Blob([bytes]),read:i=>bytes.slice(i,i+512)}],
    file=>saved.push(file.blob));
  const sector=dataStart+cluster;
  const a=disk(sector),b=disk(sector+1);
  a[511]=42;b[0]=22;b[2]=54;
  disk.write(sector,a);disk.write(sector+1,b);
  assert.equal(saved.length,2);
  bytes.set([42,22],511);
  assert.deepEqual(new Uint8Array(await saved[1].arrayBuffer()),bytes);
  const dir=disk(dataStart);
  new DataView(dir.buffer).setUint32(28,515,true);
  disk.write(dataStart,dir);
  assert.deepEqual(new Uint8Array(await saved[2].arrayBuffer()),Uint8Array.from([...bytes,54]));
});
