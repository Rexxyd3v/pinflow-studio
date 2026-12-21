import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EspPlayer} from '../src/boards/esp/espPlayer.ts';
import {dfFrame} from '../src/audio/dfSerial.ts';

const route={key:'dfPlayer',board:'espDev',tx:17,rx:16,card:'card'};
const data=(values:number[])=>Buffer.from(values).toString('hex');
const line=(n:number)=>'uart 2 16 17 '+data([n]);

test('DFPlayer replies on the initiating ESP UART and validates checksum and board',()=>{
  const sent:string[]=[];
  const player=new EspPlayer('espDev',s=>sent.push(s));
  const reset=dfFrame(12,0,1);
  for(const board of ['nodeMcu','espDev']){
    const bytes=reset.slice();
    if(board==='espDev')bytes[8]^=1;
    for(const n of bytes)assert.equal(player.receive(line(n),[{...route,board}]),undefined);
  }
  assert.equal(sent.length,0);
  const events=reset.map(n=>player.receive(line(n),[route])).filter(Boolean);
  assert.deepEqual(events,[{key:route.key,cmd:12,arg:0}]);
  assert.deepEqual(sent,[0x41,0x3f].map(cmd=>'uart 2 16 17 '+data(dfFrame(cmd,cmd===0x41?0:2))+'\n'));
});

test('Unplugging the card drops unfinished commands and delayed replies',()=>{
  const player=new EspPlayer('espDev',()=>assert.fail('stale reply'));
  const frame=dfFrame(3,1);
  for(const n of frame.slice(0,5))player.receive(line(n),[route]);
  player.update([]);
  player.reply(route.key,1);
  for(const n of frame.slice(5))assert.equal(player.receive(line(n),[route]),undefined);
});
