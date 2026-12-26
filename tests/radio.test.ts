import {solveDC} from '../src/electronics/dc.ts';
import {boardFrame} from '../src/simulation/simulationFrame.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RadioNetwork,packet,simulationSource} from '../src/preview/radio/radio.ts';
import {readFileSync} from 'node:fs';
import {parseProject} from '../src/app/projects.ts';

function setup(){
  const air=new RadioNetwork();
  for(const key of ['a','b','c'])air.add(key,key);
  const [a,b,c]=air.devices.values();
  const emit=(key:string,s:string)=>air.receive(key,packet(s));
  const read=(key:string)=>Buffer.from(air.take(key).slice(6).trim(),'hex').toString();
  return {air,a,b,c,emit,read};
}

test('ESP simulation redirects wireless headers, retaining user source and unrelated includes',()=>{
  const project=parseProject(readFileSync('examples/esp32-wireless.pinflow.json','utf8'));
  const {drives}=boardFrame(['espDev','nodeMcu'].map(key=>({key,state:{
    outputs:0,driven:0,ms:0,esp:{key,sda:21,scl:22,gpio:{18:'high' as const}}
  }})));
  const [servo]=solveDC(project.circuit!,0,0,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,drives).servos;
  assert.equal(servo.pin,18);
  assert.equal(servo.volts,5);
  assert.equal(servo.issue,'');
  const src=project.code!;
  assert.match(simulationSource(src),/^#include "PinFlowRadio.h"/);
  assert.match(src,/#include <WiFi.h>/);
  assert.match(simulationSource(project.sketches!.nodeMcu.code),/PinFlowRadio/);
  assert.equal(simulationSource('# include "WiFi.h"\n#include <Wire.h>\n// #include <WiFi.h>'),
    '# include "PinFlowRadio.h"\n#include <Wire.h>\n// #include <WiFi.h>');
});

test('STA requires matching AP credentials and reconnects when the AP returns',async()=>{
  const {a,b,c,air,emit,read}=setup();
  emit('b','join|Lab|12345678');
  emit('c','join|Lab|wrong');
  emit('a','ap|Lab|12345678');
  emit('a','listen|80');
  assert.equal(a.addresses[0],'192.168.4.1');
  assert.equal(b.ip,'192.168.4.2');
  assert.equal(c.ip,'');
  assert.equal(read('b'),'station|0');
  assert.equal(read('b'),'station|192.168.4.2');
  assert.deepEqual(air.urls(),[]);
  assert.ok(air.connectWifi('Lab','12345678'));
  const url=air.urls()[0].url;
  assert.equal((await air.request(url,'GET','',c)).status,503);
  const pending=air.request(url,'GET','',b);
  air.remove('a');
  assert.equal((await pending).status,503);
  assert.equal(b.ip,'');
  air.add('a','new');
  emit('a','ap|Lab|12345678');
  assert.equal(b.ip,'192.168.4.2');
  assert.deepEqual(air.urls(),[]);
});

test('HTTP client and Web Preview pair replies by server and ID, preserving body delimiters',async()=>{
  const {air,emit,read}=setup();
  emit('a','join|PinFlow|');emit('a','listen|8080');
  emit('b','join|PinFlow|');
  read('a');read('b');
  const url=air.urls()[0].url;
  const request=air.request(url+'move?x=3','POST','value=X|Y\n');
  assert.equal(read('a'),'http|8080|1|POST|/move?x=3|value=X|Y\n');
  emit('b','fetch|8|GET|'+url+'status|');
  assert.equal(read('a'),'http|8080|2|GET|/status|');
  emit('c','reply|1|200|text/plain|wrong board');
  emit('a','reply|2|200|text/plain|45');
  emit('a','reply|1|201|text/plain|héllo|🌐');
  assert.deepEqual(await request,{status:201,type:'text/plain',body:'héllo|🌐'});
  await new Promise(resolve=>setImmediate(resolve)); // HTTPClient receives its response on the next event turn.
  assert.equal(read('b'),'result|8|200|45');
  assert.equal((await air.request('http://localhost/')).status,503);
  assert.equal((await air.request('https://192.168.20.10/')).status,400);
  assert.equal((await air.request(url,'POST','x'.repeat(4100))).status,413);
});

test('Classic has one peer per endpoint, disconnect and terminal are isolated',()=>{
  const {air,a,b,emit,read}=setup();
  emit('a','spp|0|Arm');emit('b','spp|1|Remote');
  emit('b','connect|Arm');
  assert.equal(read('b'),'link|1');assert.equal(read('a'),'link|1');
  assert.equal(air.write(a,'test'),false);
  emit('a','data|hello\n');
  assert.equal(read('b'),'data|hello\n');
  air.remove(b.key);
  assert.equal(read('a'),'link|0');
  air.classicLink(a);
  assert.equal(read('a'),'link|1');
  assert.ok(air.write(a,'34\n'));assert.equal(read('a'),'data|34\n');
  emit('a','data|ok');assert.match(a.terminal,/ok/);
});

test('100 WiFi and BLE reconnects keep stations and subscriptions isolated',()=>{
  const {air,a,b,emit,read}=setup();
  emit('a','ap|Lab|12345678');emit('b','join|Lab|12345678');
  assert.equal(read('a'),'ap|192.168.4.1');
  emit('a','ble|Servo');emit('a','char|0|ffe0|ffe1|5|start');
  for(let cycle=0;cycle<100;cycle++){
    assert.ok(air.connectWifi('Lab','12345678'));
    emit('a','advertise');air.bleLink(a);
    assert.equal(read('a'),'bleLink|1');
    a.chars.get('0')!.subscribed=true;
    air.bleLink(a);
    assert.equal(read('a'),'bleLink|0');
    assert.equal(a.chars.get('0')!.subscribed,false);
    air.disconnectWifi();
    assert.equal(b.ip,'192.168.4.2');
  }
});

test('BLE checks connections, properties, subscriptions and fresh sessions',()=>{
  const {air,a,emit,read}=setup();
  emit('a','ble|Servo');emit('a','char|0|ffe0|ffe1|5|start');
  air.bleLink(a);assert.equal(a.connected,false);
  emit('a','advertise');air.bleLink(a);
  assert.equal(read('a'),'bleLink|1');
  assert.equal(air.access(a,'0','denied'),false);
  assert.ok(air.access(a,'0'));assert.equal(read('a'),'read|0');
  emit('a','value|0|66');emit('a','notify|0|wrong');
  assert.equal(a.chars.get('0')!.value,'66');
  a.chars.get('0')!.subscribed=true;
  emit('a','notify|0|72');assert.match(a.notifications,/72/);
  air.bleLink(a);assert.equal(a.chars.get('0')!.subscribed,false);
  air.remove('a');air.add('a','replacement');
  assert.equal(air.take('a'),'');
  assert.equal(air.devices.get('a')!.chars.size,0);
});

test('Phone radio switches disconnect the virtual phone without interrupting ESP32 traffic',async()=>{
  const {air,emit,a,b,read}=setup();
  emit('a','ap|Arm|long password');
  emit('a','listen|80');
  emit('b','join|Arm|long password');
  air.connectWifi('Arm','long password');
  const url=air.urls()[0].url;
  air.setWifiEnabled(false);
  assert.deepEqual(air.wifiNetworks,[]);
  assert.ok(!air.connectWifi('Arm','long password'));
  assert.equal((await air.request(url)).status,403);
  const req=air.request(url,'GET','',b);
  read('a');
  assert.equal(read('a'),'http|80|1|GET|/|');
  emit('a','reply|1|200|text/plain|Hi');
  assert.equal((await req).body,'Hi');
  air.setWifiEnabled(true);
  assert.ok(air.connectWifi('Arm','long password'));
  emit('a','spp|0|Serial');
  emit('a','ble|Arm');
  emit('a','char|0|ffe0|ffe1|7|Ready');
  emit('a','advertise');
  air.classicLink(a);air.bleLink(a);
  assert.ok(air.access(a,'0','52'));
  assert.match(a.notifications,/TX.*52/);
  a.chars.get('0')!.subscribed=true;
  emit('a','notify|0|Angle 52');
  assert.match(a.notifications,/RX.*Angle 52/);
  air.setBluetoothEnabled(false);
  assert.equal(a.connected,false);
  assert.equal(a.peer,'');
  assert.equal(a.chars.get('0')!.subscribed,false);
  air.bleLink(a);air.classicLink(a);
  assert.ok(!air.access(a,'0','88'));
  assert.equal(a.peer,'');
  air.setBluetoothEnabled(true);
  air.bleLink(a);assert.ok(a.connected);
});

test('Web Preview assembles UTF-8 pages across 4 KiB packets, isolated by board and request',async()=>{
  const {air,emit}=setup();
  emit('a','ap|Lab|');emit('a','listen|80');
  const url=air.urls()[0].url;
  const page=air.request(url),status=air.request(url+'status');
  const start='<!DOCTYPE html>🌐|'+ 'a'.repeat(3660);
  const end='<script>setAngle(45)</script>°'.repeat(38);
  const bytes=Buffer.byteLength(start+end);
  emit('b','chunk|1|0|3|200|text/html|bad');
  emit('a','chunk|1|0|'+bytes+'|200|text/html|'+start);
  emit('a','reply|2|200|application/json|{"angle":45}');
  emit('a','chunk|1|'+Buffer.byteLength(start)+'|'+bytes+'|200|text/html|'+end);
  assert.equal((await status).body,'{"angle":45}');
  assert.deepEqual(await page,{status:200,type:'text/html',body:start+end});
});

test('HTTP fragments are bounded, ordered and discarded on disconnect',async()=>{
  const {air,emit}=setup();
  emit('a','ap|Lab|');emit('a','listen|80');
  const url=air.urls()[0].url;
  const big=air.request(url);
  emit('a','chunk|1|0|131073|200|text/html|hello');
  assert.equal((await big).status,502);
  const broken=air.request(url);
  emit('a','chunk|2|0|6|200|text/html|abc');
  emit('a','chunk|2|4|6|200|text/html|ef');
  assert.equal((await broken).status,502);
  const lost=air.request(url);
  emit('a','chunk|3|0|6|200|text/html|abc');
  air.disconnectWifi();
  emit('a','chunk|3|3|6|200|text/html|def');
  assert.equal((await lost).status,503);
});

test('camera filename belongs only to the matching board and request',async()=>{
  const {air,emit}=setup();
  emit('a','ap|Lab|');emit('a','listen|80');
  const url=air.urls()[0].url;
  const photo=air.request(url+'capture'), other=air.request(url);
  emit('a','headers|1|Cache-Control: no-store\r\nContent-Disposition: inline; filename=capture.jpg\r\n');
  emit('b','headers|1|Content-Disposition: attachment\r\n');
  emit('a','reply|2|200|text/plain|ready');
  emit('a','binary|1|0|4|200|image/jpeg|ffd8ffd9');
  assert.equal((await photo).disposition,'inline; filename=capture.jpg');
  assert.equal((await other).disposition,undefined);
  const malformed=air.request(url);
  emit('a','headers|3|Content-Disposition: inline\nBad: 1\r\n');
  emit('a','reply|3|200|text/plain|ready');
  assert.equal((await malformed).disposition,undefined);
});

test('binary HTTP responses preserve JPEG bytes and reject out-of-order fragments',async()=>{
  const {air,emit}=setup();
  emit('a','ap|Lab|');emit('a','listen|80');
  const url=air.urls()[0].url;
  const image=air.request(url);
  emit('a','binary|1|0|6|200|image/jpeg|ffd800');
  emit('a','binary|1|3|6|200|image/jpeg|0180ff');
  assert.deepEqual(await image,{status:200,type:'image/jpeg',body:'data:image/jpeg;base64,/9gAAYD/'});
  const broken=air.request(url);
  emit('a','binary|2|1|2|200|image/jpeg|ff');
  assert.equal((await broken).status,502);
});
