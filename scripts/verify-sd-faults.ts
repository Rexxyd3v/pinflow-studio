// Run after compiling tests/fixtures/CardFaultQA into .verification/CardFaultQA-{uno,nano}.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createUno,type UnoSerial} from '../src/boards/avr/uno.ts';
import type {SpiPort} from '../src/simulation/spi.ts';
import {emptyDigitalWiring} from '../src/electronics/digital.ts';
import {formattedCapacity,clusterBytes} from '../src/storage/cardStorage.ts';
import {fatVolume,sdSpi} from '../src/storage/sdSpi.ts';

for(const board of ['uno','nano']){
  const hex=readFileSync('.verification/CardFaultQA-'+board+'/CardFaultQA.ino.hex','utf8');
  function boot(volume:ReturnType<typeof fatVolume>){
    const serial:UnoSerial={incoming:[],outgoing:[],listening:false};
    const spi:SpiPort={cards:new Map([[10,sdSpi(volume)]]),send:event=>{
      if('call' in event)spi.receive?.({result:{id:event.call.id,byte:255}});
    }};
    const run=createUno(hex,undefined,undefined,{serial,wiring:emptyDigitalWiring,spi});
    for(let ms=0;ms<15000&&!serial.outgoing.includes(10);ms+=25)run(25);
    return Buffer.from(serial.outgoing).toString().trim();
  }
  let checkpoint=new Blob();
  const disk=fatVolume([],file=>{checkpoint=file.blob;});
  assert.equal(boot(disk),'CUT');
  assert.equal(await checkpoint.text(),'SAFE\r\n');
  const bytes=new Uint8Array(await checkpoint.arrayBuffer());
  assert.equal(boot(fatVolume([{name:'SAFE.TXT',size:bytes.length,read:start=>bytes.slice(start,start+512)}])),'SAFE');
  console.log(board+' interrupted write recovered');
  const full=fatVolume([{name:'FILL.BIN',size:formattedCapacity-clusterBytes,read:()=>new Uint8Array(512)}],
    file=>{assert.equal(file.name,'PROBE.TXT');assert.equal(file.blob.size,0);});
  assert.equal(boot(full),'FULL');
  console.log(board+' full card rejected write');
}
