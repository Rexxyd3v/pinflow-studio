import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProject} from '../src/app/projects.ts';
import {RadioNetwork,packet,simulationSource} from '../src/preview/radio/radio.ts';
import {wifiPage,hasPageScript} from '../src/preview/radio/wifiPage.ts';

function fixture(){
  const air=new RadioNetwork();
  const start=()=>{
    air.add('espDev','ESP32');
    air.receive('espDev',packet('ap|Lab|'));
    air.receive('espDev',packet('listen|80'));
    air.take('espDev');
  };
  start();
  const url=air.urls()[0].url;
  const read=()=>Buffer.from(air.take('espDev').slice(6).trim(),'hex').toString();
  return {air,url,read,start};
}

test('control delivery does not overtake other radio traffic or lose its reply',async()=>{
  const {air,url,read}=fixture(),page=wifiPage(air,url);
  air.devices.get('espDev')!.send('earlier');
  const job=page.request('POST','/drive?dir=S','');
  assert.equal(air.takeControl('espDev'),'');
  assert.equal(read(),'earlier');
  assert.equal(air.takeControl('espDev'),'radio '+packet('http|80|1|POST|/drive?dir=S|')+'\n');
  assert.equal(air.takeControl('espDev'),'');
  air.receive('espDev',packet('reply|1|200|text/plain|S'));
  assert.equal((await job).body,'S');
});

test('MJPEG continuations preserve query and forward only permitted response headers',async()=>{
  const {air,url,read}=fixture(),page=wifiPage(air,url);
  const job=page.request('GET','/live?a=b','',73);
  assert.equal(read(),'http|80|1|NEXT:73|/live?a=b|');
  air.receive('espDev',packet('headers|1|X-Frame: 7\r\nETag: test\r\nSet-Cookie: denied\r\nLocation: ignored\r\nX-Frame-Options: ignored\r\n'));
  air.receive('espDev',packet('multipart|1'));
  air.receive('espDev',packet('binary|1|0|4|200|image/jpeg|ffd8ffd9'));
  const result=await job;
  assert.equal(result.continuation,1);
  assert.deepEqual(result.headers,{'x-frame':'7',etag:'test'});
});

test('The standalone HTML controller and the ready-to-run project match the sketch',async()=>{
  const project=parseProject(readFileSync('examples/WifiServo/Live-WiFi-Servo.pinflow.json','utf8'));
  assert.equal(project.code,readFileSync('examples/WifiServo/WifiServo.ino','utf8').replaceAll('\r\n','\n'));
  assert.match(simulationSource(project.code!),/#include "PinFlowRadio.h"/);
  const {air,url,read}=fixture();
  const response={status:200,type:'text/html',body:readFileSync('examples/WifiServo/data/index.html','utf8')};
  assert.ok(hasPageScript(response));
  const page=wifiPage(air,url,response,'index.html');
  assert.equal(await page.request('GET',page.path,''),response);
  assert.equal(read(),'');
  const promise=page.request('GET','/servo?angle=126','');
  assert.equal(read(),'http|80|1|GET|/servo?angle=126|');
  air.receive('espDev',packet('reply|1|200|application/json|{"angle":126}'));
  assert.equal((await promise).body,'{"angle":126}');
});

test('Rover preview keeps frames off the MCU queue without bypassing controls or SD',async()=>{
  const {air,url,read,start}=fixture();
  const page=wifiPage(air,url);
  const device=air.devices.get('espDev')!;
  let wakes=0;
  device.wake=()=>{wakes++;};
  device.previewJpeg=()=>undefined;
  assert.equal((await page.request('GET','/frame','')).status,503);
  device.previewJpeg=()=>'abcd';
  assert.equal((await page.request('GET','/frame?n=123','')).body,'abcd');
  assert.equal(read(),'');
  let id=0;
  for(const path of ['/drive?dir=R','/drive?dir=S','/photo']){
    const reply=page.request('POST',path,'');
    assert.equal(read(),'http|80|'+(++id)+'|POST|'+path+'|');
    air.receive('espDev',packet('reply|'+id+'|200|text/plain|ok'));
    assert.equal((await reply).body,'ok');
  }
  assert.equal(wakes,3);
  start();
  assert.equal((await page.request('GET','/frame','')).status,410);
});

test('WebServer scripts use the first response once, then make real GET and POST requests',async()=>{
  const {air,url,read}=fixture();
  const html={status:200,type:'text/html; charset=utf-8',body:'<input oninput="fetch(\'/servo\')">'};
  assert.ok(hasPageScript(html));
  assert.equal(hasPageScript({...html,type:'text/plain'}),false);
  const page=wifiPage(air,url+'control?a=3',html);
  assert.equal(await page.request('GET','/control?a=3',''),html);
  const reload=page.request('GET','/control?a=3','');
  assert.equal(read(),'http|80|1|GET|/control?a=3|');
  air.receive('espDev',packet('reply|1|200|text/html|fresh'));
  assert.equal((await reload).body,'fresh');
  const post=page.request('POST','/servo','angle=30');
  assert.equal(read(),'http|80|2|POST|/servo|angle=30');
  air.receive('espDev',packet('reply|2|400|text/plain|invalid'));
  assert.equal((await post).status,400);
});

test('only a firmware-confirmed multipart JPEG starts live delivery, scoped to this session',async()=>{
  const {air,url,read,start}=fixture();
  const page=wifiPage(air,url);
  const device=air.devices.get('espDev')!;
  let frames=0;
  device.openStream=first=>first==='data:image/jpeg;base64,/9j/2Q=='?()=>String(++frames):undefined;
  const response=page.request('GET','/custom-feed?camera=2','');
  assert.equal(read(),'http|80|1|GET|/custom-feed?camera=2|');
  air.receive('espDev',packet('multipart|1'));
  air.receive('espDev',packet('binary|1|0|4|200|image/jpeg|ffd8ffd9'));
  const first=await response;
  assert.equal(page.openStream({...first,multipart:false}),undefined);
  assert.equal(page.openStream({...first,body:'modified'}),undefined);
  const next=page.openStream(first)!;
  assert.deepEqual([next(),next()],['1','2']);
  assert.equal(read(),'');
  start();
  assert.equal(next(),undefined);
});

test('Preview documents stay bound to the original board instance and port',async()=>{
  const {air,url,read,start}=fixture();
  const page=wifiPage(air,url,{status:200,type:'text/html',body:'<script></script>'});
  for(const path of ['https://example.org','//other','/\\other','file:///x'])
    assert.equal((await page.request('GET',path,'')).status,403);
  assert.equal((await page.request('DELETE','/status','')).status,403);
  start();
  assert.equal(page.active(),false);
  assert.equal((await page.request('GET','/servo?angle=10','')).status,410);
  assert.equal(read(),'');
});

test('Secured networks enforce the password before loading a page, including direct requests',async()=>{
  const air=new RadioNetwork();
  air.add('espDev','DevKit');
  const send=(s:string)=>air.receive('espDev',packet(s));
  send('ap|My Arm|a|b12345');send('listen|80');
  const url='http://192.168.4.1/';
  const response={status:200,type:'text/html',body:'hello'};
  assert.equal(air.wifiNetworks[0].secured,true);
  assert.ok(!JSON.stringify(air.wifiNetworks).includes('a|b12345'));
  assert.deepEqual(air.urls(),[]);
  assert.equal(air.connectWifi('My Arm','A|b12345'),false);
  assert.equal((await air.request(url)).status,403);
  assert.throws(()=>wifiPage(air,url,response));
  assert.equal(air.connectWifi('My Arm','a|b12345'),true);
  assert.equal(air.urls()[0].url,url);
  const page=wifiPage(air,url,response);
  assert.ok(page.active());
  const job=page.request('GET','/status','');
  air.disconnectWifi();
  assert.equal((await job).status,503);
  assert.equal((await page.request('GET','/status','')).status,410);
  assert.equal(air.connectWifi('My Arm','a|b12345'),true);
  send('apOff');send('ap|My Arm|different');
  assert.equal(air.wifiNetworks[0].connected,false);
  assert.equal(air.connectWifi('My Arm','a|b12345'),false);
  assert.equal(air.connectWifi('My Arm','different'),true);
});

test('Browser address bar requests the original virtual URL and can load page assets on that port',async()=>{
  const {air,url,read}=fixture();
  assert.equal(air.wifiNetworkFor('192.168.4.1')?.name,'Lab');
  assert.equal(air.wifiNetworkFor('example.com'),undefined);
  const page=wifiPage(air,url+'control?mode=live');
  assert.equal(page.path,'/control?mode=live');
  for(const [n,path] of [page.path,'/style.css','/controller.js','/status'].entries()){
    const reply=page.request('GET',path,'');
    assert.equal(read(),'http|80|'+(n+1)+'|GET|'+path+'|');
    air.receive('espDev',packet('reply|'+(n+1)+'|200|text/plain|ok'));
    assert.equal((await reply).body,'ok');
  }
  air.disconnectWifi();
  assert.equal(air.wifiNetworkFor('192.168.4.1')?.connected,false);
  assert.equal(page.active(),false);
});
