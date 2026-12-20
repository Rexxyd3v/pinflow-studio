import test from 'node:test';
import assert from 'node:assert/strict';
import {fatVolume,sdSpi} from '../src/storage/sdSpi.ts';

const root=32+2*1024;
const first=root+64;
test('SPI CMD24 accepts a full sector only after card initialisation, then returns it through CMD17',()=>{
  const send=sdSpi(fatVolume([]));
  function command(n:number,arg=0){
    [64+n,arg>>>24,arg>>>16&255,arg>>>8&255,arg&255,255].forEach(send);
    return send(255);
  }
  assert.notEqual(command(24,first),0);
  assert.equal(command(0),1);
  assert.equal(command(55),1);
  assert.equal(command(41),0);
  assert.equal(command(24,first),0);
  const data=Uint8Array.from({length:512},(_,i)=>i*31);
  send(254);data.forEach(send);send(255);send(255);
  assert.equal(send(255)&31,5);
  assert.equal(send(255),0);
  assert.equal(send(255),255);
  assert.equal(command(13),0);
  assert.equal(send(255),0);
  for(let i=0;i<2;i++){
    assert.equal(command(17,first),0);
    assert.equal(send(255),254);
    assert.deepEqual(Uint8Array.from({length:512},()=>send(255)),data);
    send(255);send(255);
  }
});

test('directory sync appends across FAT clusters and retains original upload name and binary data',async()=>{
  const source=new Uint8Array(32768).fill(41);
  const saved:Blob[]=[];
  const name='Long upload name.bin';
  const disk=fatVolume([{name,size:source.length,blob:new Blob([source]),read:start=>source.slice(start,start+512)}],
    f=>{assert.equal(f.name,name);saved.push(f.blob);});
  const dir=disk(root);
  assert.equal(dir[11]&1,0);
  const table=disk(32),v=new DataView(table.buffer);
  v.setUint32(12,5,true);
  v.setUint32(20,0xfffffff,true);
  disk.write(32,table);
  assert.deepEqual(disk(1056),disk(32));
  const data=new Uint8Array(512);
  data.set([0,128,255]);
  disk.write(first+128,data);
  assert.equal(saved.length,0);
  new DataView(dir.buffer).setUint32(28,source.length+3,true);
  disk.write(root,dir);
  assert.equal(saved.length,1);
  assert.deepEqual(new Uint8Array(await saved[0].arrayBuffer()),Uint8Array.from([...source,0,128,255]));
  assert.equal(disk.write(0,data),false);
});
