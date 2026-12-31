import test from 'node:test';
import assert from 'node:assert/strict';
import {RadioNetwork,packet} from '../src/preview/radio/radio.ts';
const turn=()=>new Promise<void>(resolve=>setImmediate(resolve));
const hex=(s:string)=>Buffer.from(s).toString('hex');
function setup(air=new RadioNetwork()){
  for(const key of ['a','b','c'])air.add(key,key);
  const emit=(key:string,text:string)=>air.receive(key,packet(text));
  const read=(key:string)=>Buffer.from(air.take(key).slice(6).trim(),'hex').toString();
  const all=(key:string)=>{const result=[];let value;while((value=read(key)))result.push(value);return result;};
  return {air,emit,read,all};
}
test('static addresses reject collisions and reconnect opt-out requires a new join',()=>{
  const {air,emit,all}=setup();
  emit('a','ap|Lab|12345678');
  emit('b','ipConfig|192.168.4.42|192.168.4.1|255.255.255.0|0.0.0.0');
  assert.ok(all('b').includes('ipConfig|1'));
  emit('b','join|Lab|12345678');assert.equal(air.devices.get('b')!.ip,'192.168.4.42');
  emit('c','ipConfig|192.168.4.42|192.168.4.1|255.255.255.0|');assert.ok(all('c').includes('ipConfig|0'));
  emit('b','autoReconnect|0');emit('a','apOff');emit('a','ap|Lab|12345678');
  assert.equal(air.devices.get('b')!.ip,'');
  emit('b','join|Lab|12345678');assert.equal(air.devices.get('b')!.ip,'192.168.4.42');
});
test('HTTPClient outbound requests require an uplink and preserve methods, headers and large UTF-8 responses',async()=>{
  const calls:unknown[]=[];
  const body='🌐'.repeat(3000);
  const {air,emit,all}=setup(new RadioNetwork(async(...args)=>{calls.push(args);return {status:503,type:'text/plain',body};}));
  emit('a','ap|Lab|');emit('b','join|Lab|');all('a');all('b');
  emit('b','fetch2|1|PATCH|https://example.com/control|'+hex('{"X-Token":"value"}')+'|'+hex('angle=90'));
  await turn();assert.equal(calls.length,0);all('b');
  emit('a','join|PinFlow|');all('a');all('b');
  emit('b','fetch2|2|PATCH|https://example.com/control|'+hex('{"X-Token":"value"}')+'|'+hex('angle=90'));
  await turn();const packets=all('b');
  assert.deepEqual(calls,[['https://example.com/control','PATCH','angle=90',{'X-Token':'value'}]]);
  assert.equal(packets[0],'resultBegin|2|503|12000');assert.equal(packets.at(-1),'resultEnd|2');
  const restored=Buffer.concat(packets.filter(p=>p.startsWith('resultChunk')).map(p=>Buffer.from(p.split('|')[3],'hex'))).toString();
  assert.equal(restored,body);
  for(const key of [...air.devices.keys()])air.remove(key);
});
test('ESP-NOW preserves binary payloads, checks channel and reports unicast failure after removal',()=>{
  const {air,emit,read,all}=setup();const a=air.devices.get('a')!,b=air.devices.get('b')!;
  emit('a','nowEnable|1');emit('b','nowEnable|1');emit('a','nowSend|'+b.mac+'|007cff');
  assert.equal(read('b'),'nowRecv|'+a.mac+'|007cff');assert.equal(read('a'),'nowSent|'+b.mac+'|1');
  b.channel=2;emit('a','nowSend|'+b.mac+'|ff');assert.equal(read('a'),'nowSent|'+b.mac+'|0');assert.equal(read('b'),'');
  emit('a','nowSend|ffffffffffff|ff');assert.equal(read('a'),'nowSent|ffffffffffff|1');assert.equal(read('b'),'');
  air.remove('b');all('a');emit('a','nowSend|'+b.mac+'|ff');assert.equal(read('a'),'nowSent|'+b.mac+'|0');
});
test('disconnect discards undelivered BLE writes before a reconnect',()=>{
  const {air,emit,all}=setup();const a=air.devices.get('a')!;
  emit('a','ble|Sensor');emit('a','char|0|ffe0|ffe1|7|');emit('a','advertise');
  emit('b','bleConnect|1|'+a.mac);all('a');all('b');
  emit('b','bleWrite|3|0|007cff');
  assert.equal(a.queue.length,1);
  air.remove('b');
  assert.ok(!all('a').some(text=>text.startsWith('centralWrite|')));
});
test('BLE central discovers a server, reads/writes binary characteristics, subscribes and disconnects',()=>{
  const {air,emit,read,all}=setup();const a=air.devices.get('a')!,b=air.devices.get('b')!;
  emit('a','ble|Sensor');emit('a','char|0|ffe0|ffe1|7|');emit('a','advertise');
  emit('b','bleScan');assert.deepEqual(all('b'),['bleScanItem|'+a.mac+'|'+hex('Sensor')+'|ffe0','bleScanDone']);
  emit('b','bleConnect|1|'+a.mac);assert.equal(read('a'),'bleLink|1');
  assert.deepEqual(all('b'),['bleRemote|1|0|ffe0|ffe1|7','bleCentralConnected|1|1']);
  emit('b','bleRead|2|0|');assert.equal(read('a'),'read|0');emit('a','valueHex|0|007cff');assert.equal(read('b'),'bleResult|2|1|007cff');
  emit('b','bleSubscribe|0|1');emit('a','notifyHex|0|ff00');assert.equal(read('b'),'bleNotify|0|ff00');
  emit('b','bleWrite|3|0|007cff');assert.equal(read('a'),'centralWrite|3|0|007cff');emit('a','bleWriteAck|3');assert.equal(read('b'),'bleResult|3|1|');
  air.remove('a');assert.equal(b.connected,false);assert.ok(all('b').includes('bleCentralDisconnected'));
});
test('outbound TLS keeps verification enabled and closes the native connection when the board stops',async()=>{
  const calls:{action:string;token:string;tls?:boolean;verify?:boolean;ca?:string}[]=[];
  const {air,emit,all}=setup(new RadioNetwork(undefined,async input=>{calls.push(input);return {connected:true,bytes:[],written:input.bytes?.length??0,address:'93.184.216.34'};}));
  emit('b','join|PinFlow|');all('b');emit('b','tcpConnect|1|example.com|443|1|1|'+hex('certificate'));
  await turn();assert.ok(all('b').some(p=>p.startsWith('tcpConnected|1|1|93.184.216.34|443|')));
  assert.equal(calls[0].tls,true);assert.equal(calls[0].verify,true);assert.equal(calls[0].ca,'certificate');
  air.remove('b');await turn();assert.ok(calls.some(c=>c.action==='close'));
});
