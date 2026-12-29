import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,place,parseBench,rotatePart,topOf} from '../src/circuit/bench.ts';
import {RadioNetwork,packet} from '../src/preview/radio/radio.ts';
import {routerDefaults,routerPress,validRouter} from '../src/preview/radio/router.ts';

const settings={...routerDefaults(),ssid:'Rover lab',password:'wireless123'};
function fixture(){
  const calls:string[]=[];
  const air=new RadioNetwork(async url=>{
    calls.push(url);
    return {status:200,type:'text/plain',body:'ok'};
  });
  air.add('espDev','ESP32 DevKit');
  const board=air.devices.get('espDev')!;
  const update=(options={})=>air.configureRouters({router:{router:{...settings,...options}}});
  const send=(s:string)=>air.receive('espDev',packet(s));
  update();
  return {air,board,send,calls,update};
}

test('AX10 placement, rotation and saved profile preserve the virtual credentials',()=>{
  const initial=place(emptyBench(),'router',{x:0,z:0})!;
  assert.equal(topOf('router',initial.parts.router),194);
  initial.parts.router.router=settings;
  const moved=place(initial,'router',{x:35,z:50})!;
  const rotated=rotatePart(moved,'router')!;
  assert.deepEqual(parseBench(JSON.parse(JSON.stringify(rotated))).parts.router.router,settings);
  assert.ok(!validRouter({...settings,ssid:'ส'.repeat(12)}));
  assert.ok(!validRouter({...settings,password:'short'}));
  assert.ok(validRouter(routerDefaults()));
  rotated.parts.router.router={...settings,ssid:' '};
  assert.throws(()=>parseBench(rotated));
});

test('An invalid static IP cannot reach the host network via the router',async()=>{
  const {air,send,board,calls}=fixture();
  send('ipConfig|192.168.2.10|192.168.2.1|255.255.255.0|');
  send('join|Rover lab|wireless123');
  assert.equal(board.ip,'');
  assert.equal(board.network,undefined);
  assert.match(air.stationHint(board),/static IP/);
  await air.request('https://example.org/status','GET','',board);
  assert.deepEqual(calls,[]);
  send('ipConfig|0.0.0.0|||');
  assert.equal(board.ip,'192.168.20.10');
});

test('Station association, scans, power, changed keys and virtual router removal',()=>{
  const {air,board,send,update}=fixture();
  send('scan');
  assert.equal(Buffer.from(air.take('espDev').slice(6).trim(),'hex').toString(),'scanItem|Rover lab|1');
  send('join|Rover lab|incorrect');
  assert.equal(board.ip,'');
  assert.match(air.stationHint(board),/Incorrect/);
  send('join|Rover lab|wireless123');
  assert.equal(board.ip,'192.168.20.10');
  assert.equal(air.connectWifi(settings.ssid,'bad'),false);
  assert.equal(air.connectWifi(settings.ssid,settings.password),true);
  send('listen|80');
  assert.equal(air.urls()[0].url,'http://192.168.20.10/');
  update({wifi:false});
  assert.equal(board.ip,'');
  assert.deepEqual(air.wifiNetworks,[]);
  update();
  assert.equal(board.ip,'192.168.20.10');
  update({power:false});
  assert.equal(air.wifiNetworks.length,0);
  update({password:'password2'});
  assert.equal(board.ip,'');
  air.configureRouters({});
  send('join|PinFlow|');
  assert.equal(board.ip,'192.168.20.10');
});

test('PC internet can be disabled without dropping LAN or the active ESP32 web server',async()=>{
  const {air,board,send,calls,update}=fixture();
  const get=()=>air.request('https://example.org/status','GET','',board);
  send('join|Rover lab|wireless123');
  send('listen|80');
  assert.ok(air.connectWifi(settings.ssid,settings.password));
  assert.equal((await get()).status,200);
  update({uplink:false});
  assert.equal(air.urls().length,1);
  assert.ok((await get()).status>=400);
  assert.equal(calls.length,1);
  update();
  assert.equal((await get()).status,200);
  air.configureRouters({router:{router:settings}},false);
  assert.ok((await get()).status>=400);
  assert.equal(calls.length,2);
});

test('Separate router subnets, timed WPS pairing and the physical button actions',()=>{
  const {air,board,send}=fixture();
  air.configureRouters({router:{router:settings},router2:{}});
  assert.equal(air.wifiNetworks.length,2);
  send('join|PinFlow-2|');
  assert.equal(board.ip,'192.168.21.10');
  assert.equal(air.joinWps('Rover lab'),false);
  assert.equal(air.startWps('router'),true);
  assert.equal(air.joinWps('Rover lab'),true);
  assert.equal(air.joinWps('Rover lab'),false);
  assert.equal(air.routerStatus('router').preview,true);
  assert.equal(air.routerStatus('router2').devices.length,1);
  assert.equal(routerPress('WPS',950),'wps');
  assert.equal(routerPress('WPS',2000),'wifi');
  assert.equal(routerPress('Reset',9900),'prompt');
  assert.equal(routerPress('Reset',10001),'reset');
  assert.equal(routerPress('Power',80),'power');
});
