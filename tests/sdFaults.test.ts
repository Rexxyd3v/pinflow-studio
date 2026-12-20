import test from 'node:test';
import assert from 'node:assert/strict';
import {cardUsed,checksum,clusterBytes,dataStart,formattedCapacity,planUpload,verifyCardFile} from '../src/storage/cardStorage.ts';
import {fatVolume,sdSpi} from '../src/storage/sdSpi.ts';

const fill={name:'FILL.BIN',size:formattedCapacity-clusterBytes};
const read=()=>new Uint8Array(512);
test('full FAT32 volume charges implicit folders, directory growth and partial clusters',()=>{
  assert.equal(cardUsed([fill]),formattedCapacity);
  assert.deepEqual(planUpload([],[fill]),[fill.name]);
  assert.throws(()=>planUpload([], [fill,{name:'EXTRA',size:1}]),/space/);
  assert.throws(()=>planUpload([], [{...fill,size:fill.size+1}]),/space/);
  assert.throws(()=>fatVolume([{...fill,size:fill.size+1,read}]),/full/);
  assert.throws(()=>planUpload([],[{...fill,name:'DIR/FILL.BIN'}]),/space/);
  const many=Array.from({length:1021},(_,i)=>({name:String(i),size:0}));
  assert.equal(cardUsed(many),clusterBytes);
  assert.equal(cardUsed([...many,{name:'more',size:0}]),2*clusterBytes);
  assert.equal(cardUsed([{name:'dir',directory:true,size:0},{name:'dir/file',size:1}]),3*clusterBytes);
});

test('missing, truncated and same-length damaged blobs fail validation, old cards remain readable',async()=>{
  const data=new Blob(['123456789']);
  const file={name:'LOG.TXT',card:'a',modified:1,size:9,crc32:await checksum(data)};
  assert.equal(file.crc32,0xcbf43926);
  for(const bad of [undefined,data.slice(0,8),new Blob(['123456788'])]){
    await assert.rejects(verifyCardFile(file,bad),/Corrupt microSD file LOG.TXT/);
  }
  assert.equal(await verifyCardFile(file,data),data);
  assert.equal(await verifyCardFile({...file,crc32:undefined},data),data);
});

test('a malformed directory record cannot commit a sibling deletion or leak another file',()=>{
  const saved:string[]=[];
  const disk=fatVolume(['A.TXT','B.TXT'].map(name=>({name,size:1,read})),file=>saved.push(file.name));
  const initial=disk(dataStart);
  for(const field of [0,11,26,28]){
    const damaged=initial.slice();
    damaged[0]=229;
    damaged[32+field]=field===26?3:field===28?2:field===11?8:0;
    assert.equal(disk.write(dataStart,damaged),false);
    assert.deepEqual(disk(dataStart),initial);
    assert.deepEqual(saved,[]);
  }
  const table=disk(32);
  new DataView(table.buffer).setUint32(12,3,true);
  assert.equal(disk.write(32,table),false);
  assert.deepEqual(disk(32),disk(1056));
  const cyclic=disk(32);
  const view=new DataView(cyclic.buffer);
  view.setUint32(12,5,true);view.setUint32(20,3,true);
  assert.equal(disk.write(32,cyclic),false);
  assert.deepEqual(disk(32),disk(1056));
  assert.deepEqual(saved,[]);
});

test('CS release before both CRC bytes discards partial SPI blocks and accepts the next command',()=>{
  const disk=fatVolume([]);
  const send=sdSpi(disk);
  const sector=dataStart+64;
  function command(cmd:number,arg=0){
    [64+cmd,0,0,arg>>8,arg&255,255].forEach(send);
    return send(255);
  }
  assert.equal(command(41),0);
  for(const count of [0,1,511,512,513]){
    assert.equal(command(24,sector),0);
    send(254);
    for(let i=0;i<count;i++)send(42);
    send.deselect();
    assert.deepEqual(disk(sector),read());
  }
  assert.equal(command(24,sector),0);
  send(254);
  for(let i=0;i<514;i++)send(42);
  assert.equal(send(255),5);
  assert.deepEqual(disk(sector),read().fill(42));
});
