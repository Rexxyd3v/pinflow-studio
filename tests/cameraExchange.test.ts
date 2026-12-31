import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraExchange} from '../src/boards/esp/cameraExchange.ts';
import {radioReply} from '../src/storage/sdBridge.ts';

const request=(s:string)=>'radio '+Buffer.from('cam|'+s).toString('hex');
test('a queued rover control preempts the next camera chunk without losing firmware events',async()=>{
  let passes=0;
  const events=await cameraExchange([request('frame|320|12'),'serial 41'],async()=>{
    passes++;return ['gpio 4 1',request('read|0')];
  },()=>Uint8Array.of(3),()=>true,()=>passes>0);
  assert.equal(passes,1);
  assert.deepEqual(events,['serial 41','gpio 4 1',request('read|0')]);
});

test('Custom camera requests preserve firmware data, controls and event order',async()=>{
  const sent:string[]=[];
  const events=await cameraExchange([request('frame|320|12'),'gpio 4 1'],async input=>{
    sent.push(input);
    if(sent.length===1)return ['serial 41',request('read|0')];
    return ['gpio 4 0','radio 010203'];
  },op=>op.startsWith('frame')?Uint8Array.of(3,0,0,0):Uint8Array.of(0,128,255),()=>true);
  assert.deepEqual(sent,['radio 5344210103000000\n','radio 534421010080ff\n']);
  assert.deepEqual(events,['gpio 4 1','serial 41','gpio 4 0','radio 010203']);
});

test('Camera exchanges stop when the board disconnects and forward missing sensor errors',async()=>{
  let calls=0;
  const exchange=async(input:string)=>{
    assert.equal(input,radioReply(null));calls++;
    return [request('read|0')];
  };
  await cameraExchange([request('open')],exchange,()=>null,()=>calls===0);
  assert.equal(calls,1);
  const events=await cameraExchange(['serial 42'],exchange,()=>null,()=>true);
  assert.deepEqual(events,['serial 42']);
  assert.equal(calls,1);
});
