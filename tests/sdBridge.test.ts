import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,place,getSockets} from '../src/circuit/bench.ts';
import {signals} from '../src/boards/boardSignals.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {radioQuery,radioReply} from '../src/storage/sdBridge.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';

for(const key of ['uno','nano','espDev','nodeMcu']){
  test(key+' SD card requires correct SPI, power and selected CS',()=>{
    const esp=['espDev','nodeMcu'].includes(key)?espFirmware(key).receive([]).esp:undefined;
    const drive={key,esp,outputs:0,driven:0};
    const board=signals(drive,0);
    const gpio=(n:number)=>board.contacts.find(c=>c.n===n)!.id;
    const cs=esp?5:10;
    const l=place(place(emptyBench(),'sdModule',{x:0,z:0})!,'microSd',{x:0,z:0})!;
    l.parts[key]={x:100,z:0};
    l.parts.speaker={x:-90,z:0};
    l.parts.resistor={x:20,z:60};
    getSockets(l);
    const power=({uno:'5V',nano:'NANO 5V',espDev:'ESP VIN',nodeMcu:'MCU 5V'} as Record<string,string>)[key];
    l.wires=[['SD VCC',power],['SD GND',board.ground],['SD CS',gpio(cs)],['SD SCK',gpio(esp?18:13)],['SD MOSI',gpio(esp?23:11)],['SD MISO',gpio(esp?19:12)],['SPK +','R1 B'],['R1 A',gpio(esp?25:9)],['SPK −',board.ground]].map(([a,b])=>({a,b,color:'#ffffff'}));
    const measure=()=>solveDC(l,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,[drive]);
    assert.equal(measure().storageCards.get(key+':'+cs),l.parts.microSd.cardId);
    assert.equal(measure().storageCards.get(key+':'+4),undefined);
    l.wires.splice(5,1);
    assert.equal(measure().storageCards.get(key+':'+cs),undefined);
  });
}
test('SD radio binary packet',()=>{
  assert.equal(radioQuery('radio '+Buffer.from('sdreq|5|B|0|').toString('hex')),'5|B|0|');
  assert.equal(radioReply(Uint8Array.of(0,255)),'radio 5344210100ff\n');
});
