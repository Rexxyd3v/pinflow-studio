import test from 'node:test';
import assert from 'node:assert/strict';
import {RadioNetwork,packet,simulationSource} from '../src/preview/radio/radio.ts';
function setup(){
  const air=new RadioNetwork();for(const key of ['a','b','c'])air.add(key,key);
  const emit=(key:string,s:string)=>air.receive(key,packet(s));
  const read=(key:string)=>Buffer.from(air.take(key).slice(6).trim(),'hex').toString();
  const drain=(key:string)=>{let s;while((s=read(key))){};};
  emit('a','ap|Lab|12345678');emit('b','join|Lab|12345678');emit('c','join|PinFlow|');
  for(const key of ['a','b','c'])drain(key);
  return {air,emit,read,drain};
}
test('a station keeps wildcard listeners through a WiFi loss, but drops them on reset',()=>{
  const {air,emit,read,drain}=setup();
  emit('b','tcpListen|1|80|4');emit('b','udpBind|2|9000|0.0.0.0|');drain('b');
  emit('b','leave');drain('b');
  emit('b','udpSend|2|192.168.4.1|9000|ff');assert.equal(read('b'),'udpSent|2|0');
  emit('a','tcpConnect|3|192.168.4.2|80');assert.equal(read('a'),'tcpConnected|3|0');
  emit('b','join|Lab|12345678');drain('b');
  emit('a','tcpConnect|4|192.168.4.2|80');assert.match(read('a'),/^tcpConnected\|4\|1/);
  drain('b');emit('b','udpBind|7|9000|0.0.0.0|');assert.equal(read('b'),'udpBound|7|0');
  air.remove('b');air.add('b','new');drain('a');
  emit('b','join|Lab|12345678');drain('b');
  emit('a','tcpConnect|5|192.168.4.2|80');assert.equal(read('a'),'tcpConnected|5|0');
  emit('b','udpBind|7|9000|0.0.0.0|');assert.equal(read('b'),'udpBound|7|9000');
});
test('UDP headers and TCP aliases use simulation adapters without changing hardware code',()=>{
  const source=['WiFiUdp','WiFiUDP','WiFiClient','WiFiServer','WiFiMulti','NetworkUdp','NetworkUDP','NetworkClient','NetworkServer'].map(s=>`#include <${s}.h>`).join('\n');
  assert.equal(simulationSource(source).split('PinFlowRadio.h').length,10);
  assert.match(source,/WiFiUdp/);
});
test('UDP preserves binary packet boundaries and source endpoints; isolates networks and closed sockets',()=>{
  const {emit,read}=setup();
  emit('a','udpBind|1|8000|0.0.0.0|');assert.equal(read('a'),'udpBound|1|8000');
  emit('b','udpBind|2|8001|0.0.0.0|');assert.equal(read('b'),'udpBound|2|8001');
  emit('c','udpBind|3|8000|0.0.0.0|');read('c');
  emit('b','udpSend|2|192.168.4.1|8000|007cff0a');
  assert.equal(read('a'),'udpData|1|192.168.4.2|8001|007cff0a');assert.equal(read('b'),'udpSent|2|1');assert.equal(read('c'),'');
  emit('b','udpSend|2|192.168.20.10|8000|ff');assert.equal(read('c'),'');read('b');
  emit('a','udpStop|1');emit('b','udpSend|2|192.168.4.1|8000|ff');assert.equal(read('a'),'');
});
test('UDP broadcast/multicast, binding conflicts, ephemeral ports and malformed messages',()=>{
  const {emit,read}=setup();
  emit('a','udpBind|1|9000|0.0.0.0|239.1.2.3');read('a');
  emit('a','udpBind|2|9000|0.0.0.0|');assert.equal(read('a'),'udpBound|2|0');
  emit('b','udpBind|3|0|0.0.0.0|');assert.equal(read('b'),'udpBound|3|49152');
  emit('b','udpSend|3|239.1.2.3|9000|ff');assert.equal(read('a'),'udpData|1|192.168.4.2|49152|ff');read('b');
  emit('b','udpSend|3|192.168.4.255|9000|00');assert.equal(read('a'),'udpData|1|192.168.4.2|49152|00');read('b');
  emit('b','udpSend|3|192.168.4.1|9000|zz');assert.equal(read('b'),'udpSent|3|0');assert.equal(read('a'),'');
  emit('a','udpBind|4|70000||');assert.equal(read('a'),'udpBound|4|0');
});
test('TCP accept, bidirectional binary streams, buffer credits and close semantics',()=>{
  const {emit,read}=setup();
  emit('a','tcpListen|1|9000|4');assert.equal(read('a'),'tcpListening|1|1');
  emit('b','tcpConnect|2|192.168.4.1|9000');
  assert.equal(read('a'),'tcpAccept|1|-1|192.168.4.2|49152|9000');assert.equal(read('b'),'tcpConnected|2|1|192.168.4.1|9000|49152');
  emit('a','tcpAcceptAck|-1');
  emit('b','tcpSend|2|007cff');assert.equal(read('a'),'tcpData|-1|007cff');assert.equal(read('b'),'tcpAck|2|3');
  emit('a','tcpConsumed|-1|3');emit('a','tcpSend|-1|ff007c');assert.equal(read('b'),'tcpData|2|ff007c');assert.equal(read('a'),'tcpAck|-1|3');
  emit('a','tcpStop|-1');assert.equal(read('b'),'tcpClosed|2');assert.equal(read('a'),'tcpClosed|-1');
  emit('b','tcpSend|2|ff');assert.equal(read('b'),'tcpAck|2|0');
});
test('TCP rejects unreachable endpoints, full queues and duplicate listeners; disconnect closes only related connections',()=>{
  const {air,emit,read,drain}=setup();
  emit('a','tcpListen|1|9000|1');read('a');
  emit('a','tcpListen|8|9000|1');assert.equal(read('a'),'tcpListening|8|0');
  emit('c','tcpConnect|1|192.168.4.1|9000');assert.equal(read('c'),'tcpConnected|1|0');
  emit('b','tcpConnect|1|192.168.4.1|9000');drain('a');drain('b');
  emit('b','tcpConnect|2|192.168.4.1|9000');assert.equal(read('b'),'tcpConnected|2|0');
  emit('a','tcpAcceptAck|-1');
  for(let i=0;i<16;i++){emit('b','tcpSend|1|'+'ff'.repeat(1024));assert.equal(read('a'),'tcpData|-1|'+'ff'.repeat(1024));assert.equal(read('b'),'tcpAck|1|1024');}
  emit('b','tcpSend|1|ff');assert.equal(read('b'),'tcpAck|1|0');
  emit('a','tcpConsumed|-1|1024');emit('b','tcpSend|1|ff');read('a');assert.equal(read('b'),'tcpAck|1|1');
  air.remove('a');assert.equal(read('b'),'station|0');assert.equal(read('b'),'tcpClosed|1');
});
test('virtual DNS and Wi-Fi scan reflect circuit networks, credentials and hostnames',()=>{
  const {emit,read}=setup();
  emit('a','hostname|servo-arm');assert.equal(read('a'),'hostname|servo-arm');
  emit('b','dns|1|servo-arm.local');assert.equal(read('b'),'dnsResult|1|192.168.4.1');
  emit('c','dns|1|servo-arm.local');assert.equal(read('c'),'dnsResult|1|0.0.0.0');
  emit('b','dns|2|example.com');assert.equal(read('b'),'dnsResult|2|0.0.0.0');
  emit('b','scan');assert.equal(read('b'),'scanItem|PinFlow|0');assert.equal(read('b'),'scanItem|Lab|1');assert.equal(read('b'),'scanDone');
});
test('Bluetooth Classic transports binary bytes and BLE retains exact binary characteristic values',()=>{
  const {air,emit,read}=setup();
  emit('a','spp|0|Arm');emit('b','spp|1|Remote');emit('b','connect|Arm');read('a');read('b');
  emit('b','dataHex|007cff0a');assert.equal(read('a'),'dataHex|007cff0a');
  emit('b','dataHex|zz');assert.equal(read('a'),'');
  emit('a','ble|Arm');emit('a','char|0|ffe0|ffe1|5|');emit('a','advertise');
  const d=air.devices.get('a')!;air.bleLink(d);read('a');d.chars.get('0')!.subscribed=true;
  emit('a','notifyHex|0|007cff0a');assert.deepEqual([...d.chars.get('0')!.bytes!],[0,124,255,10]);
  emit('a','valueHex|0|01000000');assert.deepEqual([...d.chars.get('0')!.bytes!],[1,0,0,0]);
});
